// Export to Word (.docx): the screenplay as a Word document, for the people who read and mark up scripts in Word.
//
// Every element gets a paragraph style named for it (Scene Heading, Action, Character, Parenthetical, Dialogue, Transition,
// Centered, Lyrics), set on the standard screenplay page: US Letter, Courier New 12, 1.5 in on the left and 1 in elsewhere,
// the same indents as the PDF (pdf.js IND/WID), and page numbers in the header from the second page on. Named styles are what
// make the file useful past a first read: Word users can restyle it, other apps map the styles back to elements, and InText's
// own Word import (convert.js docxToFountain) reads it back exactly.
//
// Word lays out its own pages, so they won't match the PDF line for line, and there are no (MORE) / (CONT'D) at page breaks
// (Word can't add text where it happens to break). Character names and parentheticals are kept on the page of the dialogue
// under them instead ("keep with next"). Notes, synopses, sections and the boneyard aren't printed, as in the PDF.
//
// A .docx is a zip of XML parts; zipSync (fflate, already here for Binders) packs it.
import {zipSync,strToU8} from 'fflate';
import {rcleanC,upR,wrapR,CB,IND,WID,COLS,LINES,CONTD,contCue} from './pdf.js';
import {episodeLines} from './episode.js';
// (every piece of text and every name goes through escXml: escaped, and without the characters XML can't hold)
import {escXml as esc} from './html.js';

const TW=144;                                                          // a Courier 12 column, in twentieths of a point
const LINE=240;                                                        // a 12 pt line
const PAGE={w:12240,h:15840,top:1440,bottom:1440,left:2160,right:1440,header:720};
const TEXTW=COLS*TW;                                                   // 6 in of text
const EMU=914400;                                                      // a picture's size is in EMUs: 914400 to the inch
const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
// (the document also names the namespaces a picture uses)
const WD=W+' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

// The styles. "before" is the space above, in lines (2 before a scene heading, 1 before most elements, as in the PDF);
// left and right are indents in columns, measured as pdf.js does (Dialogue from column 10 to 45, and so on).
const STYLES=[
  ['SceneHeading','Scene Heading',{before:2,caps:true,next:true}],
  ['Action','Action',{before:1}],
  ['Character','Character',{before:1,left:IND.char,right:COLS-IND.char-WID.char,caps:true,next:true}],
  ['Parenthetical','Parenthetical',{left:IND.par,right:COLS-IND.par-WID.par,next:true}],
  ['Dialogue','Dialogue',{left:IND.dia,right:COLS-IND.dia-WID.dia}],
  ['Lyrics','Lyrics',{left:IND.dia,right:COLS-IND.dia-WID.dia,italic:true}],
  ['Transition','Transition',{before:1,jc:'right',caps:true}],
  ['Centered','Centered',{before:1,jc:'center'}],
  ['Picture','Picture',{before:1,jc:'center'}],
  ['TitlePage','Title Page',{jc:'center'}]
];
function stylesXml(){
  const st=STYLES.map(([id,name,o])=>'<w:style w:type="paragraph" w:customStyle="1" w:styleId="'+id+'"><w:name w:val="'+name+'"/><w:basedOn w:val="Normal"/><w:qFormat/>'+
    '<w:pPr>'+(o.next?'<w:keepNext/>':'')+'<w:spacing w:before="'+((o.before||0)*LINE)+'" w:after="0" w:line="'+LINE+'" w:lineRule="exact"/>'+
    (o.left||o.right?'<w:ind w:left="'+((o.left||0)*TW)+'" w:right="'+((o.right||0)*TW)+'"/>':'')+(o.jc?'<w:jc w:val="'+o.jc+'"/>':'')+'</w:pPr>'+
    (o.caps||o.italic?'<w:rPr>'+(o.caps?'<w:caps/>':'')+(o.italic?'<w:i/>':'')+'</w:rPr>':'')+'</w:style>').join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles '+W+'>'+
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:eastAsia="Courier New" w:cs="Courier New"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>'+
    '<w:pPrDefault><w:pPr><w:widowControl/><w:spacing w:after="0" w:line="'+LINE+'" w:lineRule="exact"/></w:pPr></w:pPrDefault></w:docDefaults>'+
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'+
    '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/></w:style>'+st+'</w:styles>';
}

