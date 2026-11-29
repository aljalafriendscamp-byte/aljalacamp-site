const SUBSCRIPTION_HEADERS = ['التاريخ', 'الهوية', 'المبلغ', 'الملاحظات'];

function isSubscription(row) {
    return row && /مساهمة|اشتراك/.test(String(row[1] || ''));
}

function subscriptionOwner(payment, families) {
    if (!isSubscription(payment)) return;
    const id = digitsOf(payment[5]);
    const name = String(payment[3] || '').trim();
    const matches = families.filter(family => family && (id
        ? digitsOf(family[2]) === id
        : name && String(family[1] || '').trim() === name));
    if (matches.length === 1) return matches[0];
    if (id || matches.length || !name) return;
    // Older fund rows can contain a qualifier next to the family's name.
    const legacy = families.filter(family => {
        const label = String(family?.[1] || '').trim();
        return label && name.includes(label);
    });
    if (legacy.length === 1) return legacy[0];
}

function exportSubscriptionMovements() {
    if (ROLE !== 'super_admin') return;
    const families = getDB('db_families');
    const rows = getDB('db_fund').filter(isSubscription).map(payment =>
        [payment[0], subscriptionOwner(payment, families)?.[2] || payment[5] || '', payment[2], payment[4]]);
    exportRowsToExcel(SUBSCRIPTION_HEADERS, rows, 'حركات_الاشتراك.xlsx', 'حركات الاشتراك');
}

function subscriptionImportRows(rows, columns, families) {
    const [dateColumn, idColumn, amountColumn, notesColumn] = columns;
    return rows.filter(rowHasData).map(source => {
        const id = digitsOf(source[idColumn]);
        const date = formatDateValue(source[dateColumn]);
        const amount = Number(toLatin(String(source[amountColumn] ?? '')).replace(/,/g, '').trim());
        const note = String(source[notesColumn] ?? '').trim();
        const matches = families.filter(row => row && digitsOf(row[2]) === id);
        if (!/^\d{9}$/.test(id) || matches.length !== 1 || !stockISO(date) ||
            !Number.isFinite(amount) || amount <= 0) {
            throw new Error('تحقّق من الهوية والتاريخ والمبلغ في كل حركة.');
        }
        return [date, 'وارد - مساهمة', amount, String(matches[0][1] || ''), note, id];
    });
}

function newSubscriptionMovements(existing, imported, families) {
    const fingerprint = row => {
        const owner = subscriptionOwner(row, families);
        return JSON.stringify([digitsOf(owner?.[2] || row[5]), formatDateValue(row[0]),
            Number(toLatin(String(row[2])).replace(/,/g, '')), String(row[4] || '').trim()]);
    };
    const seen = new Set(Object.values(existing || {}).filter(isSubscription).map(fingerprint));
    return imported.filter(row => {
        const key = fingerprint(row);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

async function importSubscriptionMovements(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (ROLE !== 'super_admin' || !file) return;
    input.disabled = true;
    try {
        const workbook = XLSX.read(await file.arrayBuffer(), {type:'array', cellDates:true});
        const [header = [], ...rows] = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]],
            {header:1, raw:true, defval:''});
        const columns = SUBSCRIPTION_HEADERS.map(label => header.findIndex(value => normalizeExcelHeader(value) === label));
        if (columns.slice(0, 3).includes(-1)) { toast('الملف يحتاج أعمدة التاريخ والهوية والمبلغ.', 'warn'); return; }
        const families = getDB('db_families');
        const movements = subscriptionImportRows(rows, columns, families);
        const preview = newSubscriptionMovements(getDB('db_fund'), movements, families);
        if (!preview.length) { toast('ما في حركات جديدة للاستيراد.', 'warn'); return; }
        if (!confirm('إضافة ' + preview.length + ' حركة اشتراك؟ سيتم تخطّي ' + (movements.length - preview.length) + ' حركة مطابقة.')) return;
        if (ROLE !== 'super_admin') return;
        let added = 0;
        const result = await rdb.ref('db_fund').transaction(current => {
            const newRows = newSubscriptionMovements(current, movements, families);
            added = newRows.length;
            if (added) return appendExcelRows(current, newRows, 'db_fund');
        });
        if (!result.committed) { toast('ما تم إضافة حركات جديدة.'); return; }
        localDB.db_fund = toRows(result.snapshot.val());
        audit('استيراد حركات الاشتراك', String(added));
        loadSubscribers();
        toast('تم استيراد ' + added + ' حركة اشتراك.');
    } catch (error) {
        toast(error.message || 'تعذّر استيراد حركات الاشتراك.', 'warn');
    } finally {
        input.disabled = false;
        input.value = '';
    }
}
