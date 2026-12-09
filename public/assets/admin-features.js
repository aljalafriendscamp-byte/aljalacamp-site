/* ==========================================================================
   إضافات الكفاءة والتوزيع الذكي وإشعارات الواتساب (Section 3+)
   ========================================================================== */

let _scRows = [];
let _smartFamRows = [];

function smartAgeYears(birth) {
    const n = typeof dobNorm === 'function' ? dobNorm(birth) : '';
    if (!n || n.length !== 8) return null;
    const d = +n.slice(0, 2), m = +n.slice(2, 4), y = +n.slice(4, 8);
    if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const now = new Date();
    let age = now.getFullYear() - y;
    const cm = now.getMonth() + 1, cd = now.getDate();
    if (cm < m || (cm === m && cd < d)) age--;
    return age >= 0 && age <= 120 ? age : null;
}

function buildFamilyLookup() {
    const byId = new Map();
    const byName = new Map();
    const fams = getDB('db_families').filter(Boolean);
    fams.forEach(f => {
        const headId = digitsOf(f[2]);
        const ids = [f[2], f[12], f[18], f[22]].map(digitsOf).filter(v => /^\d{5,}$/.test(v));
        ids.forEach(id => { if (!byId.has(id)) byId.set(id, { f, headId: headId || id, allIds: ids }); });
        [f[1], f[11], f[17]].forEach(name => {
            const nn = normAr(name);
            if (nn && !byName.has(nn)) byName.set(nn, { f, headId: headId || ids[0] || nn, allIds: ids });
        });
    });
    return { byId, byName };
}

function computeSmartChildren(opts) {
    const minAge = opts.minAge === '' || opts.minAge == null ? 0 : Math.max(0, Number(opts.minAge) || 0);
    const maxAge = opts.maxAge === '' || opts.maxAge == null ? 18 : Math.max(minAge, Number(opts.maxAge) || 0);
    const gender = opts.gender || 'all';
    const sector = opts.sector || 'all';
    const limit = Math.max(0, parseInt(opts.limit, 10) || 0);
    const onePerFamily = opts.onePerFamily !== false;
    const sinceIso = String(opts.excludeSince || '').trim();
    const kws = String(opts.excludeAid || '')
        .split(/[,،]+/)
        .map(s => normAr(s))
        .filter(Boolean);

    const { byId, byName } = buildFamilyLookup();
    const excludedIds = new Set();
    const excludedNames = new Set();

    if (kws.length) {
        getDB('db_aids').filter(Array.isArray).forEach(a => {
            const hay = normAr(a[3]) + ' ' + normAr(a[4]);
            if (!kws.some(kw => hay.includes(kw))) return;
            if (sinceIso) {
                const iso = typeof aidISO === 'function' ? aidISO(a[4]) : '';
                if (!iso || iso < sinceIso) return;
            }
            const aidId = digitsOf(a[1]);
            if (/^\d{5,}$/.test(aidId)) {
                excludedIds.add(aidId);
                const famInfo = byId.get(aidId);
                if (famInfo) famInfo.allIds.forEach(id => excludedIds.add(id));
            } else {
                const aidName = normAr(a[0]);
                if (aidName) {
                    excludedNames.add(aidName);
                    const famByName = byName.get(aidName);
                    if (famByName) famByName.allIds.forEach(id => excludedIds.add(id));
                }
            }
        });
    }

    const candidates = [];
    getDB('db_children').filter(Boolean).forEach(c => {
        const age = smartAgeYears(c[2]);
        if (age === null || age < minAge || age > maxAge) return;
        const cGender = String(c[3] || '').trim();
        if (gender !== 'all' && cGender !== gender) return;

        const fatherId = digitsOf(c[5]);
        const motherId = digitsOf(c[8]);
        const famInfo = byId.get(fatherId) || byId.get(motherId) || byName.get(normAr(c[4])) || byName.get(normAr(c[7]));
        const fam = famInfo?.f || null;
        const famSecKey = fam ? secNorm(fam) : '__none';
        if (sector !== 'all' && famSecKey !== sector) return;

        if (kws.length) {
            const checkIds = [fatherId, motherId, ...(famInfo?.allIds || [])].filter(Boolean);
            if (checkIds.some(id => excludedIds.has(id))) return;
            if ([c[4], c[7], fam?.[1], fam?.[11], fam?.[17]].some(nm => { const nn = normAr(nm); return nn && excludedNames.has(nn); })) return;
        }

        const famKey = famInfo?.headId || fatherId || motherId || ('row_' + digitsOf(c[1]) + '_' + normAr(c[4]));
        const secLabel = fam ? sectorName(fam[0]) : 'غير محدد';
        candidates.push({
            child: c,
            age,
            fam,
            famKey,
            secLabel,
            phone: String(c[6] || fam?.[5] || '').trim()
        });
    });

    let picked = candidates;
    if (onePerFamily) {
        const seenFam = new Set();
        const unique = [];
        candidates.forEach(item => {
            if (seenFam.has(item.famKey)) return;
            seenFam.add(item.famKey);
            unique.push(item);
        });
        // توازن التوزيع بين القواطع بنظام الدور (Round-Robin)
        const buckets = new Map();
        unique.forEach(item => {
            if (!buckets.has(item.secLabel)) buckets.set(item.secLabel, []);
            buckets.get(item.secLabel).push(item);
        });
        const secLists = Array.from(buckets.values());
        const balanced = [];
        let idx = 0, added = true;
        while (added) {
            added = false;
            for (const list of secLists) {
                if (idx < list.length) {
                    balanced.push(list[idx]);
                    added = true;
                }
            }
            idx++;
        }
        picked = balanced;
    }

    const totalBeforeLimit = picked.length;
    if (limit > 0) picked = picked.slice(0, limit);
    return { totalCandidates: candidates.length, totalBeforeLimit, rows: picked };
}

