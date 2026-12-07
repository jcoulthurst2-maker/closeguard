import test from 'node:test';
import assert from 'node:assert/strict';
import {SCHEMA,FIXTURES,initialState,validateState,restoreState,sameDraft,profile,applyChange,intentFor,nextPeriod} from '../site/customer-sop-model.mjs';
const docs=(...periods)=>periods.map(period=>({period,sha256:FIXTURES[period]}));
const observed=(...periods)=>({documents:docs(...periods),statement:'ties-to-source',holds:3});
const first=()=>initialState();
const draft=(s,org='alder',owner='accounting')=>applyChange(s,{kind:'draft',org,owner}).next;
const approve=(s,org='alder')=>applyChange(s,{kind:'approve',org,revision:s.orgs[org].draft}).next;
const record=(s,org,period='2041-01',previous=null)=>applyChange(s,{kind:'record',org,intent:intentFor(s,org,previous),observed:observed(period)});
test('first-use scoped defaults',()=>{const s=validateState(first());assert.equal(s.schema,SCHEMA);assert.equal(profile(s,'alder').owner,'brokerage');assert.equal(profile(s,'cove').owner,'treasury');});
test('draft cannot affect active version',()=>{const s=draft(first());assert.equal(profile(s,'alder').version,1);assert.equal(s.orgs.alder.draft.version,2);});
test('approve current exact draft; former version preserved',()=>{const s=approve(draft(first()));assert.deepEqual(s.orgs.alder.profiles,[{version:1,owner:'brokerage'},{version:2,owner:'accounting'}]);});
test('approval cannot cross organizations',()=>{const s=draft(first());assert.throws(()=>applyChange(s,{kind:'approve',org:'cove',revision:s.orgs.alder.draft}),/draft changed/);});
test('approval rejects an obsolete snapshot',()=>{const s=draft(first());assert.throws(()=>applyChange(s,{kind:'approve',org:'alder',revision:{version:2,owner:'treasury'}}),/draft changed/);});
test('discard leaves approved version intact',()=>{const s=draft(first()),r=applyChange(s,{kind:'discard',org:'alder',revision:s.orgs.alder.draft}).next;assert.deepEqual(r.orgs.alder,first().orgs.alder);});
test('allows a bounded named owner only; no free-form override or prototype access',()=>{assert.throws(()=>draft(first(),'alder','clearHolds'),/supported evidence team/);assert.throws(()=>draft(first(),'constructor'),/not supported/);});
test('same data leads to different routing and the exact same observed holds',()=>{const s=record(first(),'alder').next,t=record(s,'cove');assert.notEqual(s.orgs.alder.receipts[0].owner,t.receipt.owner);assert.equal(s.orgs.alder.receipts[0].holds,t.receipt.holds);assert.deepEqual(s.orgs.alder.receipts[0].documents,t.receipt.documents);});
test('duplicate record returns original without changing epoch',()=>{const o=record(first(),'alder'),d=record(o.next,'alder');assert.equal(d.duplicate,true);assert.equal(d.next.epoch,o.next.epoch);assert.equal(d.receipt.key,o.receipt.key);});
test('historical run remains pinned when approved revision changes; later case differs',()=>{const o=record(first(),'alder'),s=approve(draft(o.next)),t=record(s,'alder');assert.equal(t.receipt.version,2);assert.deepEqual(t.next.orgs.alder.receipts[0],o.receipt);});
test('next repeat is sequential and retains procedure only',()=>{const r=record(first(),'alder'),d=record(r.next,'alder','2041-02',r.receipt.key);assert.equal(d.receipt.continuedFrom,r.receipt.key);assert.equal(d.receipt.owner,r.receipt.owner);assert.notDeepEqual(d.receipt.documents,r.receipt.documents);assert.ok(!('approval' in d.receipt));});
test('cannot reuse old run after policy revision or in another organization',()=>{const r=record(first(),'alder'),s=approve(draft(r.next));assert.throws(()=>intentFor(s,'alder',r.receipt.key),/older SOP/);assert.throws(()=>intentFor(s,'cove',r.receipt.key),/another organization/);});
test('stale intent rejected between tabs',()=>{const s=first(),old=intentFor(s,'alder');assert.throws(()=>applyChange(approve(draft(s)),{kind:'record',org:'alder',intent:old,observed:observed('2041-01')}),/current|changed/);});
test('repeat rejects duplicate, skipped, and grouped periods',()=>{const r=record(first(),'alder'),x=intentFor(r.next,'alder',r.receipt.key);for(const periods of [['2041-01'],['2041-03'],['2041-02','2041-03']])assert.throws(()=>applyChange(r.next,{kind:'record',org:'alder',intent:x,observed:observed(...periods)}),/new 2041-02/);});
test('unsupported or altered source format falls back to ordinary statement workflow',()=>{const s=first(),x=intentFor(s,'alder'),o=observed('2041-01');o.documents[0].sha256='a'.repeat(64);assert.throws(()=>applyChange(s,{kind:'record',org:'alder',intent:x,observed:o}),/not part of the known synthetic/);});
test('discontinuous, duplicate and script-supplied periods rejected',()=>{const s=first(),x=intentFor(s,'alder');for(const p of [['2041-01','2041-03'],['2041-01','2041-01'],['2041-01','<script>']])assert.throws(()=>applyChange(s,{kind:'record',org:'alder',intent:x,observed:observed(...p)}),/not part of the known synthetic/);});
test('unverified financial controls cannot create receipt',()=>{const s=first(),x=intentFor(s,'alder');for(const changes of [{holds:null},{statement:'no controls'},{holds:-1}])assert.throws(()=>applyChange(s,{kind:'record',org:'alder',intent:x,observed:{...observed('2041-01'),...changes}}),/known evidence status/);});
test('storage rejects an added arbitrary authorization field',()=>{const r=record(first(),'alder'),s=r.next;s.orgs.alder.receipts[0].approvedForPosting=true;assert.throws(()=>validateState(s),/inconsistent/);});
test('backup lineage cannot be moved into another organization',()=>{const r=record(first(),'alder'),s=r.next;s.orgs.cove.receipts.push(r.receipt);assert.throws(()=>validateState(s),/inconsistent/);});
test('known months only; new format requires implementation qualification',()=>{assert.equal(nextPeriod('2041-04'),'2041-05');for(const x of ['2041-05','2034-05','2041-00',null])assert.equal(nextPeriod(x),null);});

