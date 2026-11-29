const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(process.argv[2], 'utf8');
for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(script[1]);
function section(start,end) {
  const offset = html.indexOf('function '+start+'(');
  assert(offset >= 0);
  const stop = html.indexOf('function '+end+'(',offset);
  assert(stop > offset);
  return html.slice(offset,stop);
}
const main = {rid:'edit-a',id:'900000001',name:'Synthetic Name'};
const other = {rid:'edit-b',id:'900000002',name:'Synthetic Name'};
const data = {db_edit_requests:[main,other],db_children_reqs:{childA:{id:main.id,payload:['Child A']},childB:{id:other.id,payload:['Child B']}},claims:{oldUid:{id:main.id}},db_families:[{id:main.id,code:'J-1'}],db_aids:[{id:main.id,type:'Food'}]};
const preserved = JSON.stringify([data.claims,data.db_families,data.db_aids]);
const writes = [];
let visible, listener, focused, modal, notice;
const reason = {value:'',focus(){focused=true}};
const sandbox = {
  localDB:data,getDB:k=>data[k],
  openModal:markup=>{visible=true;modal=markup;reason.value=''},
  closeModal:()=>{visible=false},
  document:{getElementById:id=>id==='rejectReason'?reason:{addEventListener(type, fn, opts){assert.equal(type,'submit');assert.equal(opts.once,true);listener=fn}}},
  audit:(...args)=>writes.push(['audit',...args]),
  logReq:(...args)=>writes.push(['log',...args]),
  saveDB:(k,v)=>writes.push(['save',k,v.map(x=>x.rid)]),
  rdb:{ref:path=>({remove:()=>writes.push(['remove',path])})},
  isChildEdit:()=>false,REQ_LABEL:{db_children:'child'},
  loadPendingAddRequests(){},switchTab(){},toast(msg){notice=msg}
};
vm.createContext(sandbox);
vm.runInContext(section('confirmRequestRejection','warmAccountService').split('let _pwBusy')[0]+section('rejectRequest','answerComplaint'),sandbox);
function submit(value) {
  assert(visible);
  reason.value=value;
  let prevented=false;
  listener({preventDefault(){prevented=true}});
  assert(prevented);
  assert.equal(visible,false);
}
sandbox.rejectRequest(0);
assert(visible && focused && modal.includes('onclick="closeModal()"'));
sandbox.closeModal();
assert.deepEqual(writes,[]);
assert.deepEqual(data.db_edit_requests,[main,other]);
sandbox.rejectRequest(0);
data.db_edit_requests=[other,{...main}];
submit('  Synthetic reason  ');
assert.deepEqual(data.db_edit_requests,[other]);
assert.deepEqual(writes.find(x=>x[0]==='log').slice(1,6),[main.rid,main.id,'db_edit_requests','rejected','Synthetic reason']);
sandbox.rejectRequest(0);
data.db_edit_requests=[];
const previousCount=writes.length;
submit('');
assert(notice);
assert.equal(writes.length,previousCount);
sandbox.rejectAddReq('db_children','childA');
assert.equal(writes.length,previousCount);
submit('');
assert.deepEqual(Object.keys(data.db_children_reqs),['childB']);
assert(writes.some(x=>x[0]==='remove' && x[1]==='db_children_reqs/childA'));
assert(writes.some(x=>x[0]==='log' && x[1]==='childA' && x[5]===''));
assert.equal(JSON.stringify([data.claims,data.db_families,data.db_aids]),preserved);
assert(!/rejectRequest\([^;]*\);closeModal/.test(html));
assert(!/rejectAddReq\([^;]*\);closeModal/.test(html));
console.log('PASS: inline JavaScript syntax, cancel with zero writes, stable request selection after reorder, stale request guard, optional reason, and unchanged family/account/aid fixtures.');
