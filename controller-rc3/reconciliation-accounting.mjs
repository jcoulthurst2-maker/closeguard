// Editorial projection of already established statement evidence. A typed
// interpretation explains what a reviewer needs to establish, not what has
// been posted, matched, approved, or independently corroborated.
import {cents} from './reconciliation-facts.mjs';

export const accountingVersion='cg-investigation-accounting-v1';
const currencyCode=x=>typeof x==='string'&&/^[A-Z]{3}$/.test(x);
const signedQuantity=x=>typeof x==='string'&&/^-?\d+\.\d{3}$/.test(x)?x:null;
const choose=(...parts)=>[...new Set(parts.flat().filter(Boolean))];
const directionOf=n=>n===0n?'zero':n<0n?'out':'in';
const trueConflicts=new Set(['SOURCE_UNVERIFIED','SOURCE_CONTEXT_CONFLICT','SOURCE_CATEGORY_CONFLICT','CASH_EFFECT_CONFLICT',
 'DIRECTION_CONFLICT','QUANTITY_VALUE_CONFLICT','UNEXPECTED_QUANTITY','EVIDENCE_PROFILE_CONFLICT','TYPED_CLAIM_CONFLICT','LOCAL_CATEGORY_DIFFERS']);
const has=(codes,code)=>codes.includes(code);

export function statementObservation(f,kind){
 if(f?.status!=='reported'||!f?.id||!f.sourceRefs?.length)return null;
 const {amount,cash,quantity,price,currency}=f.values;
 const money=currency===f.scope?.currency&&currencyCode(currency);
 const cashKind=['core-fund','executed-trade','signed-adjustment'].includes(kind);
 const cashSemantics=cashKind&&cents(cash)!==null;
 const field=cashSemantics?'cash':'amount', value=cashSemantics?cash:amount;
 const basis=kind==='custody'?'statement position movement':kind==='account-scope'?'statement row used as a locator':
   cashSemantics?(kind==='executed-trade'?'statement cash proceeds':'statement cash effect'):'reported statement amount';
 const n=money?cents(value):null;
 return {
  factId:f.id,eventType:f.type,period:f.period,sourceRefs:f.sourceRefs,observedDate:f.dateStatus==='observed'?f.observedDate:null,
  dateStatus:f.dateStatus??'unknown',sourceDate:f.sourceDate??null,sourceAccount:f.context?.account??null,sourceAccountStatus:f.context?.accountStatus??null,
  effect:n===null?null:{field,basis,amount:value,currency,direction:directionOf(n)},
  positionQuantity:signedQuantity(quantity),unitPrice:money&&cents(price)!==null?price:null,
  support:'reported-statement-only'
 };
}

