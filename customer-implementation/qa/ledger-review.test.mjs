import test from 'node:test';
import assert from 'node:assert/strict';
import {LEDGER_BOOK,LEDGER_REVIEW_SCHEMA,MAX_LEDGER_BYTES,parseLedgerReview,reviewTrial} from '../site/ledger-review-model.mjs';
const january='2041-01', february='2041-02';
const janRef='TRAINING-JAN', febRef='TRAINING-FEB';
const stamp='a'.repeat(64);
const base=(period=january)=>({
 period,sourceSha256:(period===january?'b':'c').repeat(64),opening:'430.00',closing:'453.39',
 rows:[{id:'BANK-A',date:period+'-06',dateStatus:'observed',amount:'51.30',page:2,row:42},
       {id:'BANK-B',date:period+'-07',dateStatus:'observed',amount:'-27.91',page:2,row:45}],
});
const independent=(period=january)=>({
 period,reference:period===january?janRef:febRef,opening:'430.00',closing:'453.39',
 rows:[{id:'GL-231',date:period+'-07',amount:'-27.91'},{id:'GL-101',date:period+'-06',amount:'51.30'}],
});
const input=(...periods)=>({schema:LEDGER_REVIEW_SCHEMA,synthetic:true,book:LEDGER_BOOK,currency:'USD',periods});
const run=(s=[base()],l=input(independent()))=>reviewTrial({statements:s,input:l,ledgerSha256:stamp});
const bytes=s=>new TextEncoder().encode(s);
test('two independently labeled signed lines reconcile exactly without statement ID or original row order',()=>{
 const a=run();assert.equal(a.status,'No differences in supplied records');
 const r=a.coverage[0];assert.equal(r.exact,2);assert.equal(r.statement.activity,'23.39');assert.equal(r.ledger.recalculated,'453.39');
 assert.deepEqual(r.deltas,{opening:'0.00',activity:'0.00',closing:'0.00'});
 assert.deepEqual(r.entries.map(e=>[e.statement.page,e.statement.row,e.statement.id,e.ledger.id]),
  [[2,42,'BANK-A','GL-101'],[2,45,'BANK-B','GL-231']]);
 assert.match(a.notice,/not independently authenticated/);
});
test('a zero-delta timing difference holds both records without inventing a match',()=>{
 const l=independent();l.rows[0].date='2041-01-08'; const a=run([base()],input(l)), r=a.coverage[0];
 assert.equal(a.status,'Review required');assert.equal(r.deltas.closing,'0.00');assert.equal(r.exact,1);
 assert.deepEqual(r.entries.map(e=>e.status),['Exact unique','Statement only','Ledger only']);
});
test('offsetting wrong amounts are exceptions even though ending activity agrees',()=>{
 const l=independent();l.rows[0].amount='-28.00';l.rows[1].amount='51.39';
 const r=run([base()],input(l)).coverage[0];assert.equal(r.deltas.activity,'0.00');
 assert.equal(r.exact,0);assert.equal(r.reasons.length,1);assert.equal(r.entries.length,4);
});
test('sign change is never treated as same activity and causes arithmetic exceptions',()=>{
 const l=independent();l.rows[0].amount='27.91';const r=run([base()],input(l)).coverage[0];
 assert.equal(r.ledger.variance,'55.82');assert.equal(r.deltas.activity,'-55.82');assert.equal(r.exact,1);
});
test('same day same signed amount is ambiguous instead of paired by position',()=>{
 const s=base(), l=independent();s.rows.push({...s.rows[0],id:'BANK-C',row:98});l.rows.push({...l.rows[1],id:'GL-102'});
 s.closing=l.closing='504.69';
 const r=run([s],input(l)).coverage[0];assert.equal(r.deltas.closing,'0.00');assert.equal(r.exact,1);
 assert.equal(r.entries.filter(e=>e.status==='Ambiguous repeated cash key').length,4);
});
test('inferred statement rows remain unsupported and block otherwise plausible same-amount pairs',()=>{
 const s=base(),l=independent();
 s.rows.push({...s.rows[0],id:'BANK-C',row:98,dateStatus:'inferred'});
 s.closing='504.69';
 const r=run([s],input(l)).coverage[0];
 assert.equal(r.exact,1);assert.equal(r.entries.filter(e=>e.status==='Ambiguous amount with unresolved date').length,2);
 assert.equal(r.entries.find(e=>e.status==='Date requires independent support').statement.row,98);
});
test('missing ledger periods are explicit, retain statement fingerprint and do not imply complete coverage',()=>{
 const a=run([base(february),base()],input(independent()));assert.equal(a.covered,1);assert.equal(a.loaded,2);
 const r=a.coverage.at(-1);assert.equal(r.status,'No ledger supplied');assert.equal(r.sourceSha256,'c'.repeat(64));assert.ok(!r.ledger);
});
test('adjacent supplied ledger mismatch remains visible in addition to the month-level comparison',()=>{
 const a=run([base(),base(february)],input(independent(),independent(february)));
 assert.equal(a.coverage[0].status,'No differences in supplied records');
 assert.match(a.coverage[1].reasons.join(' '),/preceding supplied ledger closing/);
});
test('comparison canonicalizes period and retained evidence row order without losing duplicates',()=>{
 const s=base(),l=independent();s.rows.push({...s.rows[0],id:'BANK-C',row:98});l.rows.push({...l.rows[1],id:'GL-102'});
 s.closing=l.closing='504.69';
 const left=run([s],input(l));
 s.rows.reverse();l.rows.reverse();
 assert.deepEqual(run([s],input(l)),left);
});
test('rejects wrong mapping, unsupported recorded approval, currency, and real data declaration',()=>{
 for(const change of [{book:'OTHER-BOOK'},{currency:'EUR'},{synthetic:false},{approved:true}]){
  assert.throws(()=>run([base()],{...input(independent()),...change}),/unsupported|does not accept/);
 }
});
test('rejects foreign period and duplicate month or reused ledger export reference',()=>{
 assert.throws(()=>run([base()],input(independent(february))),/not in the loaded/);
 assert.throws(()=>run([base()],input(independent(),independent())),/must be unique/);
 assert.throws(()=>run([base(),base(february)],input(independent(),{...independent(february),reference:janRef})),/must be unique/);
});
test('rejects same-document ledger identity and duplicate statement source scope',()=>{
 assert.throws(()=>reviewTrial({statements:[base()],input:input(independent()),ledgerSha256:base().sourceSha256}),/separate unique input/);
 assert.throws(()=>run([base(),{...base(february),sourceSha256:base().sourceSha256}]),/separate unique input/);
});
test('rejects duplicate IDs, duplicate statement locators and invalid decimal, calendar date and row shapes',()=>{
 const l=independent();l.rows[1].id=l.rows[0].id;
 assert.throws(()=>run([base()],input(l)),/duplicates an existing ID/);
 const s=base();s.rows[1].row=s.rows[0].row;
 assert.throws(()=>run([s]),/duplicates a PDF row location/);
 for(const change of [{amount:5},{amount:'1e1'},{amount:'-0.00'},{amount:'0.00'},{date:'2041-01-00'},{date:'2041-01-40'},{cleared:true}]){
  const r=independent();r.rows[0]={...r.rows[0],...change};
  assert.throws(()=>run([base()],input(r)),/signed decimal|zero|date|fields/);
 }
 const feb=independent(february);feb.rows[0].date='2041-02-29';
 assert.throws(()=>run([base(february)],input(feb)),/valid calendar day/);
});
test('preserves decimal precision beyond the JS exact integer range',()=>{
 const s=base(),l=independent();
 s.opening=l.opening='990000000000000123.01';s.closing=l.closing='990000000000000146.40';
 const r=run([s],input(l)).coverage[0];
 assert.equal(r.statement.recalculated,'990000000000000146.40');assert.equal(r.status,'No differences in supplied records');
});
test('parser rejects invalid UTF8, malformed, deep, oversize and escaped duplicate property aliases',()=>{
 assert.throws(()=>parseLedgerReview(bytes('{"synthetic":true,"s\\u0079nthetic":false}')),/repeated field name/);
 assert.throws(()=>parseLedgerReview(bytes('{"nested":{"x":1,"x":2}}')),/repeated field name/);
 assert.throws(()=>parseLedgerReview(bytes('['.repeat(9)+'0'+']'.repeat(9))),/nesting/);
 assert.throws(()=>parseLedgerReview(new Uint8Array([0xed,0xa0,0x80])),/valid UTF-8/);
 assert.throws(()=>parseLedgerReview(new Uint8Array(MAX_LEDGER_BYTES+1)),/size limit/);
 const text={name:'{"marker": [true]}',other:{name:"value"}};
 assert.deepEqual(parseLedgerReview(bytes(JSON.stringify(text))),text);
});
