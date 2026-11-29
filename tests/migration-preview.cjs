const assert = require('node:assert/strict');
const {previewMigration} = require('../tools/preview-migration.cjs');
const a = Object.assign(Array(41).fill(''), {2:'٩٠٠٠٠٠٠٠١', 40:'A001'});
const b = Object.assign(a.slice(), {2:'900000002', 40:'A002'});
const snapshot = {
    db_families:[a,b],
    db_aids:[['Same Name','900000001','','Food','',3,'A002'],['Same Name','900000002','','Food','',1]],
    claims:{uid:{id:'900000001'}, orphan:{id:'900000003'}},
    portal:{'900000001':{code:'A001'}}
};
const before = JSON.stringify(snapshot);
const report = previewMigration(snapshot);
assert.deepEqual(report.totals,{families:2,aids:2,claims:2,portals:1});
assert.equal(report.issues.aidWithoutCode,1);
assert.equal(report.issues.aidWithCodeIdentityConflict,1);
assert.equal(report.issues.claimsWithoutUniqueFamily,1);
assert.equal(report.issues.claimsWithoutPortal,1);
assert.equal(report.writes,0);
assert.equal(JSON.stringify(snapshot),before);
console.log('PASS: migration preview counts conflicts and missing links without changing input.');
