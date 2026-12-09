const test = require('node:test');
const assert = require('node:assert/strict');
const {
  deleteAdmin,
  getMyPermissions,
  listAdmins,
  saveAdmin
} = require('./admin-users.cjs');

const validPassword = p => typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

function createEnv({ callerUid = 'super1', callerRole = 'super_admin', authAge = 0 } = {}) {
  const store = {
    admins: { super1: 'super_admin', legacy1: 'limited_admin' },
    admin_permissions: {},
    claims: { fam1: { id: '900000001' } },
    admin_management_audit: [],
    db_audit: []
  };
  const users = new Map([
    ['super1', { uid: 'super1', email: 'head@aljalacamp.org', displayName: 'المدير العام', disabled: false, metadata: { lastSignInTime: '2026-12-09' } }],
    ['legacy1', { uid: 'legacy1', email: 'staff@aljalacamp.org', displayName: 'مشرف قديم', disabled: false, metadata: {} }],
    ['fam1', { uid: 'fam1', email: '900000001@camp.local', disabled: false, metadata: {} }]
  ]);
  let seq = 1;

  const auth = {
    verifyIdToken: async (token, checkRevoked) => {
      assert.equal(checkRevoked, true);
      if (token !== 'tok') throw new Error('bad token');
      return { uid: callerUid, email: users.get(callerUid)?.email || '', auth_time: 1000 - authAge };
    },
    getUser: async uid => {
      const u = users.get(uid);
      if (!u) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
      return u;
    },
    getUserByEmail: async email => {
      for (const u of users.values()) if (u.email === email) return u;
      throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
    },
    createUser: async opts => {
      const uid = 'new-adm-' + (seq++);
      const rec = { uid, email: opts.email, displayName: opts.displayName || '', disabled: !!opts.disabled, metadata: {} };
      users.set(uid, rec);
      return rec;
    },
    updateUser: async (uid, patch) => {
      const u = users.get(uid);
      if (!u) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
      Object.assign(u, patch);
      return u;
    },
    deleteUser: async uid => {
      users.delete(uid);
    }
  };

  store.admins[callerUid] = callerRole;

  const db = {
    ref: path => {
      const parts = path.split('/').filter(Boolean);
      const readAt = () => {
        let cur = store;
        for (const p of parts) {
          if (!cur || typeof cur !== 'object') return null;
          cur = cur[p];
        }
        return cur === undefined ? null : cur;
      };
      return {
        get: async () => {
          const val = readAt();
          return { val: () => val, exists: () => val !== null };
        },
        set: async val => {
          if (parts.length === 2) {
            if (val === null) delete store[parts[0]][parts[1]];
            else store[parts[0]][parts[1]] = val;
          }
        },
        push: async val => {
          store[parts[0]].push(val);
        }
      };
    }
  };

  return { auth, db, store, users };
}

test('creates custom admin with selected permissions, lists admins, and lets them read own permissions', async () => {
  const { auth, db, store } = createEnv();
  const created = await saveAdmin(auth, db, 'tok', {
    name: 'مشرف المساعدات',
    email: 'aids@aljalacamp.org',
    password: 'StrongPass9',
    role: 'limited_admin',
    permissions: {
      tabs: { aids: true, quick: true, families: true, fund: false },
      actions: { add: true, export: true, delete: false }
    }
  }, validPassword, 1000);

  assert.equal(created.role, 'limited_admin');
  assert.equal(created.permissions.tabs.aids, true);
  assert.equal(created.permissions.tabs.fund, false);
  assert.equal(created.permissions.actions.add, true);
  assert.equal(created.permissions.actions.delete, false);
  assert.equal(store.admins[created.uid], 'limited_admin');

  const list = await listAdmins(auth, db, 'tok', 1000);
  assert.equal(list.length, 3);
  const foundNew = list.find(x => x.uid === created.uid);
  assert.equal(foundNew.email, 'aids@aljalacamp.org');
  assert.equal(foundNew.permissions.tabs.aids, true);

  // Sub-admin can fetch own permissions via getMyPermissions
  const subAuth = {
    verifyIdToken: async () => ({ uid: created.uid, email: 'aids@aljalacamp.org', auth_time: 100 })
  };
  const mine = await getMyPermissions(subAuth, db, 'sub-tok');
  assert.equal(mine.role, 'limited_admin');
  assert.equal(mine.permissions.tabs.aids, true);
  assert.equal(mine.permissions.actions.delete, false);
});

test('updates existing admin permissions and prevents self-demotion, family hijack, and non-super-admin access', async () => {
  const { auth, db, store } = createEnv();
  const updated = await saveAdmin(auth, db, 'tok', {
    uid: 'legacy1',
    name: 'مسؤول المالية',
    role: 'limited_admin',
    permissions: { tabs: { fund: true, stock: true }, actions: { add: true, export: true } }
  }, validPassword, 1000);
  assert.equal(updated.permissions.tabs.fund, true);
  assert.equal(updated.permissions.tabs.families, false);

  // Reject self-demotion or self-delete
  await assert.rejects(saveAdmin(auth, db, 'tok', { uid: 'super1', role: 'limited_admin' }, validPassword, 1000), { code: 'self-protected' });
  await assert.rejects(deleteAdmin(auth, db, 'tok', { uid: 'super1' }, 1000), { code: 'self-protected' });

  // Reject @camp.local family account
  await assert.rejects(saveAdmin(auth, db, 'tok', { email: '900000001@camp.local', password: 'StrongPass9', role: 'limited_admin' }, validPassword, 1000), { code: 'identity' });
  await assert.rejects(saveAdmin(auth, db, 'tok', { uid: 'fam1', role: 'limited_admin' }, validPassword, 1000), { code: 'family-account' });

  // Delete sub-admin cleanly
  const del = await deleteAdmin(auth, db, 'tok', { uid: 'legacy1' }, 1000);
  assert.equal(del.deleted, true);
  assert.equal(store.admins.legacy1, undefined);

  // Reject limited_admin calling super_admin endpoints
  const limitedEnv = createEnv({ callerUid: 'legacy1', callerRole: 'limited_admin' });
  await assert.rejects(listAdmins(limitedEnv.auth, limitedEnv.db, 'tok', 1000), { code: 'role' });
});
