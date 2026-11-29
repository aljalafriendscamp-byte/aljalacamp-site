const fixtureId = '900000001';
const fixtureUid = 'old-test-account';
const fixtureAids = [['Synthetic Name', fixtureId, 'A', 'Food A', '2026-11-28', 2]];
const fixtureRow = Object.assign(Array(40).fill(''), {0:'A', 1:'Synthetic Name', 2:fixtureId, 5:'0590000001'});
const submitted = [];
let fixtureRequests = [];
const authMock = {
    currentUser: null,
    async setPersistence() {},
    async signOut() { this.currentUser = null; },
    async signInWithEmailAndPassword(email, password) {
        if (email !== fixtureId + '@camp.local' || password !== 'Synthetic legacy 9') throw Error('Bad fixture sign-in');
        this.currentUser = {uid:fixtureUid,email};
        return {user:this.currentUser};
    }
};
window.firebase = {
    initializeApp() {},
    auth:Object.assign(() => authMock,{Auth:{Persistence:{SESSION:'session'}}}),
    database:() => ({
        ref(path) {
            return {
                async once() {
                    if (path !== 'portal/' + fixtureId || authMock.currentUser?.uid !== fixtureUid) throw Error('Unexpected fixture read');
                    return {val:() => ({row:fixtureRow, code:'A001', aids:fixtureAids, reqs:fixtureRequests})};
                },
                async push(item) { submitted.push({path,item}); }
            };
        }
    })
};

async function verify() {
    const assert = (ok, message) => { if (!ok) throw Error(message); };
    const el = id => document.getElementById(id);
    const tick = () => new Promise(resolve => setTimeout(resolve, 25));
    el('normalId').value = fixtureId;
    el('normalPassword').value = 'Synthetic legacy 9';
    el('normalLoginForm').requestSubmit();
    for (let i=0; i<40 && currentId !== fixtureId; i++) await tick();
    await tick();
    assert(auth.currentUser.uid === fixtureUid, 'legacy UID changed');
    assert(currentId === fixtureId && window.famCode === 'A001', 'family link or code changed');
    assert(portalAids.length === 1 && portalAids[0][3] === 'Food A', 'missing existing aid');
    assert(document.body.classList.contains('modern-portal'), 'missing modern portal class');
    assert(el('reportedInjuries').textContent === 'غير محدد', 'legacy row without index 41 did not default reportedInjuries cleanly');
    switchView('addOrphan');
    el('orphanName').value = 'Synthetic child';
    el('orphanId').value = '900000021';
    el('orphanDate').value = '2020-03-05';
    el('orphanGuardian').value = 'Synthetic guardian';
    el('orphanGuardianId').value = '900000022';
    el('orphanParentName').value = 'Synthetic Parent';
    el('addOrphanForm').requestSubmit();
    for (let i=0; i<40 && !submitted.length; i++) await tick();
    assert(submitted.length === 1, 'orphan request was not submitted');
    assert(submitted[0].path === 'inbox/' + fixtureId, 'wrong request destination');
    assert(submitted[0].item.type === 'db_orphans' && submitted[0].item.payload[1] === '900000021' && submitted[0].item.payload[4] === '900000022' && submitted[0].item.payload[6] === 'Synthetic Parent', 'wrong request data');
    fixtureRequests = [{ty:'تسجيل يتيم',d:'2026-11-28',st:'accepted',r:''}];
    await loadPortal(fixtureId);
    assert(portalReqs[0].st === 'accepted', 'approval was not available in the refreshed portal');
    assert(window.famCode === 'A001' && portalAids[0][3] === 'Food A', 'portal refresh changed aid or code');
    const signImg = document.querySelector('.dev-sign img');
    assert(signImg && signImg.complete && signImg.naturalWidth > 0, 'portal signature image missing or failed to load');
    const signLink = document.querySelector('a.dev-sign');
    assert(signLink && signLink.getAttribute('href') === 'https://wa.me/972567074041', 'portal signature WhatsApp link missing');
    signLink.addEventListener('click', e => e.preventDefault(), { once: true });
    signLink.click();
    const waReveal = document.querySelector('.dev-wa-num');
    assert(waReveal && !waReveal.hidden && waReveal.textContent.includes('+972567074041'), 'portal WhatsApp number did not reveal on click');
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
