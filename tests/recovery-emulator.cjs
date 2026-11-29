const {spawn} = require('node:child_process');
const assert = require('node:assert/strict');
const path = require('node:path');
const {randomBytes} = require('node:crypto');

const project = 'demo-jala-audit';
const authBase = 'http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:';
const dbBase = 'http://127.0.0.1:19000';
const serviceBase = 'http://127.0.0.1:19081';
const id = '900000031';
const legacyId = '900000032';
const emailOf = identity => identity + '@camp.local';
const password = 'Synthetic starting 31';

async function auth(action, email, pass = password) {
    const response = await fetch(authBase + action + '?key=demo-key', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email, password:pass, returnSecureToken:true})
    });
    const result = await response.json();
    assert(response.ok, 'Unexpected Auth response: ' + JSON.stringify(result));
    return result;
}

async function db(key, method, record) {
    const response = await fetch(dbBase + key + '.json?ns=' + project + '-default-rtdb', {
        method, headers:{'Content-Type':'application/json', Authorization:'Bearer owner'},
        body:record === undefined ? undefined : JSON.stringify(record)
    });
    assert(response.ok, 'Could not access synthetic Database fixture: ' + response.status);
    return response.json();
}

async function call(route, data, token, expectedStatus = 200) {
    const headers = {'Content-Type':'application/json', Origin:'https://' + project + '.web.app'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(serviceBase + '/api/' + route, {method:'POST', headers, body:JSON.stringify(data)});
    const result = await response.json();
    assert.equal(response.status, expectedStatus, route + ': ' + JSON.stringify(result));
    return result;
}

async function waitForService(child) {
    for (let attempts=0; attempts<50; attempts++) {
        if (child.exitCode != null) throw Error('The local service exited');
        try {
            if ((await fetch(serviceBase + '/healthz')).ok) return;
        } catch {}
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw Error('The local service did not become ready');
}

async function run() {
    const serviceDir = process.argv[2] || path.resolve(__dirname, '../recovery-service');
    const admin = await auth('signUp', 'service-admin@example.invalid');
    const existing = await auth('signUp', emailOf(legacyId));
    const row = Object.assign(Array(40).fill(''), {2:id, 5:'0591234567', 9:'987654321', 26:'4'});
    const oldPortal = {code:'A032', aids:[['Synthetic existing aid', legacyId]]};
    const oldClaim = {id:legacyId, k1:'old-validation'};
    await db('/', 'PUT', {
        admins:{[admin.localId]:'super_admin'},
        db_families:[row],
        claims:{[existing.localId]:oldClaim},
        portal:{[id]:{code:'A031'}, [legacyId]:oldPortal}
    });
    const child = spawn(process.execPath, ['start.cjs'], {
        cwd:serviceDir, stdio:'inherit',
        env:{...process.env,
            CAMP_FIREBASE_PROJECT:project, CAMP_FIREBASE_WEB_API_KEY:'demo-key',
            CAMP_PUBLIC_SERVICE_URL:'https://synthetic-service.example',
            CAMP_RECOVERY_SECRET:randomBytes(32).toString('hex'),
            CAMP_PASSWORD_ENCRYPTION_KEY:'', CAMP_ENABLE_PASSWORD_REVEAL:'false',
            FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:19099', FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:19000',
            HOST:'127.0.0.1', PORT:'19081'}
    });
    try {
        await waitForService(child);
        const first = await call('start', {id, phone:'1234567'});
        assert.equal(first.state, 'questions');
        assert.equal((await call('verify', {session:first.session, spouse:'987654321', members:'4'})).state, 'verified');
        const freshPassword = 'Synthetic new family 41';
        assert.equal((await call('password', {session:first.session, password:freshPassword})).state, 'completed');
        const fresh = await auth('signInWithPassword', emailOf(id), freshPassword);
        assert.deepEqual(await db('/claims/' + fresh.localId, 'GET'), {id});

        const setPassword = 'Synthetic changed 42';
        await call('admin/reveal', {id:legacyId}, admin.idToken, 404);
        assert.equal((await call('admin/set-password', {id:legacyId, password:setPassword}, admin.idToken)).state, 'completed');
        const legacy = await auth('signInWithPassword', emailOf(legacyId), setPassword);
        assert.equal(legacy.localId, existing.localId);
        const reset = await call('admin/reset-link', {id:legacyId}, admin.idToken);
        const code = new URL(reset.link).searchParams.get('reset');
        const finalPassword = 'Synthetic reset 43';
        assert.equal((await call('complete-reset', {code, password:finalPassword})).state, 'completed');
        assert.equal((await auth('signInWithPassword', emailOf(legacyId), finalPassword)).localId, existing.localId);
        assert.deepEqual(await db('/claims/' + existing.localId, 'GET'), oldClaim);
        assert.deepEqual(await db('/portal/' + legacyId, 'GET'), oldPortal);
        console.log('PASS: actual Firebase Auth and Database emulators, first activation, legacy password assignment and reset, stable UID/code/aids.');
    } finally {
        child.kill();
    }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
