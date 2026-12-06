/** Typed spans over the normalized extracted row. Offsets are UTF-16 [start,end).
 * This helper does not interpret a statement. A profile owns the exact grammar
 * and assigns only roles it actually consumed. Whitespace/separators are syntax.
 */
export function cellSpan(text,start,end,role,unit,disposition,scope){
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>text.length)throw Error('Invalid source cell span.');
 return {role,span:{start,end},raw:text.slice(start,end),disposition,...(unit?{unit}:{}),...(scope?{scope}:{})};
}
export function pipeFields(text){
 const fields=[];
 let cursor=0;
 for(const raw of text.split('|')){
  const value=raw.trim();
  const start=cursor+raw.length-raw.trimStart().length;
  fields.push({value,start,end:start+value.length});
  cursor+=raw.length+1;
 }
 return fields;
}
export function typedPipeCells(text,fields,types){
 if(fields.length!==types.length)throw Error('Unconsumed synthetic source field.');
 return fields.map(({start,end},i)=>cellSpan(text,start,end,...types[i]));
}
