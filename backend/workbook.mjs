import {crc32,deflateRawSync} from 'node:zlib';

// A single worksheet using inline strings. Reviewer text never becomes a formula.
const escape=value=>String(value).replace(/_x([0-9A-F]{4})_/gi,'_x005F_x$1_')
  .replace(/[\uFFFE\uFFFF]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheet='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function relationship(target,kind){
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${kind}" Target="${target}"/></Relationships>`;
}
export function workbook(rows){
  const body=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
    const ref=String.fromCharCode(65+j)+(i+1);
    return typeof v==='number'?`<c r="${ref}"><v>${v}</v></c>`:
      `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escape(v)}</t></is></c>`;
  }).join('')+'</row>').join('');
  return zip({
    '[Content_Types].xml':`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels':relationship('xl/workbook.xml','officeDocument'),
    'xl/workbook.xml':`<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Feedback" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':relationship('worksheets/sheet1.xml','worksheet'),
    'xl/worksheets/sheet1.xml':`<worksheet xmlns="${sheet}"><cols><col min="1" max="17" width="23" customWidth="1"/></cols><sheetData>${body}</sheetData><autoFilter ref="A1:Q${rows.length}"/></worksheet>`
  });
}
// Minimal ZIP writer for the five fixed OOXML parts.
function zip(files){
  const blocks=[],directory=[];
  let offset=0;
  for(const [path,xml] of Object.entries(files)){
    const name=Buffer.from(path),raw=Buffer.from(xml),packed=deflateRawSync(raw);
    const local=Buffer.alloc(30),entry=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(8,8);
    local.writeUInt16LE(33,12);
    local.writeUInt32LE(crc32(raw),14);
    local.writeUInt32LE(packed.length,18);
    local.writeUInt32LE(raw.length,22);
    local.writeUInt16LE(name.length,26);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(20,4);
    local.copy(entry,6,4);
    entry.writeUInt32LE(offset,42);
    directory.push(entry,name);
    blocks.push(local,name,packed);
    offset+=local.length+name.length+packed.length;
  }
  const central=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length/2,8);
  end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(central.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...blocks,central,end]);
}