function setSmartChildPreset(minA, maxA) {
    const minEl = document.getElementById('scMinAge');
    const maxEl = document.getElementById('scMaxAge');
    if (minEl) minEl.value = minA;
    if (maxEl) maxEl.value = maxA;
    runSmartChildrenFilter();
}

function runSmartChildrenFilter() {
    const res = computeSmartChildren({
        minAge: document.getElementById('scMinAge')?.value,
        maxAge: document.getElementById('scMaxAge')?.value,
        gender: document.getElementById('scGender')?.value || 'all',
        sector: document.getElementById('scSector')?.value || 'all',
        excludeAid: document.getElementById('scExcludeAid')?.value || '',
        excludeSince: document.getElementById('scExcludeSince')?.value || '',
        onePerFamily: document.getElementById('scOnePerFamily')?.checked !== false,
        limit: document.getElementById('scLimit')?.value
    });
    _scRows = res.rows;
    const summary = document.getElementById('scSummary');
    const wrap = document.getElementById('scPreview');
    if (!summary || !wrap) return;
    summary.textContent = `إجمالي المطابقين للعمر والفلتر: ${res.totalCandidates} طفل · بعد التوزيع (أسرة/قاطع): ${res.totalBeforeLimit} · المعروض للطباعة والتصدير: ${res.rows.length}`;
    if (!res.rows.length) {
        wrap.innerHTML = '<p style="padding:14px;text-align:center;color:#9a3412;">لا توجد أسماء أطفال مطابقة للشروط الحالية.</p>';
        return;
    }
    wrap.innerHTML = '<div class="table-responsive dr-scroll"><table><thead><tr><th>م</th><th>اسم الطفل</th><th>هوية الطفل</th><th>الميلاد</th><th>العمر</th><th>الجنس</th><th>القاطع</th><th>اسم الأب</th><th>هوية الأب</th><th>الجوال</th></tr></thead><tbody>'
        + res.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.child[0])}</td><td>${esc(r.child[1])}</td><td>${esc(r.child[2])}</td><td>${r.age}</td><td>${esc(r.child[3])}</td><td>${esc(r.secLabel)}</td><td>${esc(r.child[4])}</td><td>${esc(r.child[5])}</td><td>${esc(r.phone)}</td></tr>`).join('')
        + '</tbody></table></div>';
}

function exportSmartChildrenExcel() {
    if (!_scRows.length) { toast('لا توجد نتائج لتصديرها.', 'warn'); return; }
    const headers = ['م', 'اسم الطفل', 'هوية الطفل', 'الميلاد', 'العمر', 'الجنس', 'القاطع', 'كود الأسرة', 'اسم الأب', 'هوية الأب', 'الجوال'];
    const rows = _scRows.map((r, i) => [
        i + 1, r.child[0], r.child[1], r.child[2], r.age, r.child[3], r.secLabel,
        r.fam?.[40] || '', r.child[4], r.child[5], r.phone
    ]);
    exportRowsToExcel(headers, rows, 'كشف_ترشيح_الأطفال_' + today() + '.xlsx', 'ترشيح الأطفال');
    toast('تم تصدير ' + rows.length + ' طفل بصيغة إكسل.');
}

function printSmartChildren() {
    if (!_scRows.length) { toast('لا توجد نتائج للطباعة.', 'warn'); return; }
    const minA = document.getElementById('scMinAge')?.value || '0';
    const maxA = document.getElementById('scMaxAge')?.value || '12';
    const ex = document.getElementById('scExcludeAid')?.value.trim();
    const w = window.open('', '_blank');
    if (!w) { alert('الرجاء السماح بالنوافذ المنبثقة للطباعة.'); return; }
    const tbody = _scRows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.child[0])}</td><td>${esc(r.child[1])}</td><td>${esc(r.child[2])}</td><td>${r.age}</td><td>${esc(r.child[3])}</td><td>${esc(r.secLabel)}</td><td>${esc(r.child[4])}</td><td>${esc(r.child[5])}</td><td>${esc(r.phone)}</td><td></td></tr>`).join('');
    w.document.write(`<html dir="rtl"><head><title>كشف ترشيح الأطفال</title><style>@page{size:A4 landscape;margin:10mm}body{font-family:Tahoma,sans-serif;text-align:right;font-size:12px}h2,h3{text-align:center;margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #000;padding:5px 6px}th{background:#f1f5f9}</style></head><body><h2>⛺ مخيم الأصدقاء الجلاء</h2><h3>كشف ترشيح الأطفال (${esc(minA)} - ${esc(maxA)} سنة${ex ? ' | باستثناء مستلمي: ' + esc(ex) : ''}) — العدد: ${_scRows.length}</h3><p style="text-align:center;">تاريخ الطباعة: ${new Date().toLocaleDateString('en-GB')}</p><table><thead><tr><th>م</th><th>اسم الطفل</th><th>هوية الطفل</th><th>الميلاد</th><th>العمر</th><th>الجنس</th><th>القاطع</th><th>اسم الأب</th><th>هوية الأب</th><th>الجوال</th><th>التوقيع</th></tr></thead><tbody>${tbody}</tbody></table></body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 400);
}

function openSmartChildrenModal() {
    const secs = typeof baSectors === 'function' ? baSectors() : [];
    const secOpts = '<option value="all">كل القواطع</option>' + secs.map(s => `<option value="${esc(s.k)}">${esc(s.label)} (${s.n})</option>`).join('');
    openModal('<h3>🎯 الترشيح الذكي للأطفال (حسب العمر واستبعاد المستلمين)</h3>'
        + '<p style="color:#475569;margin:4px 0 10px;line-height:1.6;">رشّح أطفالاً لم تستلم أسرهم مساعدة محددة (مثل: كسوة أطفال) مع موازنة التوزيع على القواطع.</p>'
        + '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">'
        + '<button type="button" class="btn btn-blue" style="margin:0;padding:5px 10px;font-size:12px;" onclick="setSmartChildPreset(0,12)">أقل من 13 سنة</button>'
        + '<button type="button" class="btn btn-blue" style="margin:0;padding:5px 10px;font-size:12px;" onclick="setSmartChildPreset(0,1)">أقل من سنتين</button>'
        + '<button type="button" class="btn btn-blue" style="margin:0;padding:5px 10px;font-size:12px;" onclick="setSmartChildPreset(2,6)">2 - 6 سنوات</button>'
        + '<button type="button" class="btn btn-blue" style="margin:0;padding:5px 10px;font-size:12px;" onclick="setSmartChildPreset(7,12)">7 - 12 سنة</button>'
        + '</div>'
        + '<div class="form-grid">'
        + '<div class="input-group"><label for="scMinAge">من عمر (سنة)</label><input id="scMinAge" type="number" min="0" max="18" value="0" oninput="runSmartChildrenFilter()"></div>'
        + '<div class="input-group"><label for="scMaxAge">إلى عمر (سنة)</label><input id="scMaxAge" type="number" min="0" max="18" value="12" oninput="runSmartChildrenFilter()"></div>'
        + '<div class="input-group"><label for="scGender">الجنس</label><select id="scGender" onchange="runSmartChildrenFilter()"><option value="all">الكل</option><option value="ذكر">ذكر</option><option value="أنثى">أنثى</option></select></div>'
        + '<div class="input-group"><label for="scSector">القاطع</label><select id="scSector" onchange="runSmartChildrenFilter()">' + secOpts + '</select></div>'
        + '<div class="input-group"><label for="scExcludeAid">استبعاد أسر استلمت (كلمات مفصولة بفاصلة)</label><input id="scExcludeAid" type="text" placeholder="مثال: كسوة, ملابس" oninput="runSmartChildrenFilter()"></div>'
        + '<div class="input-group"><label for="scExcludeSince">استبعاد الاستلام منذ تاريخ (اختياري)</label><input id="scExcludeSince" type="date" onchange="runSmartChildrenFilter()"></div>'
        + '<div class="input-group"><label for="scLimit">العدد المطلوب (0 = الكل)</label><input id="scLimit" type="number" min="0" value="50" oninput="runSmartChildrenFilter()"></div>'
        + '<div class="input-group" style="display:flex;align-items:end;"><label class="ba-chk" style="margin:0;"><input id="scOnePerFamily" type="checkbox" checked onchange="runSmartChildrenFilter()"> طفل واحد فقط لكل أسرة (توازن القواطع)</label></div>'
        + '</div>'
        + '<div id="scSummary" style="font-weight:bold;color:#0f766e;margin:8px 0;"></div>'
        + '<div id="scPreview"></div>'
        + '<div class="btnrow" style="margin-top:12px;">'
        + '<button type="button" class="btn btn-blue" onclick="exportSmartChildrenExcel()">📥 تصدير إكسل</button>'
        + '<button type="button" class="btn btn-green" onclick="printSmartChildren()">🖨 طباعة كشف التوزيع</button>'
        + '<button type="button" class="btn btn-red" onclick="closeModal()">إغلاق</button>'
        + '</div>');
    document.getElementById('modalBox').classList.add('wide');
    runSmartChildrenFilter();
}

/* ---------- ترقية التوزيع الذكي للأسر في التوزيع السريع ---------- */
function populateSmartDistSectors() {
    const sel = document.getElementById('smartSector');
    if (!sel) return;
    const cur = sel.value || 'all';
    const secs = typeof baSectors === 'function' ? baSectors() : [];
    sel.innerHTML = '<option value="all">كل القواطع</option>' + secs.map(s => `<option value="${esc(s.k)}">${esc(s.label)} (${s.n})</option>`).join('');
    sel.value = Array.from(sel.options).some(o => o.value === cur) ? cur : 'all';
}

function generateSmartList() {
    const rawAid = document.getElementById('smartAidType')?.value.trim() || '';
    const targetCount = parseInt(document.getElementById('smartTargetCount')?.value, 10) || 0;
    const secFilter = document.getElementById('smartSector')?.value || 'all';
    const minMembers = Math.max(0, parseInt(document.getElementById('smartMinMembers')?.value, 10) || 0);
    const vulnFirst = document.getElementById('smartVulnFirst')?.checked === true;
    const resultDiv = document.getElementById('smartDistResult');
    if (!resultDiv) return;

    if (!rawAid || targetCount < 1) {
        alert('الرجاء إدخال نوع المساعدة والعدد المطلوب.');
        return;
    }

    const keywords = rawAid.split(/[,،]+/).map(s => normAr(s)).filter(Boolean);
    const families = getDB('db_families').filter(f => f && f[2]);
    const aids = getDB('db_aids').filter(Boolean);

    const receivedIds = new Set();
    aids.forEach(a => {
        if (!a[1] || !a[3]) return;
        const t = normAr(a[3]);
        if (keywords.some(kw => t.includes(kw))) receivedIds.add(digitsOf(a[1]));
    });

    let eligible = families.filter(f => {
        if (receivedIds.has(digitsOf(f[2]))) return false;
        if (secFilter !== 'all' && secNorm(f) !== secFilter) return false;
        const mem = parseInt(toLatin(f[26]), 10) || 0;
        return mem >= minMembers;
    });

    eligible.sort((a, b) => {
        if (vulnFirst) {
            const va = a[42] === true ? 1 : 0;
            const vb = b[42] === true ? 1 : 0;
            if (va !== vb) return vb - va;
        }
        const memA = parseInt(toLatin(a[26]), 10) || 0;
        const memB = parseInt(toLatin(b[26]), 10) || 0;
        return memB - memA;
    });

    const selected = eligible.slice(0, targetCount);
    _smartFamRows = selected;

    if (!selected.length) {
        resultDiv.innerHTML = '<p class="warn">❌ لا توجد عائلات مستحقة وفق الشروط المحددة.</p>';
        return;
    }

    let html = `<h4 style="color:#0f766e; margin-bottom:10px;">تم العثور على ${selected.length} أسرة مستحقة من أصل ${eligible.length} (لم تستلم '${esc(rawAid)}')</h4>`;
    html += '<div class="table-responsive"><table style="width:100%;"><thead><tr><th>م</th><th>الكود</th><th>الاسم</th><th>الهوية</th><th>القاطع</th><th>عدد الأفراد</th><th>الجوال</th><th>الحالة</th></tr></thead><tbody>';
    selected.forEach((f, index) => {
        const badge = f[42] === true ? '<span style="background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:6px;font-size:11px;font-weight:bold;">هشّة</span>' : 'عادية';
        html += `<tr><td>${index + 1}</td><td dir="ltr">${esc(f[40] || '')}</td><td>${esc(f[1])}</td><td>${esc(f[2])}</td><td>${esc(sectorName(f[0]))}</td><td style="font-weight:bold;">${esc(f[26])}</td><td>${esc(f[5])}</td><td>${badge}</td></tr>`;
    });
    html += '</tbody></table></div>';
    html += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">'
        + '<button type="button" class="btn btn-blue" style="margin:0;" onclick="exportSmartList()">📥 تصدير إكسل</button>'
        + '<button type="button" class="btn btn-green" style="margin:0;" onclick="printSmartList()">🖨 طباعة هذا الكشف</button>'
        + '</div>';
    resultDiv.innerHTML = html;
}

function exportSmartList() {
    if (!_smartFamRows.length) { toast('ولّد الكشف أولاً قبل التصدير.', 'warn'); return; }
    const headers = ['م', 'كود الأسرة', 'الاسم', 'الهوية', 'القاطع', 'عدد الأفراد', 'الجوال', 'أولوية هشاشة'];
    const rows = _smartFamRows.map((f, i) => [
        i + 1, f[40] || '', f[1], f[2], sectorName(f[0]), f[26], f[5], f[42] === true ? 'هشّة' : ''
    ]);
    exportRowsToExcel(headers, rows, 'كشف_التوزيع_الذكي_' + today() + '.xlsx', 'التوزيع الذكي');
    toast('تم تصدير ' + rows.length + ' أسرة إلى إكسل.');
}

/* ---------- إشعار واتساب وإيصال بعد التوزيع السريع ---------- */
function buildQuickConfirmHtml(fam, type, qty, date) {
    const msg = `السلام عليكم، تم تسجيل استلامكم مساعدة (${type} - الكمية: ${qty}) بتاريخ ${date} ضمن مخيم الأصدقاء الجلاء.`;
    const link = typeof waLink === 'function' ? waLink(fam[5], msg) : '';
    const waBtn = link
        ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" class="btn btn-green" style="margin:0;text-decoration:none;">💬 إرسال إشعار واتساب (${esc(fam[5])})</a>`
        : '<span style="font-size:12px;color:#64748b;">لا يوجد رقم جوال مسجل لإرسال واتساب.</span>';
    return '<div style="background:#ecfdf5;border:1px solid #6ee7b7;border-radius:8px;padding:12px;">'
        + `<div style="color:#047857;font-weight:bold;margin-bottom:6px;">✅ تم تسجيل الاستلام للأسرة: ${esc(fam[1])}</div>`
        + `<div style="font-size:13px;color:#334155;margin-bottom:10px;">المساعدة: <strong>${esc(type)}</strong> · الكمية: <strong>${esc(qty)}</strong> · التاريخ: <strong>${esc(date)}</strong> · القاطع: ${esc(sectorName(fam[0]))}</div>`
        + `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">${waBtn}</div>`
        + '</div>';
}

