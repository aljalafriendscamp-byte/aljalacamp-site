const mockRecords = {};
let pushSequence=0;
const snap = (v) => ({ val: () => v ?? null, exists: () => v != null });
const db = {
  ref(path) {
    return {
      on() {},
      off() {},
      set: async (v) => {
        mockRecords[path] = v;
      },
      once: async () => {
        const prefix=path+'/';
        const children=Object.fromEntries(Object.entries(mockRecords).filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k.slice(prefix.length),v]));
        return snap(mockRecords[path] ?? children);
      },
      push: (v) => {
        const key='event'+(++pushSequence);
        if (v!==undefined) mockRecords[path+'/'+key]=v;
        return Object.assign(Promise.resolve(), {key});
      },
      update: async (v) => Object.assign(mockRecords, v),
      transaction: async (cb) => {
        const v = cb(structuredClone(mockRecords[path] ?? null));
        if (v !== undefined) mockRecords[path] = v;
        return {
          committed: v !== undefined,
          snapshot: snap(mockRecords[path]),
        };
      },
    };
  },
};
const authMock = {
  onAuthStateChanged() {},
  setPersistence: async () => {},
  currentUser: { email: "test@example.invalid" },
};
window.firebase = {
  initializeApp() {},
  auth: Object.assign(() => authMock, {
    Auth: { Persistence: { SESSION: "session", NONE: "none" } },
  }),
  database: () => db,
};
window.confirm = () => true;
window.alert = () => {};
async function verify() {
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    ROLE = 'super_admin';
    synced = true;
    isFirstLoad = false;
    const id = '900000001', secondId = '900000002';
    const first = Object.assign(Array(42).fill(''), {
        0:'ابوفادي', 1:'Synthetic Name', 2:id, 4:'2020-02-29', 5:'0590000001', 40:'a001', 41:2
    });
    const second = Object.assign(first.slice(), {2:secondId, 40:'a002'});
    const legacyNoExt = Object.assign(Array(40).fill(''), {0:'ابوفادي', 1:'Legacy Row', 2:'900000009', 5:'0590000009'});
    localDB.db_families = [first, second, legacyNoExt];
    localDB.db_children = [
        ['Young Kid', '900000051', new Date(new Date().getFullYear() - 3, 0, 15).toISOString().slice(0, 10), 'ذكر', first[1], id, first[5], '', '', ''],
        ['Older Kid', '900000052', new Date(new Date().getFullYear() - 10, 0, 15).toISOString().slice(0, 10), 'أنثى', second[1], secondId, second[5], '', '', '']
    ];
    localDB.db_aids = [['Synthetic Name',id,'A','Food A','[2026-11-28] parcel',2],['Synthetic Name',secondId,'B','Food B','[2026-11-27] grant',1]];
    switchTab('aids');
    document.getElementById('aidFilterDate').value = '2026-11-28';
    document.getElementById('aidFilterType').value = 'Food';
    filterSimpleTable('aidsTable', 'aidsSearch');
    const aidRowsVisible = Array.from(document.querySelectorAll('#aidsTable tbody tr:not(.adv-empty)')).filter(tr => tr.style.display !== 'none');
    assert(aidRowsVisible.length === 1 && aidRowsVisible[0].textContent.includes('Food A'), 'aid date/type filter failed');
    let aidBytes;
    const origWrite = XLSX.writeFile;
    XLSX.writeFile = wb => { aidBytes = XLSX.write(wb, {type:'array', bookType:'xlsx'}); };
    exportFilteredTable('aidsTable', 'aids-filtered.xlsx');
    XLSX.writeFile = origWrite;
    const aidSheet = XLSX.read(aidBytes, {type:'array'}).Sheets['النتائج المفلترة'];
    const aidExp = XLSX.utils.sheet_to_json(aidSheet, {header:1, raw:true, defval:''});
    assert(aidExp.length === 2 && aidExp[1][3] === 'Food A' && aidExp[1][1] === 900000001 && aidExp[1][5] === 2, 'filtered aids export or numeric conversion failed');
    ['aids-tab','injured-tab','orphans-tab','children-tab','chronic-tab','fund-tab','subscribers-tab','stock-tab'].forEach(tabId => {
        assert(document.querySelector('#' + tabId + ' button[onclick*="exportFilteredTable"]'), 'missing filtered export button in ' + tabId);
    });
    document.getElementById('aidFilterDate').value = '';
    document.getElementById('aidFilterType').value = '';
    ADV.openChildrenAges();
    const visibleKids = Array.from(document.querySelectorAll('#childrenTable tbody tr:not(.adv-empty)')).filter(tr => !tr.classList.contains('adv-hide') && tr.style.display !== 'none');
    assert(visibleKids.length === 1 && visibleKids[0].textContent.includes('Young Kid'), 'children 1-5 age filter failed');
    document.getElementById('globalSearchInput').value = id;
    performGlobalSearch();
    await new Promise(r => setTimeout(r, 40));
    assert(document.getElementById('searchHistory').textContent.includes('Food A'), 'searchHistory missing in global search');
    localDB.claims = {'uid-1': {id}};
    switchTab('settings');
    assert(!document.querySelector('.settings-pane[data-sec="general"]').hidden, 'general settings pane hidden');
    assert(document.getElementById('settingsSyncBtn') && document.getElementById('settingsLogoutBtn'), 'missing settings sync or logout buttons');
    openSettingsSection('quality');
    assert(!document.querySelector('.settings-pane[data-sec="quality"]').hidden && document.getElementById('qualContent').innerHTML.length > 0, 'quality pane failed inside settings');
    openSettingsSection('passwords');
    assert(document.getElementById('passwordsTable').textContent.includes('🔓 إظهار كلمة المرور'), 'managed password reveal button missing');
    assert(!document.getElementById('vaultPanel'), 'legacy vault panel should be removed');
    openSettingsSection('family-history');
    assert(!document.querySelector('.settings-pane[data-sec="family-history"]').hidden, 'family-history pane failed inside settings');
    openSettingsSection('audit');
    assert(!document.querySelector('.settings-pane[data-sec="audit"]').hidden, 'audit pane failed inside settings');
    openSettingsSection('admins');
    assert(!document.querySelector('.settings-pane[data-sec="admins"]').hidden, 'admins pane failed inside settings');
    openAdminFormModal();
    assert(document.getElementById('adminEditForm') && document.querySelectorAll('#adminEditForm input[name="permTab"]').length >= 16, 'admin permissions modal failed');
    closeModal();
    const customPerm = resolveEffectivePermissions('limited_admin', { tabs: { aids: true, fund: true }, actions: { add: true } });
    ROLE = 'limited_admin'; isLimited = true; ADMIN_PERM = customPerm;
    applyPermissionsToUI(customPerm);
    assert(!document.getElementById('nav-fund').hidden && document.getElementById('nav-families').hidden, 'custom permissions UI toggle failed');
    ROLE = 'super_admin'; isLimited = false; ADMIN_PERM = resolveEffectivePermissions('super_admin', null);
    applyPermissionsToUI(ADMIN_PERM);
    localDB.claims = {};
    localDB.db_families = [first, second];
    localDB.db_edit_requests = [{id, name:first[1], rid:'synthetic-request', newData:first.slice(0,40)}];
    rejectRequest(0);
    assert(document.getElementById('modalBg').classList.contains('show'), 'reject modal did not open');
    closeModal();
    assert(localDB.db_edit_requests.length === 1, 'cancel removed request');
    rejectRequest(0);
    document.getElementById('rejectReason').value = 'Synthetic reason';
    document.getElementById('rejectRequestForm').requestSubmit();
    assert(localDB.db_edit_requests.length === 0, 'submit did not reject');
    assert(localDB.db_reqlog['synthetic-request'].r === 'Synthetic reason', 'reason did not persist');
    clearTimeout(_pt);
    mockRecords['family_history/' + id + '/event'] = {t:Date.now(),a:'Synthetic edit',d:'One family'};
    await openHistoryFor(id);
    assert(document.getElementById('historyResult').textContent.includes('Food A'), 'missing family history');
    assert(!document.getElementById('historyResult').textContent.includes('Food B'), 'cross-family history');
    await openHistoryFor(secondId);
    assert(!document.getElementById('historyResult').textContent.includes('One family'), 'stale history');
    let bytes;
    XLSX.writeFile = workbook => { bytes = XLSX.write(workbook, {type:'array',bookType:'xlsx'}); };
    exportExcel('familiesTable', 'synthetic.xlsx');
    const workbook = XLSX.read(bytes, {type:'array',cellDates:true});
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:''});
    assert(rows[1][5] === '0590000001', 'phone lost leading zero');
    assert(rows[1][40] === 'a001' && rows[1][41] === 2, 'missing code or injury count');
    assert(rows[1][4] instanceof Date, 'date was exported as text');
    rows[1][2] = '900000003';
    rows[1][40] = 'a003';
    const upload = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(upload,XLSX.utils.aoa_to_sheet(rows.slice(0, 2),{cellDates:true}),'Test');
    mockRecords.db_families = [first, second];
    const file = new File([XLSX.write(upload,{type:'array',bookType:'xlsx'})],'synthetic.xlsx');
    importExcel({target:{files:[file],value:'synthetic.xlsx'}}, 'db_families', 40);
    for (let step=0; step<80 && localDB.db_families.length<3; step++) {
        await new Promise(resolve=>setTimeout(resolve, 40));
    }
    clearTimeout(_pt);
    assert(localDB.db_families.length === 3, 'import did not finish');
    const added = localDB.db_families[2];
    assert(added[40] === 'a003' && added[5] === '0590000001' && added[41] === 2, 'import lost code, phone or count');
    assert(localDB.db_families[0][40] === 'a001' && localDB.db_families[1][40] === 'a002', 'legacy codes changed');
    assert(localDB.db_aids.length === 2, 'aid records changed');
    const stock = XLSX.utils.book_new();
    const stockRow = ['2026-11-28','وارد','Synthetic stock item',3,'unit','Synthetic group','Synthetic note'];
    XLSX.utils.book_append_sheet(stock,XLSX.utils.aoa_to_sheet([EXCEL_SCHEMAS.db_stock,stockRow]),'Stock');
    const stockFile = new File([XLSX.write(stock,{type:'array',bookType:'xlsx'})],'stock.xlsx');
    importExcel({target:{files:[stockFile],value:'stock.xlsx'}}, 'db_stock', 7);
    for (let step=0; step<80 && localDB.db_stock.length<1; step++) {
        await new Promise(resolve=>setTimeout(resolve, 40));
    }
    assert(localDB.db_stock.length === 1 && localDB.db_stock[0][3] === 3, 'stock import lost the numeric quantity');
    const signImgs = Array.from(document.querySelectorAll('.dev-sign img'));
    assert(signImgs.length === 2 && signImgs.every(img => img.complete && img.naturalWidth > 0), 'developer signature image missing or failed to load');
    const signLinks = Array.from(document.querySelectorAll('a.dev-sign'));
    assert(signLinks.length === 2 && signLinks.every(a => a.getAttribute('href') === 'https://wa.me/972567074041'), 'developer signature WhatsApp link missing');
    signLinks.forEach(a => { a.addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); });
    assert(Array.from(document.querySelectorAll('.dev-wa-num')).every(el => !el.hidden && el.textContent.includes('+972567074041')), 'developer WhatsApp number did not reveal on click');
    assert(typeof openSmartChildrenModal === 'function', 'admin-features.js not loaded');
    openSmartChildrenModal();
    document.getElementById('scExcludeAid').value = 'Food A';
    document.getElementById('scMaxAge').value = '12';
    document.getElementById('scLimit').value = '50';
    runSmartChildrenFilter();
    assert(_scRows.length === 1 && _scRows[0].child[0] === 'Older Kid', 'smart children exclude-aid filter failed');
    let scBytes;
    const origWriteSc = XLSX.writeFile;
    XLSX.writeFile = wb => { scBytes = XLSX.write(wb, {type:'array', bookType:'xlsx'}); };
    exportSmartChildrenExcel();
    XLSX.writeFile = origWriteSc;
    const scRows = XLSX.utils.sheet_to_json(XLSX.read(scBytes, {type:'array'}).Sheets['ترشيح الأطفال'], {header:1, raw:true, defval:''});
    assert(scRows.length === 2 && scRows[1][2] === 900000052 && scRows[1][10] === '0590000001', 'smart children Excel export or numeric cell formatting failed');
    closeModal();
    switchTab('quick');
    document.getElementById('smartAidType').value = 'Food A';
    document.getElementById('smartTargetCount').value = '10';
    generateSmartList();
    assert(_smartFamRows.some(f => f[2] === secondId) && !_smartFamRows.some(f => f[2] === id), 'smart family list failed to exclude Food A recipient');
    assert(document.querySelector('#smartDistResult button[onclick*="exportSmartList"]'), 'missing smart list export button');
    assert(buildQuickConfirmHtml(first, 'Food C', 1, '2026-12-09').includes('https://wa.me/972590000001?text='), 'quick confirm WhatsApp link missing');
    localStorage.removeItem('lastFullPublish');
    assert(taskList().some(t => t[2] === 'syncPortalsFromSettings()'), 'stale portal sync reminder missing in taskList');
    document.getElementById('aidFilterDate').value = '2026-11-28';
    resetAidFilters();
    assert(document.getElementById('aidFilterDate').value === '', 'resetAidFilters failed to clear date filter');
    document.body.dataset.testResult = 'PASS';
}

window.addEventListener('load', () => setTimeout(() => {
    verify().catch(error => {
        document.body.dataset.testResult = 'FAIL';
        const diagnostic = document.createElement('pre');
        diagnostic.id = 'fixture-diagnostic';
        diagnostic.textContent = error.message;
        document.body.append(diagnostic);
    });
}, 10));