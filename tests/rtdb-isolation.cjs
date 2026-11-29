const assert = require('node:assert/strict');

const project = 'demo-jala-audit';
const authBase = 'http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:';
const databaseBase = 'http://127.0.0.1:19000';
const ns = project + '-default-rtdb';
const password = 'Synthetic fixture 22';
const firstId = '900000001';
const secondId = '900000002';

async function account(action, email) {
    const response = await fetch(authBase + action + '?key=demo-web-key', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email, password, returnSecureToken:true})
    });
    const value = await response.json();
    assert(response.ok, 'Auth emulator rejected ' + action + ': ' + JSON.stringify(value));
    return value;
}

function database(path, method, credential, body) {
    const url = new URL(databaseBase + path + '.json');
    url.searchParams.set('ns', ns);
    if (credential && credential !== 'owner') url.searchParams.set('auth', credential);
    const headers = {'Content-Type':'application/json'};
    if (credential === 'owner') headers.Authorization = 'Bearer owner';
    return fetch(url, {method, headers, body:body === undefined ? undefined : JSON.stringify(body)});
}

async function expectWrite(path, credential, body, allowed) {
    const response = await database(path, 'PUT', credential, body);
    assert.equal(response.ok, allowed, 'Unexpected write result for ' + path + ': ' + response.status);
    if (!allowed) assert([401, 403].includes(response.status), 'Expected a permission denial');
}

async function expectRead(path, credential, allowed) {
    const response = await database(path, 'GET', credential);
    assert.equal(response.ok, allowed, 'Unexpected read result for ' + path + ': ' + response.status);
    if (!allowed) assert([401, 403].includes(response.status), 'Expected a permission denial');
    if (allowed) return response.json();
}

async function run() {
    const first = await account('signUp', firstId + '@camp.local');
    const second = await account('signUp', secondId + '@camp.local');
    const admin = await account('signUp', 'admin@example.invalid');
    const limited = await account('signUp', 'limited@example.invalid');
    const original = {code:'A001', aids:[['Synthetic aid', firstId, 'A', 'Food', '2026-11-28', 2]]};
    await expectWrite('/', 'owner', {
        claims:{[first.localId]:{id:firstId}, [second.localId]:{id:secondId}},
        admins:{[admin.localId]:'super_admin', [limited.localId]:'limited_admin'},
        portal:{[firstId]:original, [secondId]:{code:'A002'}}
    }, true);

    const login = await account('signInWithPassword', firstId + '@camp.local');
    assert.equal(login.localId, first.localId);
    assert.deepEqual(await expectRead('/portal/' + firstId, login.idToken, true), original);
    await expectRead('/portal/' + secondId, login.idToken, false);
    await expectRead('/portal/' + firstId, second.idToken, false);
    await expectRead('/portal/' + firstId, null, false);

    const item = {type:'db_orphans', date:'2026-11-28', payload:['Synthetic name']};
    await expectWrite('/inbox/' + firstId + '/new', login.idToken, item, true);
    await expectWrite('/inbox/' + secondId + '/new', login.idToken, item, false);
    await expectWrite('/inbox/' + firstId + '/new', login.idToken, item, false);
    await expectRead('/inbox/' + firstId, login.idToken, false);

    const history = {a:'Synthetic edit', changes:[{field:'Phone', before:'0590000001', after:'0590000002'}]};
    await expectWrite('/family_history/' + firstId + '/event', admin.idToken, history, true);
    assert.deepEqual(await expectRead('/family_history/' + firstId + '/event', admin.idToken, true), history);
    await expectRead('/family_history/' + firstId, limited.idToken, false);
    await expectWrite('/family_history/' + firstId + '/limited', limited.idToken, history, false);
    await expectRead('/family_history/' + firstId, login.idToken, false);
    await expectWrite('/db_orphans_reqs/demo', admin.idToken, {id:firstId}, true);
    await expectWrite('/db_orphans_reqs/limited', limited.idToken, {id:firstId}, false);
    const decision = {type:'db_orphans', status:'accepted'};
    const updated = await database('/', 'PATCH', admin.idToken, {
        ['portal/' + firstId + '/reqs']:[decision],
        'db_reqlog/demo':{fid:firstId, ty:'db_orphans', st:'accepted'},
        'db_orphans_reqs/demo':null
    });
    assert(updated.ok, 'Admin could not publish the synthetic request decision');
    assert.equal((await expectRead('/portal/' + firstId, login.idToken, true)).reqs[0].status, 'accepted');
    const after = await expectRead('/portal/' + firstId, login.idToken, true);
    assert.equal(after.code, original.code);
    assert.deepEqual(after.aids, original.aids);
    assert.deepEqual(await expectRead('/portal/' + secondId, second.idToken, true), {code:'A002'});

    console.log('PASS: legacy UID and portal, cross-family database isolation, inbox ownership, and super-admin-only family history.');
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
