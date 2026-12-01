/* XLSX import without executing workbook macros or formulas. Only first-sheet cell values are read. */
async function workbookRows(file){
 if(file.size>8*1024*1024)throw new Error(L('文件最多8MB','Maximum file size: 8MB'));
 if(/\.csv$/i.test(file.name))return importCSV(await file.text());
 if(!/\.xlsx$/i.test(file.name))throw new Error(L('请使用 .xlsx 或 UTF-8 CSV，旧 .xls 请先另存为 .xlsx','Use .xlsx or UTF-8 CSV; convert old .xls first'));
 const bytes=new Uint8Array(await file.arrayBuffer()),dv=new DataView(bytes.buffer),files={};let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}
 if(eocd<0)throw new Error('Invalid XLSX ZIP');let pos=dv.getUint32(eocd+16,true),total=0;
 for(let n=0;n<dv.getUint16(eocd+10,true);n++){
  if(dv.getUint32(pos,true)!==0x02014b50)throw new Error('Invalid ZIP directory');const method=dv.getUint16(pos+10,true),size=dv.getUint32(pos+20,true),unpacked=dv.getUint32(pos+24,true),nl=dv.getUint16(pos+28,true),el=dv.getUint16(pos+30,true),cl=dv.getUint16(pos+32,true),offset=dv.getUint32(pos+42,true),name=new TextDecoder().decode(bytes.slice(pos+46,pos+46+nl));pos+=46+nl+el+cl;
  if(!/^xl\/(sharedStrings\.xml|worksheets\/sheet1\.xml)$/.test(name))continue;
  total+=unpacked;if(total>20*1024*1024)throw new Error('Workbook expanded size limit');
  const start=offset+30+dv.getUint16(offset+26,true)+dv.getUint16(offset+28,true),raw=bytes.slice(start,start+size);let data;
  if(method===0)data=raw;else if(method===8){const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));const reader=stream.getReader(),chunks=[];let length=0;for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>20*1024*1024){reader.cancel();throw new Error('Workbook decompression limit')}chunks.push(value)}data=new Uint8Array(length);let p=0;chunks.forEach(x=>{data.set(x,p);p+=x.length})}else throw new Error('Unsupported XLSX compression');files[name]=new TextDecoder().decode(data);
 }
 const xml=text=>new DOMParser().parseFromString(text||'<none/>','application/xml'),strings=[...xml(files['xl/sharedStrings.xml']).getElementsByTagName('si')].map(x=>[...x.getElementsByTagName('t')].map(t=>t.textContent).join(''));
 const sheet=xml(files['xl/worksheets/sheet1.xml']);if(sheet.getElementsByTagName('parsererror').length||!files['xl/worksheets/sheet1.xml'])throw new Error('Invalid worksheet');
 return [...sheet.getElementsByTagName('row')].map(r=>{const row=[];for(const c of r.getElementsByTagName('c')){if(c.getElementsByTagName('f').length)throw new Error(L('请将公式转换为值再导入','Convert formulas to values before import'));const ref=(c.getAttribute('r')||'A1').replace(/\d/g,''),index=[...ref].reduce((s,ch)=>s*26+ch.charCodeAt(0)-64,0)-1,v=c.getElementsByTagName('v')[0]?.textContent||'';row[index]=c.getAttribute('t')==='s'?strings[+v]||'':c.getAttribute('t')==='inlineStr'?[...c.getElementsByTagName('t')].map(x=>x.textContent).join(''):v}return row});
}
function importCSV(text){const rows=[];let row=[],v='',quote=false;text=text.replace(/^\uFEFF/,'');for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){v+='"';i++}else quote=!quote}else if(c===','&&!quote){row.push(v);v=''}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);rows.push(row);row=[];v=''}else v+=c}if(v||row.length){row.push(v);rows.push(row)}return rows}