export function contextualAccounting({fact,codes,question,requiredPredicates,reasons=[],requests=requiredPredicates,signedConflict=null,isHold,isControl,existingInterpretation}){
 const f=fact, reported=f?.status==='reported'&&f.sourceRefs?.length>0;
 const account=has(codes,'BATCH_ACCOUNT_IDENTITY')||has(codes,'BATCH_ACCOUNT_CONFLICT');
 const dateOnly=codes.length===1&&has(codes,'PERIOD_EVIDENCE_REQUIRED');
 const conflict=codes.some(code=>trueConflicts.has(code));
 const typedExposure=reported&&!conflict&&has(codes,'POSITIVE_EVIDENCE_REQUIRED');
 let kind,title,implication,contextRequests=[],coveredCodes=[];
 if(!isHold){
  kind=isControl?'source-control':'individual-review';
  title=isControl?'Statement control difference':'Additional close follow-up';
  implication=existingInterpretation|| (isControl?
    'The control needs a source-based explanation before the statement result can be relied on.':
    'Investigate this item if it affects the close. It is not an approval condition.');
 }else if(account){
  kind='account-scope';title='Confirm legal account scope';
  implication=has(codes,'BATCH_ACCOUNT_CONFLICT')?
   'The statements show conflicting account identifiers. Individual statement balances do not establish that the balances belong to one legal account.':
   'Matching or masked identifiers do not establish one legal account. A row points to the statement under review; its amount does not measure the scope issue.';
  contextRequests=['Obtain an authorized custodian record listing the legal account and expected reporting periods.'];
  coveredCodes=['BATCH_ACCOUNT_IDENTITY','BATCH_ACCOUNT_CONFLICT'];
 }else if(signedConflict&&reported&&!codes.some(code=>['CASH_EFFECT_CONFLICT','SOURCE_CONTEXT_CONFLICT','SOURCE_UNVERIFIED'].includes(code))){
  kind='signed-adjustment';title='Explain the cash-sign conflict';
  implication=signedConflict.interpretation+' Trace the original posting and any adjusting entry before changing the cash classification or proposing a ledger correction.';
  coveredCodes=['DIRECTION_CONFLICT'];
 }else if(dateOnly&&reported){
  kind='posted-date';title='Confirm posting period';
  implication='The statement associates the row with this reporting period, but the posted date is not established. The amount can reconcile while the ledger cutoff remains uncertain.';
  contextRequests=['Obtain the custodian posting record showing the actual date and intended statement period for each row.'];
  coveredCodes=['PERIOD_EVIDENCE_REQUIRED'];
 }else if(typedExposure&&f.type==='internal_trade'){
  kind='core-fund';title='Substantiate core-fund movement';
  implication='The statement shows a change in core cash or fund units. A cash-to-fund tie checks the statement totals; it does not establish the purchase or redemption, both sides of the movement, or the approved ledger mapping.';
  contextRequests=['Obtain the custodian purchase or redemption record with the signed cash amount and fund units. Trace the cash and fund entries before mapping the movement to the ledger.'];
 }else if(typedExposure&&f.type==='noncash_transfer'){
  kind='custody';title='Confirm securities delivery';
  implication='The statement reports a securities position movement. Its reported value is not cash proceeds or historical cost and does not establish ownership, consideration, or the treatment in the receiving account.';
  contextRequests=['Obtain the delivery confirmation with the instrument, signed share quantity, delivering and receiving accounts, and any consideration. Establish ownership and basis separately before proposing treatment.'];
 }else if(typedExposure&&f.type==='equity_sale'){
  kind='executed-trade';title='Verify trade and settlement';
  implication='The statement reports a sale. Its reported proceeds do not establish execution, settlement, the cost basis of the lot sold, or which period the related ledger posting belongs in.';
  contextRequests=['Obtain the execution and settlement confirmations; reconcile instrument, quantity, proceeds and actual settlement date. Verify the lot basis separately before relying on any gain or loss.'];
 }else if(typedExposure&&f.type==='exchange'){
  kind='account-transfer';title='Trace both transfer legs';
  implication='One signed statement leg does not identify its offsetting leg, establish common ownership or settle the reporting period. Do not classify the movement as internal funding without both account records.';
  contextRequests=['Obtain both account statements or confirmations with legal identifiers, matching reference and posted dates.'];
 }else{
  kind=conflict?'unknown-conflict':'unsubstantiated';title=conflict?'Resolve conflicting source evidence':'Substantiate the statement activity';
  implication=conflict?
   'The available fields do not support one accounting interpretation. Compare the conflicting fields with the original statement and obtain direct corroboration before classifying or posting.':
   'The statement row and available support do not establish the underlying activity. Keep its accounting treatment open until the original evidence resolves the question.';
  if(!requests.length)contextRequests=['Obtain the original statement row and custodian confirmation for the reported activity.'];
 }
 // Keep the controlling reason text even when more specific evidence-request
 // language subsumes it. No change to semantic rules or per-row hold IDs.
 if(['core-fund','custody','executed-trade','account-transfer'].includes(kind))coveredCodes=['POSITIVE_EVIDENCE_REQUIRED'];
 const stillRequired=new Set(reasons.filter(r=>!coveredCodes.includes(r.code)).map(r=>r.request).filter(Boolean));
 const superseded=new Set(reasons.filter(r=>coveredCodes.includes(r.code)&&!stillRequired.has(r.request)).map(r=>r.request));
 const remaining=requiredPredicates.filter(p=>!superseded.has(p));
 // Signed-conflict requests say which matching leg to look for; append,
 // rather than replace, requirements from any other controlling reason.
 const evidenceRequests=choose(contextRequests,kind==='signed-adjustment'?requests:[],remaining);
 const observation=statementObservation(f,kind);
 return {version:accountingVersion,kind,title,decisionQuestion:question,implication,
  reasonCodes:[...codes],authoritativePredicates:[...requiredPredicates],evidenceRequests,
  observations:observation?[observation]:[],treatment:'unresolved'};
}