test('standalone and repeat lineage cannot alias the same period and revision',()=>{const original=record(first(),'alder','2041-02'),january=record(original.next,'alder');assert.throws(()=>record(january.next,'alder','2041-02',january.receipt.key),/different run lineage/);assert.equal(january.next.orgs.alder.receipts[0].continuedFrom,null);const continuation=record(record(first(),'alder').next,'alder','2041-02','1:2041-01');assert.throws(()=>record(continuation.next,'alder','2041-02'),/different run lineage/);});

test('same-content replacement never reuses a consumed draft identity',()=>{
 for(const org of ['alder','cove']){
  const old=draft(first(),org), snapshot=structuredClone(old.orgs[org].draft);
  const cleared=applyChange(old,{kind:'discard',org,revision:snapshot}).next;
  const replacement=draft(cleared,org), current=JSON.parse(JSON.stringify(replacement)).orgs[org].draft;
  assert.equal(current.version,snapshot.version);assert.equal(current.owner,snapshot.owner);
  assert.notEqual(current.draftId,snapshot.draftId);assert.ok(!sameDraft(current,snapshot));
  assert.equal(current.draftId.split(':')[0],org);
  assert.equal(Number(current.draftId.split(':')[1]),replacement.epoch);
  for(const kind of ['approve','discard'])
   assert.throws(()=>applyChange(replacement,{kind,org,revision:snapshot}),/draft changed/);
  assert.deepEqual(approve(replacement,org).orgs[org].profiles.at(-1),
   {version:current.version,owner:current.owner});
 }
});
test('draft identity differs across reset histories and does not accept altered content',()=>{
 const left=draft(first()),right=draft(first());
 const a=left.orgs.alder.draft,b=right.orgs.alder.draft;
 assert.notEqual(a.draftId,b.draftId);
 assert.throws(()=>applyChange(right,{kind:'approve',org:'alder',revision:a}),/draft changed/);
 assert.throws(()=>applyChange(right,{kind:'approve',org:'alder',revision:{...b,owner:'treasury'}}),/draft changed/);
});
test('old pending draft fails closed without deleting approved history or a current other-organization draft',()=>{
 const run=record(approve(draft(first())),'alder').next;
 const v3=draft(draft(run,'alder','treasury'),'cove');
 const legacy=structuredClone(v3), old=legacy.orgs.alder.draft;
 delete old.draftId;
 assert.throws(()=>validateState(legacy),/unreadable/);
 const migrated=restoreState(legacy);
 assert.deepEqual(migrated.dropped,['alder']);
 assert.equal(migrated.state.orgs.alder.draft,null);
 assert.deepEqual(migrated.state.orgs.alder.receipts,run.orgs.alder.receipts);
 assert.deepEqual(migrated.state.orgs.alder.profiles,run.orgs.alder.profiles);
 assert.deepEqual(migrated.state.orgs.cove,v3.orgs.cove);
 assert.deepEqual(legacy.orgs.alder.draft,{version:3,owner:'treasury'});
 const newDraft=draft(migrated.state,'alder','treasury');
 assert.throws(()=>applyChange(newDraft,{kind:'approve',org:'alder',revision:old}),/draft changed/);
});
test('migration cannot sanitize corrupt history or malformed/foreign draft identity',()=>{
 const saved=record(draft(first()),'alder').next;
 const legacy=structuredClone(saved);
 delete legacy.orgs.alder.draft.draftId;
 legacy.orgs.alder.receipts[0].statement='approved';
 assert.throws(()=>restoreState(legacy),/inconsistent/);
 const foreign=structuredClone(saved);
 foreign.orgs.alder.draft.draftId=foreign.orgs.alder.draft.draftId.replace(/^alder:/,'cove:');
 assert.throws(()=>restoreState(foreign),/unreadable/);
 const missing=structuredClone(saved);
 missing.orgs.alder.draft.draftId=null;
 assert.throws(()=>restoreState(missing),/unreadable/);
});