/* ---------- تنبيهات ذكية إضافية في مركز المهام ---------- */
function extraSmartTasks() {
    const out = [];
    if (typeof ROLE !== 'undefined' && ROLE === 'super_admin') {
        let lastPub = 0;
        try { lastPub = +localStorage.getItem('lastFullPublish') || 0; } catch (e) {}
        if (!lastPub || (Date.now() - lastPub) >= 7 * 86400000) {
            out.push(['🔄', 'مضى أكثر من 7 أيام دون مزامنة شاملة لبوابات العائلة', 'syncPortalsFromSettings()', 'مزامنة الآن']);
        }
    }
    const famKeys = new Set();
    getDB('db_families').filter(Boolean).forEach(f => {
        if (typeof familyPortalKeys === 'function') familyPortalKeys(f).forEach(k => famKeys.add(k));
        else if (f[2]) famKeys.add(digitsOf(f[2]));
    });
    if (famKeys.size) {
        if (typeof hasTabPerm === 'function' && hasTabPerm('orphans') && typeof rowPortalKeys === 'function') {
            const unlinkedOrphans = getDB('db_orphans').filter(o => o && !rowPortalKeys('db_orphans', o).some(k => famKeys.has(k))).length;
            if (unlinkedOrphans) out.push(['🧒', unlinkedOrphans + ' سجل يتيم غير مرتبط برب أسرة (لن يظهر في بوابة العائلة)', "switchTab('orphans')", 'مراجعة الأيتام']);
        }
        if (typeof hasTabPerm === 'function' && hasTabPerm('injured') && typeof rowPortalKeys === 'function') {
            const unlinkedInjured = getDB('db_injured').filter(r => r && !rowPortalKeys('db_injured', r).some(k => famKeys.has(k))).length;
            if (unlinkedInjured) out.push(['🩹', unlinkedInjured + ' مصاب غير مرتبط بهوية رب أسرة مسجل', "switchTab('injured')", 'مراجعة المصابين']);
        }
    }
    return out;
}

function resetAidFilters() {
    ['aidsSearch', 'aidFilterDate', 'aidFilterType'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '';
    });
    if (typeof filterSimpleTable === 'function') filterSimpleTable('aidsTable', 'aidsSearch');
}
