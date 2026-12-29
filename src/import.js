import {unzipSync,strFromU8} from 'fflate';
import {fdxToFountain,osfToFountain,celtxHtmlToFountain,docxToFountain,trelbyToFountain,isIndentedScript,indentedTextToFountain} from './convert.js';
export {isIndentedScript};
import {readPack,checkZip} from './pack.js';

// One friendly message for everything we can't read, instead of a raw parser error.
const bad=()=>new Error('Unsupported file. Try Fountain, Final Draft (.fdx), Fade In, Highland, Celtx, Trelby, Word (.docx), PDF or plain text.');
// DOMParser doesn't throw on bad XML; it returns a <parsererror> document, so check for that.
const dom=(s,t)=>{const d=new DOMParser().parseFromString(s,t);if(d.getElementsByTagName('parsererror').length)throw bad();return d};
// Normalize Windows/old-Mac line endings once, at the single exit point.
const out=t=>({text:t.replace(/\r\n?/g,'\n')});

// Reads a File and returns {text} in Fountain.
// Detect by content, not file extension, because extensions are unreliable (a .txt may hold Final Draft XML, a .highland is a zip).
// opts.pdfjs: read PDFs with PDF.js (Settings › Saving), falling back to InText's own reader when it can't be had;
// opts.askPassword(again): asked for a locked PDF's password (PDF.js only).
export async function importFile(file,opts={}){
  const buf=new Uint8Array(await file.arrayBuffer()),dec=u=>new TextDecoder().decode(u).replace(/^\uFEFF/,'');
  const head=String.fromCharCode(...buf.slice(0,5));
  if(head.startsWith('%PDF'))return out(await importPdf(buf,opts));
  // 'PK' is the zip signature. Highland, Fade In, Celtx and Word are all zips containing the actual script.
  if(head.startsWith('PK')){
    // A Yeet Binder (.yeetbin, or .intextpack, its older name) carries more than text, so it is recognized first and handed back whole
    if(!checkZip(buf))throw bad();                          // not a zip InText can read; one that unpacks too big throws its own reason
    const pk=readPack(buf);
    if(pk){const r=out(pk.text);r.pack=pk;return r}
    const z=unzipSync(buf),names=Object.keys(z).filter(n=>!/(^|\/)(__MACOSX|\.)/.test(n)),pick=re=>names.find(n=>re.test(n));
    let n;
    // Word first: its text is word/document.xml, a name Fade In's own document.xml would otherwise match (and read as nothing)
    if(z['word/document.xml']){
      const st=z['word/styles.xml'];
      try{return out(docxToFountain(dom(strFromU8(z['word/document.xml']),'text/xml'),st?dom(strFromU8(st),'text/xml'):null))}catch(e){throw bad()}
    }
    if((n=pick(/(^|\/)document\.xml$/i)))return out(osfToFountain(dom(strFromU8(z[n]),'text/xml')));   // Fade In
    if((n=pick(/\.fdx$/i)))return out(fdxToFountain(dom(strFromU8(z[n]),'text/xml')));
    if((n=pick(/\.(fountain|md|markdown|txt)$/i)))return out(dec(z[n]));                              // Highland / TextBundle
    if((n=pick(/\.html?$/i)))return out(celtxHtmlToFountain(dom(dec(z[n]),'text/html')));             // Celtx
    throw bad();
  }
  const s=dec(buf);
  // Trelby: text that starts "#Version n" (after a byte order mark, which dec has taken off)
  if(/^#Version \d+\s*\n/.test(s)){try{return out(trelbyToFountain(s))}catch(e){throw bad()}}
  // an old binary file (Word's .doc, and others of that time, share this start) isn't text: say so rather than open its bytes
  if(buf[0]===0xD0&&buf[1]===0xCF&&buf[2]===0x11&&buf[3]===0xE0)throw new Error('This is an older kind of file InText can’t read (an old Word .doc, for one). Save it as .docx, .fdx or Fountain in the app that made it, then open that.');
  // Plain XML: Final Draft or Open Screenplay Format. Anything else is treated as Fountain/plain text.
  if(/^\s*(<\?xml[^>]*>\s*)?<FinalDraft/i.test(s))return out(fdxToFountain(dom(s,'text/xml')));
  if(/<document[\s>]/i.test(s.slice(0,2000))&&/<para[\s>]/i.test(s))return out(osfToFountain(dom(s,'text/xml')));
  // a screenplay laid out with spaces (Celtx's text export, and others'); anything else is Fountain or plain text as it is
  if(isIndentedScript(s))return out(indentedTextToFountain(s));
  return out(s);
}

// A PDF: its text and where it sits, then the screenplay from the layout (pdflayout.js). PDF.js when the setting is on and
// it can be had (kept from before, or downloaded now); InText's own reader otherwise, or when PDF.js can't be downloaded.
async function importPdf(buf,opts){
  const {pdfToFountain}=await import('./pdflayout.js');
  let pages=null,away=null;
  if(opts.pdfjs){
    const pj=await import('./pdfjs.js');
    try{pages=await pj.pdfjsPages(buf,opts.askPassword)}
    catch(e){if(!e.unavailable)throw e;away=e}                        // PDF.js read it and couldn't: that's the answer
  }
  if(!pages){
    const {readPdf}=await import('./pdfread.js');
    try{pages=readPdf(buf)}
    catch(e){
      // what InText's own reader can't open, PDF.js may
      if(away)throw new Error(e.message+' '+away.message);
      if(e.code&&e.code!=='notext'&&!opts.pdfjs)throw new Error(e.message+' Turn on Settings › Saving › Open PDFs With PDF.js and try again (it needs a connection the first time).');
      throw e;
    }
  }
  const text=pdfToFountain(pages);
  if(!text.trim())throw new Error('This PDF has no text to read. It may be a scan, a picture of the pages.');
  return text;
}

