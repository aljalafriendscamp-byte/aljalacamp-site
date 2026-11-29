const fs = require('node:fs');

const values = node => Object.values(node || {}).filter(Boolean);
const identity = value => String(value ?? '')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[^0-9]/g, '');
const codeOf = value => String(value ?? '').trim().toLowerCase();

function indexBy(rows, keyOf) {
    const index = new Map();
    for (const row of rows) {
        const key = keyOf(row);
        if (!key) continue;
        const matches = index.get(key) || [];
        matches.push(row);
        index.set(key, matches);
    }
    return index;
}

function previewMigration(snapshot) {
    const families = values(snapshot.db_families);
    const aids = values(snapshot.db_aids);
    const claims = values(snapshot.claims);
    const portals = snapshot.portal || {};
    const byId = indexBy(families, row => identity(row[2]));
    const byCode = indexBy(families, row => codeOf(row[40]));
    const claimsById = indexBy(claims, claim => identity(claim.id));
    const issues = {
        duplicateFamilyIdentities: [...byId.values()].filter(group => group.length > 1).length,
        duplicateFamilyCodes: [...byCode.values()].filter(group => group.length > 1).length,
        familiesWithoutCode: families.filter(row => !codeOf(row[40])).length,
        aidWithoutCode: 0,
        aidWithoutUniqueFamily: 0,
        aidWithCodeIdentityConflict: 0,
        claimsWithoutUniqueFamily: claims.filter(claim => byId.get(identity(claim.id))?.length !== 1).length,
        familyIdentitiesWithMultipleClaims: [...claimsById.values()].filter(group => group.length > 1).length,
        claimsWithoutPortal: claims.filter(claim => !Object.hasOwn(portals, identity(claim.id))).length,
        portalWithoutUniqueFamily: Object.keys(portals).filter(id => byId.get(id)?.length !== 1).length
    };

    for (const aid of aids) {
        const code = codeOf(aid[6]);
        const identityMatches = byId.get(identity(aid[1]));
        const codeMatches = byCode.get(code);
        if (!code) issues.aidWithoutCode++;
        if (identityMatches?.length !== 1) issues.aidWithoutUniqueFamily++;
        if (code && (codeMatches?.length !== 1 || identityMatches?.length !== 1 ||
            codeMatches[0] !== identityMatches[0])) issues.aidWithCodeIdentityConflict++;
    }

    return {
        totals:{families:families.length, aids:aids.length, claims:claims.length, portals:Object.keys(portals).length},
        issues,
        writes:0
    };
}

if (require.main === module) {
    const filename = process.argv[2];
    if (!filename) {
        process.stderr.write('Usage: node tools/preview-migration.cjs snapshot.json\n');
        process.exitCode = 1;
    } else {
        const snapshot = JSON.parse(fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, ''));
        process.stdout.write(JSON.stringify(previewMigration(snapshot), null, 2) + '\n');
    }
}

module.exports = {previewMigration};
