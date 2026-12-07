// CloseGuard: bounded synthetic implementation configuration; never financial authority.
export const SCHEMA='cg-local-practice-sop-v1';
export const ORGANIZATIONS=Object.freeze({'alder':'Alder House (fictional)','cove':'Cove Partners (fictional)'});
export const ROUTES=Object.freeze({brokerage:'Brokerage Operations',treasury:'Treasury Operations',accounting:'Fund Accounting'});
export const FIXTURES=Object.freeze({
 '2034-05':'73f98dc4fac1317c0be9f700cc5551daab2a0f0e53a0b920f66e84a557febab4',
 '2041-01':'a4c79b978d1c711a3db9325ce72ed5196ffe6a652194fcb882db606de9b10fc7',
 '2041-02':'9d2626c77330b50e72a3f2df709a5f11994d97117928921b5c8f5dc9aa58279e',
 '2041-03':'831615924b633c4840f383c8aea86cf594eb38135e915be2a32760b22b46218b',
 '2041-04':'6147a4d6a082645adc7a15f29f4517c79bcd489858e9f04d520592d61102d935',
 '2041-05':'dc93112ab1059a97b61e9b314b050e47c6cf5e435153a425e45869df173b4a97'
});
const ORG_IDS=Object.keys(ORGANIZATIONS), OWNER_IDS=Object.keys(ROUTES),own=(o,k)=>Object.hasOwn(o??{},k);
const keys=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>own(o,x));
const safeInt=(n,max)=>Number.isSafeInteger(n)&&n>=1&&n<=max;
const fail=message=>{throw Error(message);};
const orgFail=()=>fail('This fictional organization is not supported.');
const days='The SOP routes follow-up only. It does not change statement checks, clear evidence holds, verify the ledger, approve the close or authorize posting.';
export const BOUNDARY=days;
export function initialState(){
 return {schema:SCHEMA,epoch:0,orgs:{
  alder:{profiles:[{version:1,owner:'brokerage'}],draft:null,receipts:[]},
  cove:{profiles:[{version:1,owner:'treasury'}],draft:null,receipts:[]}
 }};
}
function sourceSet(s){
 if(!Array.isArray(s)||s.length<1||s.length>5||!s.every(d=>keys(d,['period','sha256'])&&own(FIXTURES,d.period)&&FIXTURES[d.period]===d.sha256))return false;
 if(s.length===1)return true;
 return s.every((d,i)=>d.period.startsWith('2041-')&&(!i||Number(d.period.slice(5))===Number(s[i-1].period.slice(5))+1));
}
const sig=(v,docs)=>v+':'+docs.map(d=>d.period).join(',');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const PROFILE_KEYS=['version','owner'], DRAFT_KEYS=['version','owner','draftId'];
const draftIdPattern=/^(alder|cove):([1-9][0-9]*):[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validIdentity=(value,org,epoch)=>{
 const match=typeof value==='string'?draftIdPattern.exec(value):null;
 return !!match&&match[1]===org&&safeInt(Number(match[2]),epoch);
};
export const sameDraft=(a,b)=>keys(a,DRAFT_KEYS)&&keys(b,DRAFT_KEYS)&&
 a.draftId===b.draftId&&a.version===b.version&&a.owner===b.owner;
function inspectState(value,allowLegacyDrafts=false){
 const limit=Number.MAX_SAFE_INTEGER-1;
 if(!keys(value,['schema','epoch','orgs'])||value.schema!==SCHEMA||!(value.epoch===0||safeInt(value.epoch,limit))||!keys(value.orgs,ORG_IDS))fail('Saved SOP records are unavailable. Continue without an SOP; do not trust or overwrite the saved practice state.');
 for(const org of ORG_IDS){
  const x=value.orgs[org], original=initialState().orgs[org].profiles[0];
  if(!keys(x,['profiles','draft','receipts'])||!Array.isArray(x.profiles)||!safeInt(x.profiles.length,50)||
    !x.profiles.every((v,i)=>keys(v,PROFILE_KEYS)&&v.version===i+1&&OWNER_IDS.includes(v.owner))||
    !same(x.profiles[0],original)||
    !(x.draft===null||((keys(x.draft,DRAFT_KEYS)&&validIdentity(x.draft.draftId,org,value.epoch)||allowLegacyDrafts&&keys(x.draft,PROFILE_KEYS))&&
      safeInt(x.draft.version,50)&&x.draft.version===x.profiles.length+1&&OWNER_IDS.includes(x.draft.owner)))||
    !Array.isArray(x.receipts)||x.receipts.length>100)fail('Saved SOP history is unreadable. Continue without an SOP.');
  const prior=new Map();
  for(const r of x.receipts){
   if(!keys(r,['key','org','version','owner','documents','continuedFrom','holds','statement'])||
    !safeInt(r.version,x.profiles.length)||r.org!==org||r.owner!==x.profiles[r.version-1].owner||
    !sourceSet(r.documents)||r.key!==sig(r.version,r.documents)||prior.has(r.key)||
    !Number.isSafeInteger(r.holds)||r.holds<0||r.holds>5000||r.statement!=='ties-to-source')fail('Saved SOP run history is inconsistent. Continue without an SOP.');
   if(r.continuedFrom!==null){
    const earlier=prior.get(r.continuedFrom);
    if(!earlier||earlier.version!==r.version||r.documents.length!==1||
      r.documents[0].period!==nextPeriod(earlier.documents.at(-1).period))fail('Saved SOP run lineage is inconsistent. Continue without an SOP.');
   }
   prior.set(r.key,r);
  }
 }
 return value;
}
export function validateState(value){return inspectState(value);}
export function restoreState(value){
 // Validate all fields and history before dropping pre-identity pending drafts.
 // Do not upgrade a review intent that has no attributable draft identity.
 inspectState(value,true);
 const dropped=ORG_IDS.filter(org=>keys(value.orgs[org].draft,PROFILE_KEYS));
 if(!dropped.length)return {state:value,dropped};
 const state=structuredClone(value);
 for(const org of dropped)state.orgs[org].draft=null;
 return {state:validateState(state),dropped};
}
export function profile(state,org){if(!ORG_IDS.includes(org))return orgFail();return state.orgs[org].profiles.at(-1);}
export function nextPeriod(period){
 const match=/^2041-0([1-4])$/.exec(period);
 return match?'2041-0'+(Number(match[1])+1):null;
}
export function intentFor(state,org,previous=null){
 const {version,owner}=profile(state,org);
 if(previous===null)return {org,version,owner,expected:null,continuedFrom:null};
 const past=state.orgs[org].receipts.find(x=>x.key===previous);
 if(!past||past.version!==version)fail('This run used an older SOP or belongs to another organization. Start a fresh run with the current approved version.');
 const expected=nextPeriod(past.documents.at(-1).period);
 if(!expected)fail('No later practice statement is available for that run.');
 return {org,version,owner,expected,continuedFrom:past.key};
}
export function receiptFor(state,intent,observed){
 const fresh=intentFor(state,intent.org,intent.continuedFrom);
 if(!same(fresh,intent))fail('The approved SOP changed. Select it again before using any prior run.');
 const docs=observed.documents;
 if(!sourceSet(docs))fail('This source is not part of the known synthetic practice set. The statement remains separate; no SOP run was saved.');
 if(intent.expected&&(docs.length!==1||docs[0].period!==intent.expected))
  fail('Select only the new '+intent.expected+' practice statement. A prior or different period is not a repeat run.');
 if(observed.statement!=='ties-to-source'||!Number.isSafeInteger(observed.holds)||observed.holds<0||observed.holds>5000)
  fail('An SOP run can only reference statement results from a qualified synthetic PDF with known evidence status.');
 return {key:sig(fresh.version,docs),org:fresh.org,version:fresh.version,owner:fresh.owner,documents:docs,continuedFrom:fresh.continuedFrom,holds:observed.holds,statement:observed.statement};
}
export function applyChange(state,command){
 validateState(state);
 const {org,kind}=command;
 if(!ORG_IDS.includes(org))return orgFail();
 const next=structuredClone(state),record=next.orgs[org];
 if(kind==='draft'){
  if(!OWNER_IDS.includes(command.owner)||record.profiles.length>=50)fail('Choose a supported evidence team within the local revision limit.');
  if(record.draft)fail('Confirm or discard the pending draft before creating another revision.');
  if(profile(next,org).owner===command.owner)fail('Choose a different evidence follow-up team for the revision.');
   // Allocate only in the serialized writer. The epoch advances on every
  // committed operation, and the random suffix separates reset histories.
  if(typeof globalThis.crypto?.randomUUID!=='function')fail('This browser cannot create a fresh practice draft identity.');
  record.draft={version:record.profiles.length+1,owner:command.owner,draftId:org+':'+(next.epoch+1)+':'+globalThis.crypto.randomUUID()};
 }else if(kind==='approve'||kind==='discard'){
  if(!sameDraft(record.draft,command.revision))fail('The draft changed. Review the current draft before continuing.');
  if(kind==='approve')record.profiles.push({version:record.draft.version,owner:record.draft.owner});
  record.draft=null;
 }else if(kind==='record'){
  if(org!==command.intent?.org)orgFail();
  const r=receiptFor(next,command.intent,command.observed),old=record.receipts.find(x=>x.key===r.key);
  if(old){
   if(old.continuedFrom!==r.continuedFrom)
    fail('This period was already saved with different run lineage. The original history is unchanged; no repeat run was recorded.');
   return {next:state,receipt:old,duplicate:true};
  }
  if(record.receipts.length>=100)fail('The practice history is full. Existing runs are preserved.');
  record.receipts.push(r);
  next.epoch++;
  return {next:validateState(next),receipt:r,duplicate:false};
 }else fail('Unsupported SOP operation.');
 next.epoch++;
 return {next:validateState(next)};
}
