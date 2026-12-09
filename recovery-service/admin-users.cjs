const { requireRecentAdmin } = require('./family-reset.cjs');

const TAB_KEYS = [
  'dashboard', 'quick', 'search', 'requests', 'ann',
  'families', 'vulnerable', 'aids', 'injured', 'orphans', 'children', 'chronic',
  'fund', 'stock', 'subscribers', 'reports',
  'quality', 'sectors', 'familyHistory', 'audit'
];

const ACTION_KEYS = [
  'add', 'edit', 'delete', 'clear', 'import', 'export',
  'approveOrphans', 'syncPortal', 'backup'
];

const DEFAULT_LIMITED_TABS = new Set([
  'dashboard', 'quick', 'search', 'requests',
  'families', 'aids', 'injured', 'orphans', 'children', 'chronic',
  'reports', 'quality'
]);

const DEFAULT_LIMITED_ACTIONS = new Set([
  'add', 'edit', 'delete', 'import', 'export'
]);

function adminError(code) {
  return Object.assign(new Error(code), { code });
}

function isValidAdminEmail(email) {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  if (!clean || clean.length > 120 || clean.endsWith('@camp.local')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

function sanitizePermissions(role, raw) {
  const isSuper = role === 'super_admin';
  const tabsIn = raw && typeof raw.tabs === 'object' && raw.tabs ? raw.tabs : {};
  const actionsIn = raw && typeof raw.actions === 'object' && raw.actions ? raw.actions : {};
  const hasExplicit = !!(raw && (raw.tabs || raw.actions));
  const tabs = {};
  for (const k of TAB_KEYS) {
    tabs[k] = isSuper ? true : (hasExplicit ? tabsIn[k] === true : DEFAULT_LIMITED_TABS.has(k));
  }
  const actions = {};
  for (const k of ACTION_KEYS) {
    actions[k] = isSuper ? true : (hasExplicit ? actionsIn[k] === true : DEFAULT_LIMITED_ACTIONS.has(k));
  }
  return { tabs, actions };
}

async function verifyAdminCaller(auth, db, token) {
  if (!token) throw adminError('reauthenticate');
  let caller;
  try {
    caller = await auth.verifyIdToken(token, true);
  } catch {
    throw adminError('reauthenticate');
  }
  const roleSnap = await db.ref('admins/' + caller.uid).get();
  const role = roleSnap.val();
  if (role !== 'super_admin' && role !== 'limited_admin') throw adminError('role');
  return { caller, role };
}

async function getMyPermissions(auth, db, token) {
  const { caller, role } = await verifyAdminCaller(auth, db, token);
  const permSnap = await db.ref('admin_permissions/' + caller.uid).get();
  return {
    uid: caller.uid,
    email: caller.email || '',
    role,
    permissions: permSnap.val() || null
  };
}

async function listAdmins(auth, db, token, now = Math.floor(Date.now() / 1000)) {
  await requireRecentAdmin(auth, db, token, now);
  const [adminsSnap, permsSnap] = await Promise.all([
    db.ref('admins').get(),
    db.ref('admin_permissions').get()
  ]);
  const adminsMap = adminsSnap.val() || {};
  const permsMap = permsSnap.val() || {};
  const entries = await Promise.all(Object.entries(adminsMap).map(async ([uid, role]) => {
    const meta = permsMap[uid] || {};
    let authUser = null;
    try {
      authUser = await auth.getUser(uid);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
    return {
      uid,
      role,
      email: authUser?.email || meta.email || '',
      name: meta.name || authUser?.displayName || '',
      disabled: !!authUser?.disabled,
      missingAuth: !authUser,
      lastSignInTime: authUser?.metadata?.lastSignInTime || null,
      permissions: role === 'super_admin'
        ? sanitizePermissions('super_admin', null)
        : (permsMap[uid] ? sanitizePermissions('limited_admin', permsMap[uid]) : null)
    };
  }));
  entries.sort((a, b) => (a.role === 'super_admin' ? -1 : 1) - (b.role === 'super_admin' ? -1 : 1)
    || String(a.email || a.uid).localeCompare(String(b.email || b.uid)));
  return entries;
}

async function saveAdmin(auth, db, token, body, validPassword, now = Math.floor(Date.now() / 1000)) {
  const caller = await requireRecentAdmin(auth, db, token, now);
  const role = body.role;
  if (role !== 'super_admin' && role !== 'limited_admin') throw adminError('identity');
  const targetUidIn = typeof body.uid === 'string' ? body.uid.trim() : '';
  if (targetUidIn && !/^[A-Za-z0-9:_-]{4,128}$/.test(targetUidIn)) throw adminError('identity');
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const disabled = body.disabled === true;
  const hasPassword = typeof body.password === 'string' && body.password.length > 0;
  if (hasPassword && !validPassword(body.password)) throw adminError('password');

  let targetUid = targetUidIn;
  let finalEmail = email;
  const isNew = !targetUid;

  if (isNew) {
    if (!isValidAdminEmail(email)) throw adminError('identity');
    if (!hasPassword) throw adminError('password');
    let existing = null;
    try {
      existing = await auth.getUserByEmail(email);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
    if (existing) throw adminError('email-exists');
    const created = await auth.createUser({
      email,
      password: body.password,
      displayName: name || undefined,
      disabled
    });
    targetUid = created.uid;
    finalEmail = created.email || email;
  } else {
    if (targetUid === caller.uid && (role !== 'super_admin' || disabled)) {
      throw adminError('self-protected');
    }
    const claimSnap = await db.ref('claims/' + targetUid).get();
    if (claimSnap.exists()) throw adminError('family-account');
    let existingUser = null;
    try {
      existingUser = await auth.getUser(targetUid);
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
    if (!existingUser) throw adminError('account');
    if ((existingUser.email || '').toLowerCase().endsWith('@camp.local')) {
      throw adminError('family-account');
    }
    const patch = { disabled };
    if (name) patch.displayName = name;
    if (email && email !== (existingUser.email || '').toLowerCase()) {
      if (!isValidAdminEmail(email)) throw adminError('identity');
      patch.email = email;
    }
    if (hasPassword) patch.password = body.password;
    const updatedUser = await auth.updateUser(targetUid, patch);
    finalEmail = updatedUser?.email || email || existingUser.email || '';
  }

  const sanitized = sanitizePermissions(role, body.permissions);
  const permRecord = {
    name: name || '',
    email: finalEmail,
    role,
    tabs: sanitized.tabs,
    actions: sanitized.actions,
    updatedAt: now * 1000,
    updatedBy: caller.uid
  };

  await Promise.all([
    db.ref('admins/' + targetUid).set(role),
    db.ref('admin_permissions/' + targetUid).set(permRecord),
    db.ref('admin_management_audit').push({
      action: isNew ? 'admin-created' : 'admin-updated',
      byUid: caller.uid,
      targetUid,
      role,
      at: now * 1000
    }),
    db.ref('db_audit').push({
      t: now * 1000,
      u: caller.email || caller.uid,
      a: isNew ? 'إضافة مشرف جديد' : 'تحديث صلاحيات مشرف',
      d: (finalEmail || targetUid) + ' · ' + (role === 'super_admin' ? 'مدير عام' : 'مشرف مخصّص')
    })
  ]);

  return {
    uid: targetUid,
    email: finalEmail,
    name: permRecord.name,
    role,
    disabled,
    permissions: sanitized
  };
}

async function deleteAdmin(auth, db, token, body, now = Math.floor(Date.now() / 1000)) {
  const caller = await requireRecentAdmin(auth, db, token, now);
  const targetUid = typeof body.uid === 'string' ? body.uid.trim() : '';
  if (!/^[A-Za-z0-9:_-]{4,128}$/.test(targetUid)) throw adminError('identity');
  if (targetUid === caller.uid) throw adminError('self-protected');

  const claimSnap = await db.ref('claims/' + targetUid).get();
  let email = '';
  if (!claimSnap.exists() && body.deleteAuth !== false) {
    try {
      const u = await auth.getUser(targetUid);
      email = u?.email || '';
      if (!email.toLowerCase().endsWith('@camp.local')) {
        await auth.deleteUser(targetUid);
      }
    } catch (error) {
      if (error?.code !== 'auth/user-not-found') throw error;
    }
  }

  await Promise.all([
    db.ref('admins/' + targetUid).set(null),
    db.ref('admin_permissions/' + targetUid).set(null),
    db.ref('admin_management_audit').push({
      action: 'admin-deleted',
      byUid: caller.uid,
      targetUid,
      at: now * 1000
    }),
    db.ref('db_audit').push({
      t: now * 1000,
      u: caller.email || caller.uid,
      a: 'حذف مشرف',
      d: email || targetUid
    })
  ]);
  return { deleted: true, uid: targetUid };
}

module.exports = {
  ACTION_KEYS,
  DEFAULT_LIMITED_ACTIONS,
  DEFAULT_LIMITED_TABS,
  TAB_KEYS,
  deleteAdmin,
  getMyPermissions,
  isValidAdminEmail,
  listAdmins,
  sanitizePermissions,
  saveAdmin
};
