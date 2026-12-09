function canVulnView() { return ROLE === 'super_admin' || (typeof hasTabPerm === 'function' && hasTabPerm('vulnerable')); }
function canVulnEdit() { return canVulnView() && (ROLE === 'super_admin' || (typeof hasActionPerm === 'function' && hasActionPerm('edit'))); }
function vulnerableButton(row) {
    const id = digitsOf(row[2]);
    if (!canVulnEdit() || !/^\d{9}$/.test(id)) return '';
    const marked = row[42] === true;
    return '<button class="btn btn-blue" type="button" onclick="setVulnerable(this,\'' + id + '\',' + !marked + ')">' +
        (marked ? 'إزالة من كشف الهشاشة' : 'إضافة إلى كشف الهشاشة') + '</button>';
}

function updateVulnerableRows(current, id, marked) {
    const matches = Object.entries(current || {}).filter(([, row]) => row && digitsOf(row[2]) === id);
    if (matches.length !== 1) return;
    const [key, row] = matches[0];
    if ((row[42] === true) === marked) return current;
    const updated = Array.isArray(current) ? current.slice() : {...current};
    updated[key] = Array.isArray(row) ? row.slice() : {...row};
    updated[key][42] = marked;
    return updated;
}

async function setVulnerable(button, id, marked) {
    if (!canVulnEdit() || !/^\d{9}$/.test(id) || button.disabled) return;
    button.disabled = true;
    try {
        const result = await rdb.ref('db_families').transaction(current => updateVulnerableRows(current, id, marked));
        if (!result.committed) {
            toast('تعذّر تحديد أسرة واحدة بهذه الهوية.', 'warn');
            return;
        }
        localDB.db_families = toRows(result.snapshot.val());
        renderVulnerable();
        if (button.isConnected && button.closest('#modalBg.show #modalBox')) showFamilyByKey(id);
        audit(marked ? 'إضافة إلى كشف الهشاشة' : 'إزالة من كشف الهشاشة', '', id);
        toast(marked ? 'تمت إضافة الأسرة إلى كشف الهشاشة.' : 'تمت إزالة الأسرة من كشف الهشاشة.');
    } catch {
        toast('تعذّر حفظ علامة الهشاشة.', 'warn');
    } finally {
        button.disabled = false;
    }
}

function vulnerableResults() {
    const query = normAr(document.getElementById('vulnerableSearch').value);
    return getDB('db_families').filter(row => row?.[42] === true &&
        [row[40], row[1], row[2]].some(value => normAr(value ?? '').includes(query)));
}

function vulnerableCells(row) {
    return [row[40], row[1], row[2], sectorName(row[0]), row[26]];
}

function renderVulnerable() {
    if (!canVulnView()) return;
    document.getElementById('vulnerableRows').innerHTML = vulnerableResults().map(row =>
        '<tr>' + vulnerableCells(row).map(value => '<td>' + esc(value) + '</td>').join('') +
        '<td><button type="button" class="btn btn-blue" onclick="showFamilyByKey(\'' +
        digitsOf(row[2]) + '\')">بطاقة الأسرة</button>' + vulnerableButton(row) + '</td></tr>'
    ).join('') || '<tr><td colspan="6">ما في أسر مطابقة.</td></tr>';
}

function exportVulnerable() {
    if (!canVulnView() || (typeof hasActionPerm === 'function' && !hasActionPerm('export'))) return;
    exportRowsToExcel(['الكود', 'الاسم', 'الهوية', 'القاطع', 'الأفراد'],
        vulnerableResults().map(vulnerableCells), 'الأسر_الهشّة.xlsx', 'الأسر الهشّة');
}

function planVulnerableImport(current, ids) {
    const matches = new Map();
    for (const [key, row] of Object.entries(current || {})) {
        if (!row) continue;
        const id = digitsOf(row[2]);
        if (!ids.has(id)) continue;
        const records = matches.get(id) || [];
        records.push([key, row]);
        matches.set(id, records);
    }
    const next = Array.isArray(current) ? current.slice() : {...current};
    let changed = 0, skipped = 0;
    for (const id of ids) {
        const records = matches.get(id);
        if (records?.length !== 1) { skipped++; continue; }
        const [key, row] = records[0];
        if (row[42] === true) continue;
        const update = Array.isArray(row) ? row.slice() : {...row};
        update[42] = true;
        next[key] = update;
        changed++;
    }
    return {next, changed, skipped};
}

async function importVulnerable(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!canVulnView() || (ROLE !== 'super_admin' && typeof hasActionPerm === 'function' && !hasActionPerm('import')) || !file) return;
    input.disabled = true;
    try {
        const workbook = XLSX.read(await file.arrayBuffer(), {type:'array'});
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const [header = [], ...rows] = XLSX.utils.sheet_to_json(sheet, {header:1, raw:true});
        const identityColumn = header.findIndex(value =>
            ['الهوية', 'رقم الهوية', 'هوية رب الأسرة'].includes(normalizeExcelHeader(value)));
        if (identityColumn < 0) { toast('الملف يحتاج عمود الهوية.', 'warn'); return; }
        const ids = new Set(rows.map(row => digitsOf(row[identityColumn])).filter(id => /^\d{9}$/.test(id)));
        const preview = planVulnerableImport(getDB('db_families'), ids);
        if (!preview.changed) { toast('ما في أسر مطابقة بحاجة لتعليم.', 'warn'); return; }
        if (!confirm('سيتم تعليم ' + preview.changed + ' أسرة قائمة. سيتم تخطّي ' + preview.skipped + ' هوية غير مطابقة أو مكررة. متابعة؟')) return;
        if (!canVulnView()) return;
        let plan;
        const result = await rdb.ref('db_families').transaction(current => {
            plan = planVulnerableImport(current, ids);
            return plan.changed ? plan.next : undefined;
        });
        if (!result.committed) { toast('ما تم تغيير أي سجل.', 'warn'); return; }
        localDB.db_families = toRows(result.snapshot.val());
        renderVulnerable();
        toast('تم تعليم ' + plan.changed + ' أسرة.');
    } catch {
        toast('تعذّر قراءة الملف أو حفظ علامة الهشاشة.', 'warn');
    } finally {
        input.disabled = false;
        input.value = '';
    }
}
