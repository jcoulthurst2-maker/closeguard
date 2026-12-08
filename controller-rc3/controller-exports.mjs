/* Build local, inert Controller exports. No dependency, network or persistence. */
const enc = new TextEncoder();
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';
const prolog = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const htmlEscape = (value) => String(value).replace(/[&<>"']/g, (c) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const xmlClean = (value) => String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\ufffd');
const xml = (value) => htmlEscape(xmlClean(value)).replace(/\r/g, '&#13;');

// CSV is a convenience export, not the richer evidence workbook. Force every
// formula-like text field to be literal even after spreadsheet whitespace trim.
function csvCell(value) {
  if (value == null) return '""';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('CSV requires a finite number.');
    return String(value);
  }
  if (typeof value === 'bigint') return String(value);
  let s = String(value).replace(/\0/g, '\ufffd');
  const leadingTrim = /^[\p{White_Space}\p{Default_Ignorable_Code_Point}\u0000-\u0020\u007f-\u009f]*/u;
  const first = s.replace(leadingTrim, '').slice(0, 1);
  if (/[=+\-@＝＋－＠]/u.test(first) || /^[\u0009\u000a\u000d]/u.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export function csv(rows) {
  if (!Array.isArray(rows)) throw new Error('CSV requires rows.');
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}

// Only trusted numeric schedule cells bypass ordinary text/formula handling.
export function statementScheduleCsv(rows, basis) {
  const headings=['period','opening','closing','variance','cash','fund','market','count',
    'deposit','withdrawal','exchange','dividend','interest','fee','internal_trade',
    'noncash_transfer','equity_sale','source_scope'];
  const scope=basis==='synthetic-pdf'?'Synthetic example only; no real statement verified':
    basis==='fidelity-pdf'?'Statement-only controls; no independent GL verification or approval':null;
  if(!scope||!Array.isArray(rows)||!rows.length)throw new Error('No qualified schedule to export.');
  const decimal=value=>{
    const s=String(value);
    if(!/^-?\d{1,30}(?:\.\d{1,12})?$/.test(s))throw new Error('Invalid schedule amount.');
    return '"'+s+'"'; // keep the exact decimal, including negative signs
  };
  const lines=rows.map(row=>{
    if(typeof row?.period!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(row.period)||
       !Number.isSafeInteger(row.count)||row.count<0)throw new Error('Invalid schedule period or count.');
    return [csvCell(row.period),...headings.slice(1,-1).map(key=>decimal(Object.hasOwn(row.tot??{},key)?row.tot[key]:row[key])),csvCell(scope)].join(',');
  });
  return [headings.map(csvCell).join(','),...lines].join('\r\n')+'\r\n';
}

export function documentHtml(title, sections) {
  if (!Array.isArray(sections)) throw new Error('Document requires sections.');
  const safeTitle = htmlEscape(title);
  const content = sections.map(({title, lines, table, appendix, pageBreak}) =>
    '<section' + (appendix?' class="appendix"':pageBreak?' class="new-page"':'') + '><h2>' + htmlEscape(title) + '</h2>' +
    lines.map(line => '<p>' + htmlEscape(line) + '</p>').join('') +
    (table ? '<div class="table-wrap"><table><thead><tr>'+table.headers.map(h=>'<th scope="col">'+htmlEscape(h)+'</th>').join('')+
      '</tr></thead><tbody>'+table.rows.map(row=>'<tr>'+row.map((value,i)=> i===0?'<th scope="row">'+htmlEscape(value)+'</th>':'<td>'+htmlEscape(value)+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div>' : '') + '</section>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
    '<meta name="referrer" content="no-referrer"><title>' + safeTitle + '</title>' +
    '<style>@page{size:auto;margin:0.62in}*{box-sizing:border-box}body{margin:0 auto;padding:1.4rem;max-width:56rem;font:15px/1.45 system-ui,sans-serif;color:#182b35}h1{border-bottom:3px solid #246474;padding-bottom:.55em;font-size:1.8em;line-height:1.15}h2{color:#184454;font-size:1.14em;margin:1.25em 0 .42em;break-after:avoid}p{margin:.42em 0;white-space:pre-wrap;overflow-wrap:anywhere;orphans:3;widows:3}section:not(.appendix){break-inside:avoid-page}main>section:first-of-type{background:#edf4f6;border-left:3px solid #246474;padding:.45em .85em .7em}main>section:first-of-type h2{margin-top:.4em}.table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;margin:.65em 0 .25em}th,td{text-align:right;border-bottom:1px solid #a7bac3;padding:.34em .5em;white-space:nowrap}th:first-child{text-align:left}thead th{color:#184454;background:#e0edf1}tbody th{font-weight:500}@media print{body{padding:0;font-size:9.5pt;color:#172c36}h1{font-size:16pt}section:not(.appendix)+.appendix,.new-page{break-before:page}thead{display:table-header-group}tr{break-inside:avoid}th,td{padding:.25em .4em}}</style>' +
    '</head><body><main><h1>' + safeTitle + '</h1>' + content + '</main></body></html>';
}

const crcTable = Uint32Array.from({length:256}, (_, n) => {
  for (let k = 0; k < 8; k++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
function header(length, fields) {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  for (const [offset, size, value] of fields) {
    if (size === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
  }
  return bytes;
}
function zip(entries) {
  // Stored entries are broadly compatible and deterministic. No ZIP64 needed
  // for bounded local workpapers. Use fixed valid DOS date 1980-01-01.
  let address = 0;
  let directorySize = 0;
  const parts = [];
  const directory = [];
  for (const [path, content] of entries) {
    const name = enc.encode(path), payload = enc.encode(content);
    const n = payload.length, crc = crc32(payload), flag = 0x0800;
    const lo = header(30, [[0,4,0x04034b50],[4,2,20],[6,2,flag],[12,2,33],
      [14,4,crc],[18,4,n],[22,4,n],[26,2,name.length]]);
    const cd = header(46, [[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,flag],[14,2,33],
      [16,4,crc],[20,4,n],[24,4,n],[28,2,name.length],[42,4,address]]);
    parts.push(lo, name, payload);
    directory.push(cd, name);
    address += lo.length + name.length + n;
    directorySize += cd.length + name.length;
    if (address + directorySize > 0x0fffffff) throw new Error('Workpaper exceeds export size limit.');
  }
  const end = header(22, [[0,4,0x06054b50],[8,2,entries.length],[10,2,entries.length],
    [12,4,directorySize],[16,4,address]]);
  const result = new Uint8Array(address + directorySize + end.length);
  let index = 0;
  for (const p of [...parts, ...directory, end]) {
    result.set(p, index);
    index += p.length;
  }
  return result;
}
function cellColumn(column) {
  let name = '';
  for (let n = column + 1; n; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}
function inline(value) {
  // Excel reserves _xNNNN_ escape sequences inside inline strings. Escape a
  // literal leading underscore so source text like "_x0041_" survives.
  return xml(String(value).replace(/_(?=x[0-9a-fA-F]{4}_)/g,'_x005F_'));
}
function sheetXml(rows, options = {}) {
  const heading = Number.isInteger(options.heading) && options.heading >= 1 && options.heading <= rows.length ? options.heading : 1;
  const headed = rows[heading - 1] ?? [];
  // Formula objects are built by the controller from whitelisted numeric
  // references. Strings from statements/notes remain inline literal cells.
  function formulaAt(r,c){
    const terms=options.formulas?.[r+':'+c];
    if(!terms||!Array.isArray(terms)||!terms.length||terms.length>12)return '';
    const cents=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12?
      BigInt(v.toFixed(2).replace('.','')):null;
    const cached=cents(rows[r]?.[c]);
    if(cached===null)return '';
    let sum=0n, absolute=0n, expression='';
    for(const [rr,cc,sign] of terms){
      if(!Number.isInteger(rr)||!Number.isInteger(cc)||rr<heading||rr>r||cc<0||cc>=16384||
        rr===r&&cc===c||(sign!==1&&sign!==-1))return '';
      const operand=cents(rows[rr]?.[cc]);
      if(operand===null)return '';
      absolute+=operand<0n?-operand:operand;
      sum+=BigInt(sign)*operand;
      expression+=(sign===-1?'-':expression?'+':'')+cellColumn(cc)+(rr+1);
    }
    if(sum!==cached||absolute>100000000000000n)return '';
    return '<f>'+xml('ROUND('+expression+',2)')+'</f>';
  }
  const unitFor = j => {
    const label=String(headed[j]).trim();
    if(options.precise?.includes(j)||/^(?:Quantity|Unit price)(?: +(?:\(USD\)|USD))?$/i.test(label)) return 3;
    if(options.money?.includes(j)||/\bUSD\b|^Variance$/i.test(label)&&!/\b(?:Unit|Basis|Count)\b/i.test(label)) return 2;
    return 0;
  };
  const finalColumn = cellColumn(Math.max(0, headed.length - 1));
  const data = [];
  const widths = [];
  const banners = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length > 16384) throw new Error('Invalid workpaper row.');
    const rowNo = i + 1;
    const header = rowNo === heading;
    const banner = options.banner && rowNo < heading && finalColumn!=='A' &&
      typeof row[0]==='string' && row.slice(1).every(v=>v==null);
    if(banner)banners.push('A'+rowNo+':'+finalColumn+rowNo);
    const linked=options.legend && row.length===1 && typeof row[0]==='string' &&
      options.links?.some(v=>v.ref==='A'+rowNo);
    if(linked)banners.push('A'+rowNo+':C'+rowNo);
    let lines = 1;
    const cells = [];
    for (let j = 0; j < row.length; j++) {
      const value = row[j];
      if (value == null) continue;
      const ref = cellColumn(j) + rowNo;
      const rendered = String(value);
      if (rendered.length > 32767) throw new Error('A spreadsheet cell exceeds 32,767 characters.');
      widths[j] = (options.widths ?? [])[j] ?? Math.max(widths[j] || 12, Math.min(68, rendered.length + 3));
      if (!header && !banner && !linked && typeof value === 'string') lines = Math.max(lines, rendered.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(l.length / Math.max(6,widths[j]-4))),0));
      const overviewMoney=options.legend&&rowNo>heading&&typeof value==='number'&&unitFor(j)===2;
      const styleNo = header ? 1 : banner&&rowNo===1 ? (options.legend?6:1) : banner ? 5 :
        linked?8:overviewMoney&&(j===9||j===10)?7 :
        typeof value === 'number' ? unitFor(j) : options.cover&&j===0 ? 5 : 4;
      const style = ' s="' + styleNo + '"';
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new Error('Workpaper requires a finite number.');
        cells.push('<c r="' + ref + '"' + style + '>' + formulaAt(i,j) + '<v>' + rendered + '</v></c>');
      } else if (typeof value === 'boolean') {
        cells.push('<c r="' + ref + '"' + style + ' t="b"><v>' + Number(value) + '</v></c>');
      } else if (typeof value === 'string' || typeof value === 'bigint') {
        cells.push('<c r="' + ref + '"' + style + ' t="inlineStr"><is><t xml:space="preserve">' + inline(rendered) + '</t></is></c>');
      } else throw new Error('Unsupported workpaper cell type.');
    }
    data.push('<row r="' + rowNo + '" ht="' + (header?(options.headerHeight??29):banner?(rowNo===1?(options.legend?39:27):(options.bannerHeights?.[rowNo]??(options.legend?35:24))):Math.min(240,Math.max(options.legend?23:17,lines*15+4))) + '" customHeight="1">' + cells.join('') + '</row>');
  }
  const freezeCols=options.freezeCols??0;
  const anchor=cellColumn(freezeCols)+(heading+1);
  const pane=freezeCols?'bottomRight':'bottomLeft';
  return prolog + '<worksheet xmlns="' + NS + '">' +
    (options.tabColor||options.fitPrintWidth?'<sheetPr>'+
      (options.tabColor?'<tabColor rgb="'+options.tabColor+'"/>':'')+
      (options.fitPrintWidth?'<pageSetUpPr fitToPage="1"/>':'')+'</sheetPr>':'')+
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0"'+(options.active?' tabSelected="1"':'')+(options.legend?' zoomScale="85"':'')+
    '><pane '+(freezeCols?'xSplit="'+freezeCols+'" ':'')+'ySplit="'+heading+'" topLeftCell="'+anchor+'" activePane="'+pane+'" state="frozen"/>'+
    '<selection pane="'+pane+'" activeCell="'+anchor+'" sqref="'+anchor+'"/></sheetView></sheetViews>' +
    (widths.length ? '<cols>' + widths.map((w,i) => '<col min="' + (i+1) + '" max="' + (i+1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>' : '') +
    '<sheetData>' + data.join('') + '</sheetData>' +
    (options.filter && rows.length > heading ? '<autoFilter ref="A'+heading+':'+finalColumn+(options.filterEnd??rows.length)+'"/>' : '') +
    (banners.length?'<mergeCells count="'+banners.length+'">'+banners.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells>':'')+
    (options.links?.length?'<hyperlinks>'+options.links.map(({ref,sheet})=>
      '<hyperlink ref="'+xml(ref)+'" location="'+xml("'"+sheet.replace(/'/g,"''")+"'!A1")+'" display="'+xml(sheet)+'"/>').join('')+'</hyperlinks>':'')+
    '<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>'+
    (options.fitPrintWidth?'<pageSetup paperSize="1" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'+
      '<headerFooter><oddFooter>&amp;LStatement review only&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter>':'')+
    '</worksheet>';
}
const styles = prolog + '<styleSheet xmlns="' + NS + '">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red](#,##0.00);0.00"/><numFmt numFmtId="165" formatCode="#,##0.00########;[Red](#,##0.00########);0.00"/></numFmts>' +
  '<fonts count="5"><font><sz val="11"/><color rgb="FF1A2236"/><name val="Calibri"/></font>'+
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'+
  '<font><b/><sz val="11"/><color rgb="FF392565"/><name val="Calibri"/></font>'+
  '<font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'+
  '<font><u/><sz val="11"/><color rgb="FF392565"/><name val="Calibri"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
  '<fill><patternFill patternType="solid"><fgColor rgb="FF1A2236"/><bgColor indexed="64"/></patternFill></fill>'+
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF0ECFA"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>'+
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
  [164,165].map(n=>'<xf numFmtId="'+n+'" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>').join('')+
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'+
  '<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'+
  '<xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1" wrapText="1"/></xf>'+
  '<xf numFmtId="164" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top"/></xf>'+
  '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

export function workbook(sheets) {
  if (!Array.isArray(sheets) || !sheets.length || sheets.length > 100) throw new Error('Workpaper requires 1–100 sheets.');
  const names = new Set();
  let cells = 0;
  for (const sh of sheets) {
    const {name, rows} = sh || {};
    if (typeof name !== 'string' || !name.trim() || name.length > 31 || xmlClean(name) !== name ||
        /[\[\]:*?\/\\\u0000-\u001f]/.test(name) || /^'|'$/.test(name) || name.toLowerCase() === 'history' ||
        names.has(name.toLowerCase())) throw new Error('A worksheet has an invalid or duplicate name.');
    names.add(name.toLowerCase());
    if (!Array.isArray(rows) || rows.length > 1048576) throw new Error('Worksheet has too many or missing rows.');
    for (const row of rows) {
      if (!Array.isArray(row)) throw new Error('Invalid workpaper row.');
      cells += row.length;
      if (cells > 2000000) throw new Error('Workpaper exceeds cell limit.');
    }
  }
  const overrides = sheets.map((_s,i) => '<Override PartName="/xl/worksheets/sheet' + (i+1) +
    '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('');
  const types = prolog + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + overrides + '</Types>';
  const overview=sheets.findIndex(s=>s.name==='Controller overview');
  const active=Math.max(0,overview);
  const controllerTabs=new Set(['Controller overview','Controller decisions','Evidence requests','Resolution tracker','Exceptions','Required evidence holds']);
  const accountingTabs=new Set(['Rollforward','Activity','Running cash','Daily checks','Statement controls','Control comparison','YTD checks','Signed gross detail','Cash and continuity']);
  const presentation=(name,i)=>({
    active:i===active,legend:i===overview,fitPrintWidth:i===overview||name==='Review cover',
    ...(i===overview?{headerHeight:52,freezeCols:1,widths:[13,20,19,20,20,16,16,17,20,20,17,12,12,30]}:
      name==='Resolution tracker'?{freezeCols:2,widths:[13,23,20,23,42,32,39,42,38,27,24,37,17,12,24,16]}:{}),
    banner:name==='Controller overview'||name==='Resolution tracker'||name==='Rollforward',
    tabColor:overview<0?null:controllerTabs.has(name)?'FF5F42A4':accountingTabs.has(name)?'FF26344F':'FF647184'
  });
  const wb = prolog + '<workbook xmlns="' + NS + '" xmlns:r="' + REL + '"><bookViews><workbookView activeTab="'+active+'" firstSheet="0"/></bookViews><sheets>' +
    sheets.map(({name},i) => '<sheet name="' + inline(name) + '" sheetId="' + (i+1) + '" r:id="rId' + (i+1) + '"/>').join('') +
    '</sheets>'+(overview>=0?'<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="'+overview+
      '">' + xml("'Controller overview'!$1:$4") + '</definedName></definedNames>':'')+
    '<calcPr calcMode="auto" fullCalcOnLoad="1"/></workbook>';
  const workbookRels = prolog + '<Relationships xmlns="' + PKG + '">' + sheets.map((_s,i) =>
    '<Relationship Id="rId' + (i+1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i+1) + '.xml"/>').join('') +
    '<Relationship Id="rId' + (sheets.length+1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>';
  const rootRels = prolog + '<Relationships xmlns="' + PKG + '"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  return zip([['[Content_Types].xml',types],['_rels/.rels',rootRels],['xl/workbook.xml',wb],
    ['xl/_rels/workbook.xml.rels',workbookRels],['xl/styles.xml',styles],
    ...sheets.map(({name,rows,options},i) => ['xl/worksheets/sheet' + (i+1) + '.xml',sheetXml(rows,{...options,links:options?.links?.filter(v=>names.has(v.sheet.toLowerCase())&&/^A[1-9]\d*$/.test(v.ref)),...presentation(name,i)})])]);
}

// Review backup replays only original/history. Computed evidence still belongs
// in the download, but cannot consume the space needed to reopen the source.
export function reviewBackupJson(packet, maxReplayBytes=5_000_000) {
  const size = text => enc.encode(text).length;
  let text=JSON.stringify(packet,null,2);
  if(size(text)<=maxReplayBytes)return {text,replayable:true};
  text=JSON.stringify(packet);
  if(size(text)<=maxReplayBytes)return {text,replayable:true};
  const coverage=packet.computed?.pdfSourceCoverage;
  if(!coverage)return {text,replayable:false};
  const compact = pdfSourceCoverage => JSON.stringify({...packet,computed:{...packet.computed,pdfSourceCoverage}});
  const summary={version:coverage.version,pass:coverage.pass,omittedForReplayLimit:true,
    scope:'Archived PDF evidence only. Re-import never qualifies source evidence.'};
  const checksOnly={...summary,retained:'Supplemental check results only; all typed financial fields remain in the workpaper when eligible.',
    documents:coverage.documents.map(d=>({period:d.period,documentSha256:d.documentSha256,inputIndex:d.inputIndex,counts:d.counts,
      pages:d.pages.filter(p=>p.rows.some(r=>r.checks?.length)).map(p=>({page:p.page,
        rows:p.rows.filter(r=>r.checks?.length).map(r=>({row:r.row,rowSha256:r.rowSha256,sourceText:r.sourceText,checks:r.checks}))}))}))};
  let slim=compact(checksOnly);
  if(size(slim)<=maxReplayBytes)return {text:slim,replayable:true};
  slim=compact({...summary,retained:'Summary only; exact supplemental evidence remains in the review memo and in the workpaper when eligible.'});
  if(size(slim)<=maxReplayBytes)return {text:slim,replayable:true};
  const withoutSidecar=compact(null);
  if(size(withoutSidecar)<=maxReplayBytes)return {text:withoutSidecar,replayable:true,sidecarOmitted:true};
  // Preserve the complete archive when even the conventional backup would
  // exceed the parser's replay budget; never truncate source or history.
  return {text,replayable:false};
}
