const {spawnSync} = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'public');
const admin = path.join(web, 'admin_aljalafriendscamp20-26$$.html');
const portal = path.join(web, 'index.html');
const assets = path.join(web, 'assets');
const checks = [
    ['rejection.cjs', admin],
    ['history-and-settings.cjs', assets],
    ['family-edit-audit.cjs', admin, path.join(assets, 'admin-family-history.js')],
    ['sectors.cjs', path.join(assets, 'admin-sectors.js')],
    ['vulnerable.cjs', path.join(assets, 'admin-vulnerable.js')],
    ['orphan-links.cjs', admin, portal],
    ['excel-and-codes.cjs', admin, assets],
    ['subscriptions.cjs', path.join(assets, 'admin-subscriptions.js')],
    ['migration-preview.cjs']
];

for (const [script, ...args] of checks) {
    const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], {stdio:'inherit'});
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
}
