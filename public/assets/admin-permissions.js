(function () {
  const TAB_META = [
    { key: 'dashboard', label: '📊 لوحة المؤشرات', group: 'التشغيل والبحث', def: true },
    { key: 'quick', label: '⚡ توزيع سريع', group: 'التشغيل والبحث', def: true },
    { key: 'search', label: '🔍 البحث الشامل', group: 'التشغيل والبحث', def: true },
    { key: 'requests', label: '🔔 طلبات وشكاوى', group: 'التشغيل والبحث', def: true },
    { key: 'ann', label: '📢 إعلانات للعائلات', group: 'التشغيل والبحث', def: false },

    { key: 'families', label: '👥 قاعدة الأسر', group: 'الكشوف والبيانات', def: true },
    { key: 'vulnerable', label: '🛡️ الأسر الهشّة', group: 'الكشوف والبيانات', def: false },
    { key: 'aids', label: '📦 كشف الاستلام', group: 'الكشوف والبيانات', def: true },
    { key: 'injured', label: '🩹 كشف المصابين', group: 'الكشوف والبيانات', def: true },
    { key: 'orphans', label: '👦 كشف الأيتام', group: 'الكشوف والبيانات', def: true },
    { key: 'children', label: '👶 كشف الأطفال', group: 'الكشوف والبيانات', def: true },
    { key: 'chronic', label: '💊 الأمراض المزمنة', group: 'الكشوف والبيانات', def: true },

    { key: 'fund', label: '💰 صندوق المخيم', group: 'المالية والمخزون والتقارير', def: false },
    { key: 'stock', label: '📦 المخزون والمواد', group: 'المالية والمخزون والتقارير', def: false },
    { key: 'subscribers', label: '💸 دافعو الاشتراك', group: 'المالية والمخزون والتقارير', def: false },
    { key: 'reports', label: '📑 التقارير', group: 'المالية والمخزون والتقارير', def: true },

    { key: 'quality', label: '🧪 فحص الجودة (الإعدادات)', group: 'أقسام الإعدادات المتقدمة', def: true },
    { key: 'sectors', label: '🏘️ القواطع (الإعدادات)', group: 'أقسام الإعدادات المتقدمة', def: false },
    { key: 'familyHistory', label: '📋 سجل الأسرة (الإعدادات)', group: 'أقسام الإعدادات المتقدمة', def: false },
    { key: 'audit', label: '🕵️ سجل العمليات (الإعدادات)', group: 'أقسام الإعدادات المتقدمة', def: false }
  ];

  const ACTION_META = [
    { key: 'add', label: '➕ إضافة سجلات وتوزيع مساعدات', def: true },
    { key: 'edit', label: '✏️ تعديل السجلات وقبول/رفض الطلبات', def: true },
    { key: 'delete', label: '🗑️ حذف السجلات الفردية', def: true },
    { key: 'clear', label: '⚠️ تفريغ الكشوفات بالكامل', def: false },
    { key: 'import', label: '📤 استيراد ملفات Excel', def: true },
    { key: 'export', label: '📥 تصدير ملفات Excel والمفلتر', def: true },
    { key: 'approveOrphans', label: '👦 مراجعة وقبول طلبات الأيتام', def: false },
    { key: 'syncPortal', label: '🔄 مزامنة بوابات العائلة', def: false },
    { key: 'backup', label: '💾 تنزيل نسخة احتياطية JSON', def: false }
  ];

  const NAV_TAB_KEYS = [
    'dashboard', 'quick', 'search', 'requests', 'ann',
    'families', 'vulnerable', 'aids', 'injured', 'orphans', 'children', 'chronic',
    'fund', 'stock', 'subscribers', 'reports'
  ];

  let cachedAdmins = [];

  function resolveEffectivePermissions(role, record) {
    const isSuper = role === 'super_admin';
    const hasExplicit = !!(record && (record.tabs || record.actions));
    const tabs = {};
    TAB_META.forEach(item => {
      tabs[item.key] = isSuper ? true : (hasExplicit ? record.tabs?.[item.key] === true : item.def);
    });
    const actions = {};
    ACTION_META.forEach(item => {
      actions[item.key] = isSuper ? true : (hasExplicit ? record.actions?.[item.key] === true : item.def);
    });
    return { role, tabs, actions, isCustom: hasExplicit };
  }

  function hasTabPerm(key) {
    if (window.ROLE === 'super_admin') return true;
    const p = window.ADMIN_PERM;
    if (!p) return !['vulnerable', 'fund', 'stock', 'subscribers', 'ann', 'sectors', 'familyHistory', 'audit'].includes(key);
    return p.tabs?.[key] === true;
  }

  function hasActionPerm(key) {
    if (window.ROLE === 'super_admin') return true;
    const p = window.ADMIN_PERM;
    if (!p) return !['clear', 'approveOrphans', 'syncPortal', 'backup'].includes(key);
    return p.actions?.[key] === true;
  }

  function allowedSyncKeys(role, perm) {
    if (role === 'super_admin') return null;
    const t = (perm && perm.tabs) || {};
    const a = (perm && perm.actions) || {};
    const keys = new Set(['config']);
    if (t.families || t.quick || t.search || t.dashboard || t.vulnerable || t.subscribers || t.reports || t.quality) keys.add('db_families');
    if (t.aids || t.quick || t.search || t.dashboard || t.reports || t.quality || t.familyHistory) keys.add('db_aids');
    if (t.injured || t.dashboard || t.search || t.reports || t.quality) keys.add('db_injured');
    if (t.orphans || t.dashboard || t.search || t.reports || t.quality) keys.add('db_orphans');
    if (t.children || t.quick || t.dashboard || t.search || t.reports || t.quality) keys.add('db_children');
    if (t.chronic || t.dashboard || t.search || t.reports || t.quality) keys.add('db_chronic');
    if (t.requests || t.dashboard) {
      ['db_complaints', 'db_edit_requests', 'db_children_reqs', 'db_chronic_reqs', 'db_injured_reqs', 'db_reqlog', 'inbox'].forEach(k => keys.add(k));
      if (a.approveOrphans) keys.add('db_orphans_reqs');
    }
    if (t.ann) keys.add('db_announcements');
    if (t.fund || t.subscribers) keys.add('db_fund');
    if (t.stock) keys.add('db_stock');
    if (t.audit) keys.add('db_audit');
    return Array.from(keys);
  }

  function applyPermissionsToUI(perm) {
    const isSuper = window.ROLE === 'super_admin';
    NAV_TAB_KEYS.forEach(tab => {
      const nav = document.getElementById('nav-' + tab);
      if (!nav) return;
      const ok = isSuper || perm.tabs?.[tab] === true;
      nav.hidden = !ok;
      nav.style.display = ok ? '' : 'none';
    });
    const secMap = {
      sectors: isSuper || perm.tabs?.sectors === true,
      quality: isSuper || perm.tabs?.quality === true,
      passwords: isSuper,
      'family-history': isSuper || perm.tabs?.familyHistory === true,
      audit: isSuper || perm.tabs?.audit === true,
      admins: isSuper
    };
    Object.entries(secMap).forEach(([sec, ok]) => {
      const btn = document.querySelector('#settings-tab .settings-tab-btn[data-sec="' + sec + '"]');
      if (btn) btn.hidden = !ok;
    });
    const startSel = document.getElementById('startTab');
    if (startSel) {
      Array.from(startSel.options).forEach(opt => {
        if (opt.value && NAV_TAB_KEYS.includes(opt.value)) {
          opt.hidden = !(isSuper || perm.tabs?.[opt.value] === true);
        }
      });
    }
    const orphanPanel = document.getElementById('orphanRequestsPanel');
    if (orphanPanel) orphanPanel.hidden = !(isSuper || perm.actions?.approveOrphans === true);
    const syncBtn = document.getElementById('settingsSyncBtn');
    if (syncBtn) syncBtn.hidden = !(isSuper || perm.actions?.syncPortal === true);

    const flags = {
      'perm-no-add': !(isSuper || perm.actions?.add === true),
      'perm-no-edit': !(isSuper || perm.actions?.edit === true),
      'perm-no-delete': !(isSuper || perm.actions?.delete === true),
      'perm-no-clear': !(isSuper || perm.actions?.clear === true),
      'perm-no-import': !(isSuper || perm.actions?.import === true),
      'perm-no-export': !(isSuper || perm.actions?.export === true)
    };
    Object.entries(flags).forEach(([cls, on]) => document.body.classList.toggle(cls, on));
  }

  function firstAllowedTab() {
    if (window.ROLE === 'super_admin') return 'dashboard';
    const order = ['families', 'dashboard', 'aids', 'quick', 'search', 'requests', 'children', 'orphans', 'injured', 'chronic', 'vulnerable', 'fund', 'stock', 'subscribers', 'ann', 'reports'];
    return order.find(t => hasTabPerm(t)) || 'settings';
  }

  function summarizeAdminPerms(admin) {
    if (admin.role === 'super_admin') return 'كامل الصلاحيات (مدير عام)';
    if (!admin.permissions) return 'مشرف محدود قياسي (افتراضي)';
    const allowedTabs = TAB_META.filter(t => admin.permissions.tabs?.[t.key]).map(t => t.label.replace(/^[^\s]+\s+/, ''));
    const allowedActs = ACTION_META.filter(a => admin.permissions.actions?.[a.key]).map(a => a.label.replace(/^[^\s]+\s+/, ''));
    return 'أقسام (' + allowedTabs.length + '): ' + (allowedTabs.slice(0, 4).join('، ') || 'لا شيء')
      + (allowedTabs.length > 4 ? ' +' + (allowedTabs.length - 4) : '')
      + ' · عمليات (' + allowedActs.length + ')';
  }

  function renderAdminsRows(list) {
    const body = document.getElementById('adminsListBody');
    if (!body) return;
    const me = auth.currentUser?.uid || '';
    if (!list.length) {
      body.innerHTML = '<tr><td colspan="5" style="text-align:center;">لا توجد بيانات لعرضها.</td></tr>';
      return;
    }
    body.innerHTML = list.map(a => {
      const badge = a.role === 'super_admin'
        ? '<span class="perm-badge super">مدير عام</span>'
        : '<span class="perm-badge custom">' + (a.permissions ? 'مخصّص الصلاحيات' : 'مشرف محدود') + '</span>';
      const status = a.disabled ? ' <small style="color:#ef4444">(معطّل)</small>' : (a.missingAuth ? ' <small style="color:#d97706">(غير موجود بالهوية)</small>' : '');
      const self = a.uid === me ? ' <small style="color:#0284c7">(أنت)</small>' : '';
      return '<tr>'
        + '<td><strong>' + esc(a.name || '—') + '</strong>' + self + status + '</td>'
        + '<td dir="ltr">' + esc(a.email || a.uid) + '</td>'
        + '<td>' + badge + '</td>'
        + '<td style="white-space:normal;min-width:220px;font-size:12px;">' + esc(summarizeAdminPerms(a)) + '</td>'
        + '<td style="white-space:nowrap">'
        + '<button type="button" class="btn btn-blue" style="margin:0 0 0 6px;padding:5px 10px;font-size:12px;" data-uid="' + esc(a.uid) + '" onclick="openAdminFormModal(this.dataset.uid)">✏️ تعديل</button>'
        + (a.uid === me ? '' : '<button type="button" class="btn btn-red" style="margin:0;padding:5px 10px;font-size:12px;" data-uid="' + esc(a.uid) + '" onclick="confirmDeleteAdmin(this.dataset.uid)">🗑️ حذف</button>')
        + '</td></tr>';
    }).join('');
  }

  function setAdminsStatus(msg, isErr) {
    const el = document.getElementById('adminsMgmtStatus');
    if (!el) return;
    el.textContent = msg || '';
    el.style.color = isErr ? '#dc2626' : '#0f766e';
  }

  async function loadAdminsTab(forcePrompt) {
    if (window.ROLE !== 'super_admin') return;
    if (!window.CAMP_RECOVERY_URL) {
      setAdminsStatus('رابط خدمة الحسابات غير مفعّل.', true);
      return;
    }
    if (typeof warmAccountService === 'function') warmAccountService();
    const reauthBox = document.getElementById('adminsReauthBox');
    setAdminsStatus('جارٍ تحميل قائمة المشرفين...');
    try {
      const user = auth.currentUser;
      if (!user) return;
      const res = await campAccountRequest('admin/users/list', {}, await user.getIdToken(true));
      cachedAdmins = Array.isArray(res.admins) ? res.admins : [];
      if (reauthBox) reauthBox.hidden = true;
      renderAdminsRows(cachedAdmins);
      setAdminsStatus('عدد حسابات الإدارة: ' + cachedAdmins.length);
    } catch (err) {
      if (err && err.message === 'reauthenticate') {
        if (reauthBox) reauthBox.hidden = false;
        setAdminsStatus(forcePrompt ? 'كلمة المرور غير صحيحة أو انتهت الجلسة.' : 'أدخل كلمة مرورك الحالية لعرض وتعديل قائمة المشرفين.', false);
      } else {
        setAdminsStatus('تعذّر تحميل قائمة المشرفين: ' + (err?.message || 'خطأ في الخدمة'), true);
      }
    }
  }

  async function reauthForAdmins(event) {
    event.preventDefault();
    const input = document.getElementById('adminsReauthPass');
    const user = auth.currentUser;
    if (!user?.email || !input?.value) return;
    setAdminsStatus('جارٍ التحقق...');
    try {
      const cred = firebase.auth.EmailAuthProvider.credential(user.email, input.value);
      await user.reauthenticateWithCredential(cred);
      input.value = '';
      await loadAdminsTab(true);
    } catch {
      setAdminsStatus('كلمة المرور غير صحيحة.', true);
    }
  }

  function applyPresetToForm(form, preset) {
    const tabInputs = form.querySelectorAll('input[name="permTab"]');
    const actInputs = form.querySelectorAll('input[name="permAct"]');
    if (preset === 'all') {
      tabInputs.forEach(i => { i.checked = true; });
      actInputs.forEach(i => { i.checked = true; });
    } else if (preset === 'none') {
      tabInputs.forEach(i => { i.checked = false; });
      actInputs.forEach(i => { i.checked = false; });
    } else if (preset === 'readonly') {
      tabInputs.forEach(i => { i.checked = true; });
      actInputs.forEach(i => { i.checked = (i.value === 'export'); });
    } else {
      const tDef = new Map(TAB_META.map(x => [x.key, x.def]));
      const aDef = new Map(ACTION_META.map(x => [x.key, x.def]));
      tabInputs.forEach(i => { i.checked = !!tDef.get(i.value); });
      actInputs.forEach(i => { i.checked = !!aDef.get(i.value); });
    }
  }

  function openAdminFormModal(uid) {
    if (window.ROLE !== 'super_admin') return;
    const existing = uid ? cachedAdmins.find(a => a.uid === uid) : null;
    const isEdit = !!existing;
    const initRole = existing ? existing.role : 'limited_admin';
    const initPerms = resolveEffectivePermissions(initRole, existing?.permissions);

    const groups = [...new Set(TAB_META.map(t => t.group))];
    const tabsHtml = groups.map(grp =>
      '<div class="perm-group"><div class="perm-group-title">' + esc(grp) + '</div><div class="perm-grid">'
      + TAB_META.filter(t => t.group === grp).map(t =>
        '<label class="perm-chk"><input type="checkbox" name="permTab" value="' + esc(t.key) + '"' + (initPerms.tabs[t.key] ? ' checked' : '') + '><span>' + esc(t.label) + '</span></label>'
      ).join('') + '</div></div>'
    ).join('');

    const actsHtml = '<div class="perm-group"><div class="perm-group-title">العمليات والصلاحيات داخل الكشوف</div><div class="perm-grid">'
      + ACTION_META.map(a =>
        '<label class="perm-chk"><input type="checkbox" name="permAct" value="' + esc(a.key) + '"' + (initPerms.actions[a.key] ? ' checked' : '') + '><span>' + esc(a.label) + '</span></label>'
      ).join('') + '</div></div>';

    const me = auth.currentUser?.uid || '';
    const isSelf = isEdit && existing.uid === me;

    openModal(
      '<h3>' + (isEdit ? '✏️ تعديل صلاحيات المشرف' : '➕ إضافة مشرف جديد') + '</h3>'
      + '<form id="adminEditForm" class="admin-perm-form">'
      + '<div class="form-grid">'
      + '<div class="input-group"><label for="admEditName">اسم المشرف</label><input id="admEditName" required maxlength="80" value="' + esc(existing?.name || '') + '"></div>'
      + '<div class="input-group"><label for="admEditEmail">البريد الإلكتروني</label><input id="admEditEmail" type="email" dir="ltr" required value="' + esc(existing?.email || '') + '"></div>'
      + '<div class="input-group"><label for="admEditPass">' + (isEdit ? 'كلمة مرور جديدة (اتركه فارغاً للإبقاء)' : 'كلمة المرور (8+ حروف وأرقام)') + '</label><input id="admEditPass" type="password" autocomplete="new-password"' + (isEdit ? '' : ' required') + ' minlength="8" maxlength="64"></div>'
      + '<div class="input-group"><label for="admEditRole">نوع الصلاحية</label><select id="admEditRole"' + (isSelf ? ' disabled' : '') + '>'
      + '<option value="limited_admin"' + (initRole === 'limited_admin' ? ' selected' : '') + '>مشرف مخصّص الصلاحيات</option>'
      + '<option value="super_admin"' + (initRole === 'super_admin' ? ' selected' : '') + '>مدير عام (كامل الصلاحيات)</option>'
      + '</select></div>'
      + '</div>'
      + (isEdit && !isSelf ? '<label class="perm-chk" style="margin:6px 0 10px;"><input type="checkbox" id="admEditDisabled"' + (existing.disabled ? ' checked' : '') + '><span>تعطيل الحساب مؤقتاً (منع تسجيل الدخول)</span></label>' : '')
      + '<div id="permMatrixWrap">'
      + '<div class="perm-presets">'
      + '<button type="button" class="btn btn-blue" data-preset="default">افتراضي</button>'
      + '<button type="button" class="btn btn-green" data-preset="all">تحديد الكل</button>'
      + '<button type="button" class="btn btn-blue" data-preset="readonly">عرض وتصدير فقط</button>'
      + '<button type="button" class="btn btn-red" data-preset="none">مسح الكل</button>'
      + '</div>'
      + tabsHtml + actsHtml
      + '</div>'
      + '<div class="input-group" style="margin-top:10px;"><label for="admEditConfirmPass">كلمة مرور المدير العام الحالية (للتأكيد)</label><input id="admEditConfirmPass" type="password" autocomplete="current-password" required></div>'
      + '<p id="admEditStatus" role="status" style="margin:8px 0;font-weight:600;"></p>'
      + '<div class="btnrow"><button type="submit" class="btn btn-green">💾 حفظ المشرف</button><button type="button" class="btn btn-blue" onclick="closeModal()">إلغاء</button></div>'
      + '</form>'
    );

    const modalBox = document.getElementById('modalBox');
    if (modalBox) modalBox.classList.add('wide');

    const form = document.getElementById('adminEditForm');
    const roleSel = form.querySelector('#admEditRole');
    const matrixWrap = form.querySelector('#permMatrixWrap');
    const toggleMatrix = () => {
      const superMode = roleSel.value === 'super_admin';
      matrixWrap.style.opacity = superMode ? '.5' : '1';
      matrixWrap.style.pointerEvents = superMode ? 'none' : 'auto';
    };
    roleSel.addEventListener('change', toggleMatrix);
    toggleMatrix();

    form.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => applyPresetToForm(form, btn.dataset.preset));
    });

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"]');
      const status = form.querySelector('#admEditStatus');
      const user = auth.currentUser;
      if (!user?.email || submitBtn.disabled) return;

      const tabs = {};
      form.querySelectorAll('input[name="permTab"]').forEach(i => { tabs[i.value] = i.checked; });
      const actions = {};
      form.querySelectorAll('input[name="permAct"]').forEach(i => { actions[i.value] = i.checked; });

      submitBtn.disabled = true;
      status.style.color = '#0f766e';
      status.textContent = 'جارٍ التحقق وحفظ المشرف...';
      try {
        const cred = firebase.auth.EmailAuthProvider.credential(user.email, form.querySelector('#admEditConfirmPass').value);
        await user.reauthenticateWithCredential(cred);
        const payload = {
          uid: existing?.uid || undefined,
          name: form.querySelector('#admEditName').value.trim(),
          email: form.querySelector('#admEditEmail').value.trim(),
          password: form.querySelector('#admEditPass').value,
          role: roleSel.value,
          disabled: !!form.querySelector('#admEditDisabled')?.checked,
          permissions: { tabs, actions }
        };
        await campAccountRequest('admin/users/save', payload, await user.getIdToken(true));
        closeModal();
        toast(isEdit ? '✅ تم تحديث صلاحيات المشرف.' : '✅ تم إنشاء حساب المشرف بنجاح.');
        await loadAdminsTab();
      } catch (err) {
        const msgMap = {
          identity: 'تحقق من البريد الإلكتروني (لا يُسمح باستخدام @camp.local).',
          password: 'كلمة المرور يجب أن تكون 8-64 خانة وتحتوي على حروف وأرقام.',
          'email-exists': 'يوجد حساب آخر مسجل بهذا البريد مسبقاً.',
          'self-protected': 'لا يمكنك خفض أو تعطيل صلاحية حسابك الحالي.',
          'family-account': 'هذا الحساب مرتبط بأسرة مستفيدة ولا يمكن تحويله لمشرف.',
          reauthenticate: 'كلمة مرور المدير الحالية غير صحيحة.'
        };
        status.style.color = '#dc2626';
        status.textContent = msgMap[err?.message] || 'تعذّر حفظ بيانات المشرف: ' + (err?.message || 'خطأ غير متوقع');
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  function confirmDeleteAdmin(uid) {
    if (window.ROLE !== 'super_admin') return;
    const target = cachedAdmins.find(a => a.uid === uid);
    if (!target || target.uid === auth.currentUser?.uid) return;
    openModal(
      '<h3>🗑️ حذف حساب مشرف</h3>'
      + '<p>سيتم إزالة صلاحيات <strong>' + esc(target.name || target.email || uid) + '</strong> (' + esc(target.email || '') + ') وحذف حساب الدخول الخاص به.</p>'
      + '<form id="adminDelForm">'
      + '<label for="admDelConfirmPass">كلمة مرور المدير العام الحالية (للتأكيد)</label>'
      + '<input id="admDelConfirmPass" type="password" autocomplete="current-password" required>'
      + '<p id="admDelStatus" role="status" style="margin:8px 0;font-weight:600;"></p>'
      + '<div class="btnrow"><button type="submit" class="btn btn-red">تأكيد الحذف</button><button type="button" class="btn btn-blue" onclick="closeModal()">إلغاء</button></div>'
      + '</form>'
    );
    const form = document.getElementById('adminDelForm');
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      const status = form.querySelector('#admDelStatus');
      const user = auth.currentUser;
      if (!user?.email || btn.disabled) return;
      btn.disabled = true;
      status.style.color = '#0f766e';
      status.textContent = 'جارٍ الحذف...';
      try {
        const cred = firebase.auth.EmailAuthProvider.credential(user.email, form.querySelector('#admDelConfirmPass').value);
        await user.reauthenticateWithCredential(cred);
        await campAccountRequest('admin/users/delete', { uid, deleteAuth: true }, await user.getIdToken(true));
        closeModal();
        toast('✅ تم حذف حساب المشرف.');
        await loadAdminsTab();
      } catch (err) {
        status.style.color = '#dc2626';
        status.textContent = err?.message === 'self-protected' ? 'لا يمكنك حذف حسابك الحالي.' : 'تعذّر حذف الحساب أو كلمة المرور غير صحيحة.';
      } finally {
        btn.disabled = false;
      }
    });
  }

  window.ADMIN_PERM_META = { TAB_META, ACTION_META };
  window.resolveEffectivePermissions = resolveEffectivePermissions;
  window.hasTabPerm = hasTabPerm;
  window.hasActionPerm = hasActionPerm;
  window.allowedSyncKeys = allowedSyncKeys;
  window.applyPermissionsToUI = applyPermissionsToUI;
  window.firstAllowedTab = firstAllowedTab;
  window.loadAdminsTab = loadAdminsTab;
  window.reauthForAdmins = reauthForAdmins;
  window.openAdminFormModal = openAdminFormModal;
  window.confirmDeleteAdmin = confirmDeleteAdmin;
})();
