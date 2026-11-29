const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

async function startRenderService(port, extraEnv = {}) {
  const serviceDir = path.resolve(__dirname, '../recovery-service');
  const child = spawn(process.execPath, ['start.cjs'], {
    cwd: serviceDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      CAMP_FIREBASE_PROJECT: 'aljalacamp',
      CAMP_FIREBASE_WEB_API_KEY: 'synthetic-web-key',
      CAMP_PUBLIC_SERVICE_URL: 'https://aljalacamp-recovery.onrender.com',
      CAMP_RECOVERY_SECRET: randomBytes(32).toString('hex'),
      CAMP_PASSWORD_ENCRYPTION_KEY: '',
      CAMP_ENABLE_PASSWORD_REVEAL: 'false',
      HOST: '127.0.0.1',
      PORT: String(port),
      ...extraEnv
    }
  });
  const base = 'http://127.0.0.1:' + port;
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  for (let i = 0; i < 40; i++) {
    if (child.exitCode != null) throw new Error('Render service exited early: ' + stderr);
    try {
      const res = await fetch(base + '/healthz');
      if (res.ok) return { child, base };
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  child.kill();
  throw new Error('Render service did not respond to /healthz: ' + stderr);
}

test('Render recovery-service serves Aljala activation page, healthz, headers, and CORS', async () => {
  const { child, base } = await startRenderService(19082);
  try {
    const health = await fetch(base + '/healthz');
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });

    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') || '', /text\/html/i);
    assert.match(page.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    const html = await page.text();
    assert(html.includes('مخيم الأصدقاء الجلاء'), 'Missing Aljala brand title on Render page');
    assert(html.includes('تفعيل حساب الأسرة لأول مرة'), 'Missing activation heading on Render page');
    assert(html.includes('href="https://aljalacamp.web.app/"'), 'Missing production return link on Render page');
    assert(!html.includes('https://aljalacamp-test.web.app/'), 'Test origin leaked on production mode');

    const js = await fetch(base + '/recovery.js');
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type') || '', /javascript/i);
    const css = await fetch(base + '/recovery.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type') || '', /text\/css/i);

    const corsOk = await fetch(base + '/api/change-password', {
      method: 'OPTIONS',
      headers: { Origin: 'https://aljalacamp.web.app' }
    });
    assert.equal(corsOk.status, 204);
    assert.equal(corsOk.headers.get('access-control-allow-origin'), 'https://aljalacamp.web.app');

    const corsBad = await fetch(base + '/api/change-password', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(corsBad.status, 403);
  } finally {
    child.kill();
  }
});
