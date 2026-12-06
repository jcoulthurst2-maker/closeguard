import {cellSpan} from './financial-cells.mjs';

const explicit=/^(Account[ \t]*(?:Number\b|No\.(?=[: \t]|$)|#)(?:[ \t]*:)?)([ \t]*)(.*)$/id;
// Number/# captions are the only account source roles. All recognized formats
// compare by all visible digits, including leading zeros, not visual grouping.
const mask=/^((?:[*xX•●][ ]*){2,})[ -]*(\d{2,8})$/;
const fullyRedacted=/^(?:[*xX•●][ -]*){2,}$/;
const plain=/^\d{6,18}$/;
const grouped=/^\d{2,6}(?:[ .-]\d{2,12}){1,2}$/;
// Native extraction inserts at least three spaces at a positional break.
// These short, genuinely incomplete cover/header variants occur when the
// source account number is redacted. They do not assert a complete identifier
// or suffix. Never concatenate across an extraction column break.
const splitFragment=/^\d {3,}\d{3,4}$/;
const shortGapFragment=/^\d{3,4}$/;
const encoder=new TextEncoder();

export const isDeclaredAccountHeading=text=>explicit.test(text);
/** Interpret a bounded caption, without seeking account numbers in activity
 * descriptions. Unsupported positive content is distinct from a redaction. */
export function headingClaim(text){
 const m=explicit.exec(text);
 if(!m)return null;
 const value=m[3].trim(), start=m.indices[3][0], end=start+value.length;
 let kind='unsupported',digits=null;
 const suffix=mask.exec(value),compact=value.replace(/[ .-]/g,'');
 if(!value||fullyRedacted.test(value))kind='redacted';
 else if(suffix){kind='suffix';digits=suffix[2];}
 else if(plain.test(value)||grouped.test(value)&&plain.test(compact)){kind='full';digits=compact;}
 else if(splitFragment.test(value)||m[2].length>=3&&shortGapFragment.test(value))kind='partial';
 return {kind,digits,start,end,labelStart:m.indices[1][0],labelEnd:m.indices[1][1]};
}
function compatible(left,right){
 if(left.kind==='full'&&right.kind==='full')return left.digits===right.digits;
 if(left.kind==='full')return left.digits.endsWith(right.digits);
 if(right.kind==='full')return right.digits.endsWith(left.digits);
 return left.digits.endsWith(right.digits)||right.digits.endsWith(left.digits);
}
const where=x=>'page '+x.page+', extracted row '+x.row;
export async function qualifyAccountHeadings(ev,manifest,batch=[],documentIndex=1){
 const claims=[];
 for(const page of manifest.pages)for(const row of page.rows){
   if(!row.cells?.some(c=>c.role==='account-heading'))continue;
   const raw=ev.pages[page.page-1]?.lines[row.row-1];
   if(!raw||raw.hash!==row.rowSha256||raw.text!==row.sourceText)throw Error('Account heading evidence does not match the extracted statement.');
   const c=headingClaim(raw.text);
   if(!c)continue;
   if(c.kind==='unsupported')throw Error('Unsupported printed account identifier at '+where({page:page.page,row:row.row})+'. Use a supported statement or verify account identity manually.');
   claims.push({...c,documentIndex,page:page.page,row:row.row,rowSha256:raw.hash,rowRecord:row});
 }
 const keyed=claims.filter(c=>c.digits!==null);
 for(const [n,c] of keyed.entries()){
   const contradiction=keyed.slice(0,n).find(other=>!compatible(c,other));
   if(contradiction)throw Error('Statement account headings conflict at '+where(contradiction)+' and '+where(c)+'. Confirm the pages belong to one account.');
 }
 for(const c of claims){
   const text=c.rowRecord.sourceText;
   const role=c.kind==='full'?'account-identifier':c.kind==='suffix'?'masked-account-suffix':c.kind==='partial'?'redacted-account-fragment':'redacted-account-value';
   const disposition=c.digits===null?'reported-only':keyed.length===1?'reported-only':'consistent-printed-identifier';
   c.rowRecord.cells=[
     cellSpan(text,c.labelStart,c.labelEnd,'account-heading-label',null,'recognized','statement-account-heading'),
     ...(c.start<c.end?[cellSpan(text,c.start,c.end,role,null,disposition,'statement-account-heading')]:[])
   ];
 }
 for(const current of keyed){
   const earlier=batch.find(c=>!compatible(c,current));
   if(earlier)throw Error('Statement account conflicts with document '+earlier.documentIndex+', '+where(earlier)+'; current '+where(current)+'. Confirm the files belong to one account.');
 }
 for(const {kind,digits,documentIndex,page,row} of keyed)batch.push({kind,digits,documentIndex,page,row});
 const primary=keyed.find(c=>c.kind==='full')??keyed.sort((a,b)=>b.digits.length-a.digits.length)[0];
 if(!primary)return {accountIdentity:'fidelity-document:'+ev.sourceHash,accountIdentityStatus:'document-only'};
 // Do not assign custody, ownership, or authenticity from this in-document check.
 // Use the common last four when known to keep RC6's existing batch display
 // compatible with a full heading versus its masked rendering.
 const common=primary.digits.slice(-4);
 const bytes=await crypto.subtle.digest('SHA-256',encoder.encode('fidelity-heading-v2:'+common));
 return {accountIdentity:'fidelity-masked:'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join(''),accountIdentityStatus:'masked-source-token'};
}
