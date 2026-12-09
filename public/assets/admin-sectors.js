const originalSectorKeys = Array.from(document.querySelectorAll('#f_1 option'), option => option.value).filter(Boolean);

function sectorName(key) {
    const names = Object.values(localDB.config?.sectorNames || {});
    return names.find(entry => entry?.key === key)?.label || key || '';
}

function sectorKeys(entries) {
    return [...new Set([
        ...originalSectorKeys,
        ...getDB('db_families').map(row => row?.[0]),
        ...entries.map(entry => entry?.key)
    ].filter(Boolean))];
}

function renderSectorSettings() {
    const entries = Object.values(localDB.config?.sectorNames || {});
    const options = sectorKeys(entries).map(key =>
        '<option value="' + esc(key) + '">' + esc(sectorName(key)) + '</option>').join('');
    for (const [id, placeholder] of [['f_1', 'اختر القاطع'], ['sectorKey', 'إضافة قاطع جديد']]) {
        const select = document.getElementById(id);
        if (!select) continue;
        const previous = select.value;
        select.innerHTML = '<option value="">' + placeholder + '</option>' + options;
        if (previous) select.value = previous;
    }
    const canSectors = ROLE === 'super_admin' || (typeof hasTabPerm === 'function' && hasTabPerm('sectors'));
    document.getElementById('sectorSettings').hidden = !canSectors;
}

async function saveSectorName(event) {
    event.preventDefault();
    if (ROLE !== 'super_admin' && !(typeof hasTabPerm === 'function' && hasTabPerm('sectors') && hasActionPerm('edit'))) return;
    const selected = document.getElementById('sectorKey').value;
    const label = document.getElementById('sectorLabel').value.trim();
    if (!label || label.length > 60 || (!selected && (/[.#$\[\]\/]/.test(label) || Object.hasOwn(Object.prototype, normAr(label))))) {
        toast('أدخل اسم قاطع صالحًا.', 'warn');
        return;
    }
    const key = selected || label;
    const canonical = text => normAr(String(text || ''));
    try {
        const result = await rdb.ref('config/sectorNames').transaction(current => {
            const entries = Object.values(current || {}).filter(Boolean);
            const otherKeys = sectorKeys(entries).filter(existing => existing !== selected);
            if (otherKeys.some(existing => canonical(existing) === canonical(label)) ||
                entries.some(entry => entry.key !== selected && canonical(entry.label) === canonical(label))) return;
            return [...entries.filter(entry => entry.key !== key), {key, label}];
        });
        if (!result.committed) {
            toast('اسم القاطع مستخدم.', 'warn');
            return;
        }
        localDB.config.sectorNames = result.snapshot.val();
        renderSectorSettings();
        event.target.reset();
        const affected = getDB('db_families').filter(row => row?.[0] === key).map(row => digitsOf(row[2])).filter(Boolean);
        if (affected.length) schedulePublish(affected);
        toast('تم حفظ القاطع.');
    } catch {
        toast('تعذّر حفظ القاطع.', 'warn');
    }
}