// Text with its emphasis (and, with Print Text Colors, its color) as Word runs. A rich line is {t, s}: style bits per
// character from pdf.js rcleanC (1 bold, 2 italic, 4 underline, color number from bit 3 up).
const hex=c=>c.map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0')).join('').toUpperCase();
function runsXml(r,opts){
  const out=[];let k=0;
  while(k<r.t.length){
    const st=r.s[k]||0;let e=k;while(e<r.t.length&&(r.s[e]||0)===st)e++;
    const rgb=opts.colorRGB&&(st>>CB)?opts.colorRGB[st>>CB]:null;
    const pr=(st&1?'<w:b/>':'')+(st&2?'<w:i/>':'')+(st&4?'<w:u w:val="single"/>':'')+(rgb?'<w:color w:val="'+hex(rgb)+'"/>':'');
    out.push('<w:r>'+(pr?'<w:rPr>'+pr+'</w:rPr>':'')+'<w:t xml:space="preserve">'+esc(r.t.slice(k,e))+'</w:t></w:r>');
    k=e;
  }
  return out.join('');
}
const BR='<w:r><w:br/></w:r>';
const para=(style,inner,pPr='')=>'<w:p><w:pPr><w:pStyle w:val="'+style+'"/>'+pPr+'</w:pPr>'+inner+'</w:p>';
// Word reads a paragraph's properties only in the order the format lays down (style, keep with next, page break before, frame,
// tabs, spacing, indents, alignment, section last), so a page break is put in its place, straight after the style
const breakBefore=p=>p.replace(/(<w:pPr><w:pStyle w:val="[^"]*"\/>(<w:keepNext\/>)?)/,'$1<w:pageBreakBefore/>');

// The title page: centered a third of the way down (as the PDF's, line 16), the contact in the bottom left corner and the
// draft date and notes in the bottom right. Every line is one line of the page (wrapped here, as in the PDF), so the corners are
// placed by counting lines: the space above their first line brings them to the foot of the page. They were once in frames pinned
// there, which Word for the web and other apps ignore, and the date came straight after the author.
function titleXml(m,opts,last){
  const rows=(v,w,up)=>String(v||'').split('\n').map(l=>l.trim()).filter(Boolean).flatMap(l=>wrapR(up?upR(rcleanC(l)):rcleanC(l),w));
  const gapXml=n=>n?'<w:spacing w:before="'+n*LINE+'"/>':'',blank={t:'',s:[]};
  const out=[];let ln=0;                                                // lines used so far
  const mid=(v,before,up)=>rows(v,COLS,up).forEach((l,k)=>{const g=k?0:before;out.push(para('TitlePage',runsXml(l,opts),gapXml(g)));ln+=g+1});
  mid(m.title,16,true);
  if(m.subtitle)mid(m.subtitle,1);
  episodeLines(m).forEach((l,k)=>mid(l,k?0:1));
  if(m.credit)mid(m.credit,2);
  const au=m.author||m.authors;if(au)mid(au,1);
  if(m.source)mid(m.source,2);
  const left=rows(m.contact,30).concat(m.copyright?[blank,...rows(m.copyright,30)]:[]);
  const right=rows(m.notes,30).concat(m['draft date']?[...(m.notes?[blank]:[]),...rows(m['draft date'],30)]:[]);
  // (they end a line above the margin: an app that measures a line a hair taller would otherwise push the last to a new page)
  const n=Math.max(left.length,right.length),first=Math.max(1,LINES-1-n-ln);
  for(let k=0;k<n;k++){
    const l=left[k-n+left.length]||blank,r=right[k-n+right.length]||blank,g=gapXml(k?0:first);
    // one side only: an ordinary line, set left or right. Both: the right one at a tab stop on the right margin.
    out.push(l.t&&r.t?para('Normal',runsXml(l,opts)+'<w:r><w:tab/></w:r>'+runsXml(r,opts),'<w:tabs><w:tab w:val="right" w:pos="'+TEXTW+'"/></w:tabs>'+g)
      :para('Normal',runsXml(l.t?l:r,opts),g+(r.t?'<w:jc w:val="right"/>':'')));
  }
  // the page ends with the section, marked in its last line: no header on the title page, and the screenplay's pages are numbered
  // from 1 after it
  if(last&&out.length)out[out.length-1]=out[out.length-1].replace('</w:pPr>',sectPr(false)+'</w:pPr>');
  return out;
}
function sectPr(numbered){
  return '<w:sectPr>'+(numbered?'<w:headerReference w:type="default" r:id="rIdHeader"/>':'')+
    '<w:pgSz w:w="'+PAGE.w+'" w:h="'+PAGE.h+'"/><w:pgMar w:top="'+PAGE.top+'" w:right="'+PAGE.right+'" w:bottom="'+PAGE.bottom+'" w:left="'+PAGE.left+'" w:header="'+PAGE.header+'" w:footer="'+PAGE.header+'" w:gutter="0"/>'+
    (numbered?'<w:pgNumType w:start="1"/><w:titlePg/>':'')+'</w:sectPr>';
}
// Page numbers, flush right in the header: "2." (the first page of the screenplay has none, by titlePg)
const HEADER='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr '+W+'><w:p><w:pPr><w:pStyle w:val="Header"/><w:jc w:val="right"/></w:pPr>'+
  '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>2</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t>.</w:t></w:r></w:p></w:hdr>';

// A picture, as Word places one: in line, centered, its width as InText's picture width (at most the 6 in of text)
function pictureXml(n,inf,id){
  let w=Math.min(inf.widthIn||4,6),h=w*inf.h/inf.w;const max=8.5;if(h>max){w=w*max/h;h=max}
  const cx=Math.round(w*EMU),cy=Math.round(h*EMU);
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="'+esc(n)+'"/>'+
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'+
    '<pic:nvPicPr><pic:cNvPr id="'+id+'" name="'+esc(n)+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg'+id+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
    '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}

// items: the parsed screenplay with .meta (as for buildPdf); opts: contd, sceneNums, colors/colorRGB, images (as for the PDF)
export function buildDocx(items,opts={}){
  const meta=items.meta||{},body=[],media={},rels=[];
  const hasTitle=!!(meta.title||meta.author);
  if(hasTitle)body.push(...titleXml(meta,opts,true));
  let speaker=null,acted=false,sceneNo=0,brk=false,pic=0;
  const colors=opts.colors||{};
  const rich=(i,t)=>rcleanC(t,colors[i]);
  // a forced page break (===) starts the next paragraph on a new page
  const pp=extra=>{const s=(brk?'<w:pageBreakBefore/>':'')+(extra||'');brk=false;return s};
  const sceneNum=(num,r)=>{
    // the number hangs in both margins, as in the PDF: the paragraph starts half an inch out, a tab takes the heading back to
    // the margin, and a right tab past the text's end carries the number on the right
    const out=TW*5;
    return {pPr:'<w:tabs><w:tab w:val="left" w:pos="0"/><w:tab w:val="right" w:pos="'+(TEXTW+out)+'"/></w:tabs><w:ind w:left="0" w:right="-'+out+'" w:hanging="'+out+'"/>',
      inner:'<w:r><w:t>'+esc(num)+'</w:t></w:r><w:r><w:tab/></w:r>'+runsXml(r,opts)+'<w:r><w:tab/></w:r><w:r><w:t>'+esc(num)+'</w:t></w:r>'};
  };
  for(let i=0;i<items.length;i++){
    const it=items[i],ty=it.type,prev=items[i-1];
    if(ty==='blank'||/^(meta|note|syn|sec|bone)$/.test(ty))continue;
    if(ty==='pb'){brk=true;continue}
    if(ty==='tp'){if(it.tpMeta){const t=titleXml(it.tpMeta,opts,false);brk=false;if(t.length){t[0]=breakBefore(t[0]);body.push(...t)}brk=true}continue}
    // dual dialogue: the two speeches side by side, in a table of two columns with no borders
    if(it.g!=null){
      const cols=[[],[]];let j=i;
      while(j<items.length&&(items[j].g===it.g||(items[j].type==='blank'&&items[j+1]&&items[j+1].g===it.g))){if(items[j].g===it.g)cols[items[j].col].push([j,items[j]]);j++}
      i=j-1;
      const half=TEXTW/2;
      const cell=c=>'<w:tc><w:tcPr><w:tcW w:w="'+half+'" w:type="dxa"/></w:tcPr>'+(c.map(([k,m])=>{
        const r=rich(k,m.text);if(!r.t)return '';
        if(m.type==='char')return para('Character',runsXml(upR(r),opts),'<w:spacing w:before="0"/><w:ind w:left="'+(8*TW)+'" w:right="0"/>');
        if(m.type==='par')return para('Parenthetical',runsXml(/^\(/.test(r.t)?r:{t:'('+r.t+')',s:[0,...r.s,0]},opts),'<w:ind w:left="'+(4*TW)+'" w:right="0"/>');
        return para(m.type==='lyric'?'Lyrics':'Dialogue',runsXml(r,opts),'<w:ind w:left="0" w:right="0"/>');
      }).join('')||'<w:p/>')+'</w:tc>';
      body.push('<w:p><w:pPr><w:pStyle w:val="Normal"/><w:keepNext/>'+pp()+'</w:pPr></w:p>');      // the line above the two speeches
      body.push('<w:tbl><w:tblPr><w:tblW w:w="'+TEXTW+'" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="'+(TW*2)+'" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr>'+
        '<w:tblGrid><w:gridCol w:w="'+half+'"/><w:gridCol w:w="'+half+'"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'+cell(cols[0])+cell(cols[1])+'</w:tr></w:tbl>');
      speaker=null;acted=false;continue;
    }
    if(ty==='image'){
      const inf=(opts.images||{})[it.text];
      if(!inf||!inf.bytes){body.push(para('Picture','<w:r><w:t xml:space="preserve">'+esc('[image '+it.text+' not found]')+'</w:t></w:r>',pp()));}
      else{const id=++pic;media['word/media/image'+id+'.jpeg']=inf.bytes;rels.push('<Relationship Id="rIdImg'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image'+id+'.jpeg"/>');
        body.push(para('Picture',pictureXml(it.text,inf,id),pp()))}
      speaker=null;acted=true;continue;
    }
    const r=rich(i,it.text);if(!r.t)continue;
    if(ty==='scene'){
      let num=String(++sceneNo);const m=r.t.match(/\s+#([^#\s]+)#\s*$/);
      const h=upR(m?{t:r.t.slice(0,r.t.length-m[0].length),s:r.s.slice(0,r.t.length-m[0].length)}:r);
      if(m)num=m[1];
      if(opts.sceneNums){const n=sceneNum(num,h);body.push(para('SceneHeading',n.inner,pp(n.pPr)))}
      else body.push(para('SceneHeading',runsXml(h,opts),pp()));
      speaker=null;
    }
    else if(ty==='char'){
      let cue=upR(r);const base=cue.t.replace(CONTD,'').trim();
      // (CONT'D) for the same character after action in the same scene, with the option on (as in the PDF)
      if(opts.contd&&acted&&speaker===base){const c=contCue(cue.t);if(c!==cue.t)cue={t:c,s:[...cue.s,...new Array(c.length-cue.t.length).fill(0)]}}
      speaker=base;acted=false;
      body.push(para('Character',runsXml(cue,opts),pp()));
    }
    else if(ty==='par')body.push(para('Parenthetical',runsXml(/^\(/.test(r.t)?r:{t:'('+r.t+')',s:[0,...r.s,0]},opts),pp()));
    // a speech's lines and an action paragraph's lines: one paragraph, a line break between them (as the PDF prints them)
    else if((ty==='dia'||ty==='lyric'||ty==='action')&&prev&&prev.type===ty&&prev.g==null&&!brk&&body.length&&body[body.length-1].startsWith('<w:p>'))
      body[body.length-1]=body[body.length-1].replace(/<\/w:p>$/,BR+runsXml(r,opts)+'</w:p>');
    else if(ty==='dia')body.push(para('Dialogue',runsXml(r,opts),pp()));
    else if(ty==='lyric')body.push(para('Lyrics',runsXml(r,opts),pp()));
    else if(ty==='tr'){body.push(para('Transition',runsXml(upR(r),opts),pp()));speaker=null}
    else if(ty==='center'){body.push(para('Centered',runsXml(r,opts),pp()));acted=true}
    else{body.push(para('Action',runsXml(r,opts),pp()));acted=true}
  }
  if(!body.length||(hasTitle&&body.length&&/<w:sectPr>/.test(body[body.length-1])))body.push('<w:p/>');
  const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document '+WD+'><w:body>'+body.join('')+sectPr(true)+'</w:body></w:document>';
  const title=String(meta.title||'').split('\n')[0].replace(/[*_]/g,'').trim(),author=String(meta.author||meta.authors||'').split('\n')[0].trim();
  const files={
    '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/>'+
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'+
      '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>'+
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    'word/_rels/document.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'+rels.join('')+'</Relationships>',
    'word/document.xml':doc,
    'word/styles.xml':stylesXml(),
    // (the current compatibility mode, so Word doesn't open it as an old document)
    'word/settings.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings '+W+'><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>',
    'word/header1.xml':HEADER,
    'docProps/core.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+esc(title)+'</dc:title><dc:creator>'+esc(author)+'</dc:creator></cp:coreProperties>'
  };
  const z={};Object.keys(files).forEach(k=>{z[k]=strToU8(files[k])});Object.assign(z,media);
  return zipSync(z,{level:6});
}
