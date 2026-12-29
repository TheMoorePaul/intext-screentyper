// Reads the text of a PDF and where each piece of it sits on the page, which is all a screenplay's layout needs: a character
// name, a line of dialogue and a scene heading are told apart by how far in they start (pdflayout.js does that part).
//
// Why our own reader: Mozilla's PDF.js reads everything a PDF can hold (it's 1.9 MB), and screenplay PDFs are plain ones,
// made by screenwriting apps and word processors: text in a few fonts, mostly compressed with Flate, which fflate (already
// here for zips) unpacks. Reading just that takes a few hundred lines. What it doesn't read, it says so, and Settings ›
// Saving › Open PDFs with PDF.js lets PDF.js try: a PDF with a password (even an empty one), and text that only has glyph
// numbers, no letters.
//
// The PDF format, in what it needs: a file is numbered objects ("12 0 obj ... endobj"), some with a stream of bytes after
// them. A page's content is a stream of operators: "BT /F1 12 Tf 108 684 Td (INT. HOUSE) Tj ET" sets the font and size, moves
// to a point and shows a string there. The string's bytes are character codes; the font says which letter each code is.
import {Unzlib,Inflate} from 'fflate';
import {PDF_UNPACKED,mb} from './limits.js';

export class PdfError extends Error{constructor(m,code){super(m);this.code=code}}

/* --- reading values: numbers, names, strings, arrays, dictionaries, references --- */
const isWs=c=>c===32||c===10||c===13||c===9||c===12||c===0;
const isDelim=c=>c===40||c===41||c===60||c===62||c===91||c===93||c===123||c===125||c===47||c===37;
const NAME=Symbol('name'),OP=Symbol('op');
// (a name or a keyword is an object with one of these symbols; anything else, a 0 included, is neither)
const name=n=>({[NAME]:n}),nameOf=v=>v!=null&&typeof v==='object'?v[NAME]:undefined,op=o=>({[OP]:o}),opOf=v=>v!=null&&typeof v==='object'?v[OP]:undefined;
const latin1=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return s};

class Lexer{
  constructor(b,pos=0){this.b=b;this.p=pos}
  skip(){const b=this.b;for(;;){while(this.p<b.length&&isWs(b[this.p]))this.p++;if(b[this.p]===37){while(this.p<b.length&&b[this.p]!==10&&b[this.p]!==13)this.p++}else return}}
  // the next token: a number, a name, a string (as bytes), an array or dictionary marker, or a keyword
  next(){
    this.skip();const b=this.b,s=this.p;if(s>=b.length)return undefined;
    const c=b[s];
    if(c===47){let e=s+1;while(e<b.length&&!isWs(b[e])&&!isDelim(b[e]))e++;this.p=e;
      return name(latin1(b.subarray(s+1,e)).replace(/#([0-9a-fA-F]{2})/g,(_,h)=>String.fromCharCode(parseInt(h,16))))}
    if(c===40)return this.lit();
    if(c===60){if(b[s+1]===60){this.p=s+2;return '<<'}let e=s+1;while(e<b.length&&b[e]!==62)e++;this.p=e+1;return this.hex(latin1(b.subarray(s+1,e)))}
    if(c===62&&b[s+1]===62){this.p=s+2;return '>>'}
    if(c===91||c===93||c===123||c===125){this.p=s+1;return String.fromCharCode(c)}
    let e=s;while(e<b.length&&!isWs(b[e])&&!isDelim(b[e]))e++;if(e===s)e++;this.p=e;
    const t=latin1(b.subarray(s,e));
    if(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t))return parseFloat(t);
    return op(t);
  }
  hex(h){h=h.replace(/[^0-9a-fA-F]/g,'');if(h.length%2)h+='0';const o=new Uint8Array(h.length/2);for(let i=0;i<o.length;i++)o[i]=parseInt(h.substr(i*2,2),16);return o}
  // a (literal string), with its escapes and balanced parentheses
  lit(){
    const b=this.b,o=[];let i=this.p+1,depth=1;
    while(i<b.length){
      let c=b[i++];
      if(c===92){c=b[i++];
        if(c===110)o.push(10);else if(c===114)o.push(13);else if(c===116)o.push(9);else if(c===98)o.push(8);else if(c===102)o.push(12);
        else if(c===13){if(b[i]===10)i++}else if(c===10){}
        else if(c>=48&&c<=55){let v=c-48;for(let k=0;k<2&&b[i]>=48&&b[i]<=55;k++)v=v*8+b[i++]-48;o.push(v&255)}
        else o.push(c);
        continue}
      if(c===40)depth++;else if(c===41&&--depth===0)break;
      o.push(c);
    }
    this.p=i;return new Uint8Array(o);
  }
  // one whole value: "12 0 R" becomes a reference, << >> a dictionary (an object with no prototype), [ ] an array
  value(t=this.next()){
    if(t==='<<'){const d=Object.create(null);for(;;){const k=this.next();if(k==='>>'||k===undefined)return d;d[nameOf(k)]=this.value()}}
    if(t==='['){const a=[];for(;;){const v=this.next();if(v===']'||v===undefined)return a;a.push(this.value(v))}}
    if(typeof t==='number'&&Number.isInteger(t)&&t>=0){
      const save=this.p,g=this.next();
      if(typeof g==='number'){const r=this.next();if(opOf(r)==='R')return {ref:t,gen:g}}
      this.p=save;
    }
    return t;
  }
}

/* --- unpacking streams --- */
// Everything a PDF unpacks counts against one allowance (limits.js PDF_UNPACKED). A small file can unpack to gigabytes (a
// "compression bomb"), so the unpacking is done a slice at a time and stops as soon as the allowance runs out, before the
// memory does.
const TOO_BIG=()=>new PdfError('This PDF unpacks to more than InText opens at once ('+mb(PDF_UNPACKED)+'), so it wasn’t opened.','big');
class Budget{constructor(){this.left=PDF_UNPACKED}take(n){this.left-=n;if(this.left<0)throw TOO_BIG()}}
// an inflater (zlib-wrapped or raw) fed 16 KB at a time; each slice's output is counted before the next is unpacked
function inflateCapped(d,raw,budget){
  const parts=[];let total=0;
  const z=raw?new Inflate():new Unzlib();
  z.ondata=c=>{budget.take(c.length);parts.push(c);total+=c.length};
  for(let i=0;i<d.length;i+=16384)z.push(d.subarray(i,Math.min(d.length,i+16384)),i+16384>=d.length);
  if(!d.length)z.push(new Uint8Array(0),true);
  const out=new Uint8Array(total);let o=0;for(const c of parts){out.set(c,o);o+=c.length}
  return out;
}
function flate(d,budget){
  const was=budget.left;
  try{return inflateCapped(d,false,budget)}catch(e){if(e instanceof PdfError)throw e;budget.left=was}
  try{return inflateCapped(d.subarray(2),true,budget)}catch(e){if(e instanceof PdfError)throw e;budget.left=was}   // a bad checksum or header, still readable
  return inflateCapped(d,true,budget);
}
function lzw(d,budget){                                         // LZWDecode, from older PDFs (into a buffer that grows, counted)
  let out=new Uint8Array(Math.max(1024,d.length*2)),n2=0;
  const put=e=>{if(n2+e.length>out.length){budget.take(out.length);const b=new Uint8Array(out.length*2+e.length);b.set(out.subarray(0,n2));out=b}for(let k=0;k<e.length;k++)out[n2++]=e[k]};
  const tab=[];let bits=9,buf=0,n=0,prev=null;
  const reset=()=>{tab.length=258;for(let i=0;i<256;i++)tab[i]=[i];bits=9;prev=null};reset();
  for(let i=0;i<d.length;i++){buf=((buf<<8)|d[i])&0xffffff;n+=8;
    while(n>=bits){const code=(buf>>(n-bits))&((1<<bits)-1);n-=bits;
      if(code===256){reset();continue}if(code===257)return out.slice(0,n2);
      const e=code<tab.length?tab[code]:prev&&prev.concat(prev[0]);if(!e)return out.slice(0,n2);
      put(e);if(prev&&tab.length<4096)tab.push(prev.concat(e[0]));prev=e;
      if(tab.length+1>=(1<<bits)&&bits<12)bits++;
    }}
  return out.slice(0,n2);
}
function a85(d){
  const s=latin1(d).replace(/\s/g,'').replace(/^<~/,'').replace(/~>.*$/,''),o=[];let g=[];
  for(const ch of s){if(ch==='z'&&!g.length){o.push(0,0,0,0);continue}g.push(ch.charCodeAt(0)-33);
    if(g.length===5){let v=0;for(const x of g)v=v*85+x;o.push(v>>>24&255,v>>>16&255,v>>>8&255,v&255);g=[]}}
  if(g.length){const k=g.length;while(g.length<5)g.push(84);let v=0;for(const x of g)v=v*85+x;o.push(...[v>>>24&255,v>>>16&255,v>>>8&255,v&255].slice(0,k-1))}
  return new Uint8Array(o);
}
// PNG predictors, which cross-reference and object streams sometimes use: each row starts with how it was predicted
function unpredict(d,p){
  if(!p||(p.Predictor||1)<10)return d;
  const cols=p.Columns||1,bpc=p.BitsPerComponent||8,colors=p.Colors||1,bpp=Math.ceil(colors*bpc/8),row=Math.ceil(cols*colors*bpc/8),out=new Uint8Array(Math.floor(d.length/(row+1))*row);
  let prev=new Uint8Array(row);
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
  for(let r=0,i=0;r*row<out.length;r++){
    const t=d[i++],cur=out.subarray(r*row,r*row+row);
    for(let x=0;x<row;x++){
      const a=x>=bpp?cur[x-bpp]:0,b=prev[x],c=x>=bpp?prev[x-bpp]:0,v=d[i++];
      cur[x]=t===1?v+a:t===2?v+b:t===3?v+((a+b)>>1):t===4?v+paeth(a,b,c):v;
    }
    prev=cur;
  }
  return out;
}

/* --- the file: its objects, wherever they are --- */
class Doc{
  constructor(b){
    this.b=b;this.objs=new Map();this.budget=new Budget();
    const s=latin1(b),re=/(\d+)\s+(\d+)\s+obj\b/g;let m;
    // every "n g obj" in the file, in order, so a later copy (an edit saved on the end) replaces an earlier one. A stream's
    // bytes are skipped over, so nothing inside them is mistaken for an object.
    while((m=re.exec(s))){
      const num=+m[1],lx=new Lexer(b,m.index+m[0].length);let v;
      try{v=lx.value()}catch(e){continue}
      const o={v};
      lx.skip();
      if(v&&typeof v==='object'&&!Array.isArray(v)&&s.startsWith('stream',lx.p)){
        let st=lx.p+6;if(b[st]===13)st++;if(b[st]===10)st++;
        let end=typeof v.Length==='number'?st+v.Length:-1;
        if(end<0||end>b.length||!/^\s*endstream/.test(s.slice(end,end+20)))end=s.indexOf('endstream',st);
        if(end<0)end=b.length;
        let e2=end;while(e2>st&&(b[e2-1]===10||b[e2-1]===13))e2--;
        o.data=b.subarray(st,typeof v.Length==='number'&&end===st+v.Length?end:e2);
        re.lastIndex=end;
      }
      this.objs.set(num,o);
    }
    // locked: the file's trailer (or, in newer files, its cross-reference stream) names an /Encrypt dictionary
    const trailers=[...s.matchAll(/trailer\s*<</g)].map(m=>s.slice(m.index,s.indexOf('startxref',m.index)>0?s.indexOf('startxref',m.index):m.index+4000));
    if(trailers.some(t=>/\/Encrypt\b/.test(t))||[...this.objs.values()].some(o=>o.v&&o.v.Encrypt&&nameOf(o.v.Type)==='XRef'))
      throw new PdfError('This PDF is locked with a password (even an empty one), which InText’s own reader doesn’t open.','encrypted');
    // objects packed into object streams (PDF 1.5 on): only where the file has no copy of its own
    for(const [,o] of [...this.objs])if(o.v&&nameOf(o.v.Type)==='ObjStm'){
      try{
        const d=this.decode(o),lx=new Lexer(d),n=o.v.N|0,first=o.v.First|0,hdr=[];
        // (as many as its header really lists: a count that claims more than the data holds isn't believed)
        for(let i=0;i<n;i++){const num=lx.next(),off=lx.next();if(typeof num!=='number'||typeof off!=='number'||lx.p>first)break;hdr.push([num,off])}
        for(const [num,off] of hdr){if(this.objs.has(num)||first+off>=d.length)continue;const l2=new Lexer(d,first+off);this.objs.set(num,{v:l2.value()})}
      }catch(e){}
    }
  }
  get(v,depth=0){while(v&&typeof v==='object'&&'ref' in v&&depth++<20){const o=this.objs.get(v.ref);v=o?o.v:null}return v}
  obj(v){return v&&typeof v==='object'&&'ref' in v?this.objs.get(v.ref):null}
  // a stream's bytes, with its filters undone
  decode(o){
    if(!o||!o.data)return new Uint8Array(0);
    let d=o.data,f=this.get(o.v.Filter),p=this.get(o.v.DecodeParms);
    f=Array.isArray(f)?f.map(x=>nameOf(this.get(x))):f?[nameOf(f)]:[];p=Array.isArray(p)?p.map(x=>this.get(x)):[p];
    f.forEach((fl,i)=>{
      if(fl==='FlateDecode'||fl==='Fl')d=unpredict(flate(d,this.budget),p[i]);
      else if(fl==='LZWDecode'||fl==='LZW')d=unpredict(lzw(d,this.budget),p[i]);
      else if(fl==='ASCII85Decode'||fl==='A85')d=a85(d);
      else if(fl==='ASCIIHexDecode'||fl==='AHx')d=new Lexer(new Uint8Array(0)).hex(latin1(d).replace(/>.*$/s,''));
      else throw new PdfError('This PDF is packed in a way InText’s own reader doesn’t unpack ('+fl+').','filter');
    });
    return d;
  }
  stream(v){const o=this.obj(v);return o?this.decode(o):new Uint8Array(0)}
  pages(){
    let root=null;
    for(const [,o] of this.objs)if(o.v&&nameOf(o.v.Type)==='Catalog')root=o.v;      // the last one: the newest
    if(!root)throw new PdfError('This file doesn’t read as a PDF.','broken');
    const out=[],seen=new Set();
    const walk=(n,inh)=>{
      const node=this.get(n);if(!node||seen.has(node))return;seen.add(node);
      const own={res:node.Resources?this.get(node.Resources):inh.res,box:node.MediaBox?this.get(node.MediaBox).map(x=>this.get(x)):inh.box};
      if(nameOf(node.Type)==='Page'||(!node.Kids&&node.Contents))out.push({node,res:own.res||{},box:own.box||[0,0,612,792]});
      else(this.get(node.Kids)||[]).forEach(k=>walk(k,own));
    };
    walk(root.Pages,{});
    return out;
  }
}

/* --- fonts: from a character code to a letter, and how wide it is --- */
// Glyph names (a PDF can say "code 146 is quoteright"): letters and digits are themselves, accented letters are built from
// their accent's name, and the rest are listed.
const GLYPH={space:' ',exclam:'!',quotedbl:'"',numbersign:'#',dollar:'$',percent:'%',ampersand:'&',quotesingle:"'",quoteright:'’',quoteleft:'‘',
  parenleft:'(',parenright:')',asterisk:'*',plus:'+',comma:',',hyphen:'-',minus:'-',period:'.',slash:'/',colon:':',semicolon:';',less:'<',equal:'=',
  greater:'>',question:'?',at:'@',bracketleft:'[',backslash:'\\',bracketright:']',asciicircum:'^',underscore:'_',grave:'`',braceleft:'{',bar:'|',
  braceright:'}',asciitilde:'~',quotedblleft:'“',quotedblright:'”',quotesinglbase:'‚',quotedblbase:'„',endash:'–',emdash:'—',ellipsis:'…',
  bullet:'•',dagger:'†',daggerdbl:'‡',trademark:'™',copyright:'©',registered:'®',degree:'°',section:'§',paragraph:'¶',cent:'¢',sterling:'£',
  yen:'¥',Euro:'€',fi:'fi',fl:'fl',ff:'ff',ffi:'ffi',ffl:'ffl',nbspace:' ',exclamdown:'¡',questiondown:'¿',guillemotleft:'«',guillemotright:'»',
  germandbls:'ß',ae:'æ',AE:'Æ',oe:'œ',OE:'Œ',oslash:'ø',Oslash:'Ø',periodcentered:'·',multiply:'×',divide:'÷',
  zero:'0',one:'1',two:'2',three:'3',four:'4',five:'5',six:'6',seven:'7',eight:'8',nine:'9'};
const ACCENT={acute:'\u0301',grave:'\u0300',circumflex:'\u0302',dieresis:'\u0308',tilde:'\u0303',ring:'\u030A',cedilla:'\u0327',caron:'\u030C'};
function glyph(n){
  if(!n)return '';if(GLYPH[n]!=null)return GLYPH[n];if(/^[A-Za-z]$/.test(n))return n;
  let m=n.match(/^uni([0-9A-F]{4,})$/i)||n.match(/^u([0-9A-F]{4,6})$/i);if(m)return String.fromCodePoint(parseInt(m[1].slice(0,6),16));
  m=n.match(/^([A-Za-z])(acute|grave|circumflex|dieresis|tilde|ring|cedilla|caron)$/);if(m)return (m[1]+ACCENT[m[2]]).normalize('NFC');
  m=n.match(/^([^.]+)\./);if(m)return glyph(m[1]);                 // "a.sc", "one.oldstyle"
  return '';
}
const WIN=new TextDecoder('windows-1252'),MAC=(()=>{try{return new TextDecoder('macintosh')}catch(e){return WIN}})();
const BASE={
  WinAnsiEncoding:c=>WIN.decode(new Uint8Array([c])),
  MacRomanEncoding:c=>MAC.decode(new Uint8Array([c])),
  // the standard Latin encoding of Type 1 fonts: ASCII, except two quotes, plus a few punctuation marks up top
  StandardEncoding:c=>c===0x27?'’':c===0x60?'‘':c<128?String.fromCharCode(c):({0xAA:'“',0xBA:'”',0xB1:'–',0xD0:'—',0xBC:'…',0xA9:"'",0xB7:'•',0xA1:'¡',0xBF:'¿'})[c]||''
};
// a ToUnicode map: which codes there are (and how many bytes each takes) and what each means. Single codes go in a map;
// ranges stay ranges (a range can cover 65,536 codes, and a hostile file can list thousands of them), at most RANGES of them.
const RANGES=20000;
// the range (sorted by where it starts) that holds c, found by halving
function inRange(l,c){if(!l)return null;let lo=0,hi=l.length-1,at=-1;while(lo<=hi){const m=(lo+hi)>>1;if(l[m].lo<=c){at=m;lo=m+1}else hi=m-1}return at>=0&&c<=l[at].hi?l[at]:null}
function toUnicode(text){
  const map=new Map(),spaces=[],ranges=[],hex=h=>parseInt(h,16),u16=h=>{const a=[];for(let i=0;i+4<=h.length;i+=4)a.push(hex(h.substr(i,4)));return String.fromCharCode(...a)};
  for(const blk of text.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g))for(const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g))if(spaces.length<64)spaces.push({n:m[1].length/2,lo:hex(m[1]),hi:hex(m[2])});
  for(const blk of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g))if(map.size<200000)map.set(hex(m[1])+':'+m[1].length/2,u16(m[2]));
  for(const blk of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))for(const m of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)){
    if(ranges.length>=RANGES)break;
    const lo=hex(m[1]),hi=hex(m[2]),n=m[1].length/2;if(hi<lo||hi-lo>65535)continue;
    if(m[3][0]==='[')ranges.push({lo,hi,n,list:[...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].slice(0,hi-lo+1).map(x=>u16(x[1]))});
    else{const d=m[3].slice(1,-1);ranges.push({lo,hi,n,head:u16(d.slice(0,-4)),last:hex(d.slice(-4))})}
  }
  // (single codes win over ranges; ranges are looked up by halving, so even thousands cost a few steps a letter)
  const byN={};ranges.forEach(r=>(byN[r.n]=byN[r.n]||[]).push(r));Object.values(byN).forEach(l=>l.sort((a,b)=>a.lo-b.lo));
  const get=(c,n)=>{const v=map.get(c+':'+n);if(v!==undefined)return v;const r=inRange(byN[n],c);if(!r)return undefined;return r.list?(r.list[c-r.lo]||''):r.head+String.fromCharCode(r.last+c-r.lo)};
  return {get,spaces};
}
class Font{
  constructor(doc,d){
    d=doc.get(d)||{};
    const sub=nameOf(d.Subtype),base=nameOf(d.BaseFont)||'';
    this.bold=/bold|black|heavy|semibold|demi/i.test(base);this.italic=/italic|oblique/i.test(base);
    let desc=doc.get(d.FontDescriptor);
    if(!desc&&sub==='Type0'){const cf=doc.get((doc.get(d.DescendantFonts)||[])[0]);desc=cf&&doc.get(cf.FontDescriptor)}
    if(desc&&(desc.Flags&64))this.italic=true;if(desc&&(desc.Flags&262144))this.bold=true;
    if(desc&&(desc.FontWeight|0)>=600)this.bold=true;
    this.two=false;this.widths=new Map();this.dw=500;this.scale=.001;
    const tu=d.ToUnicode&&doc.stream(d.ToUnicode);this.tu=tu&&tu.length?toUnicode(latin1(tu)):null;
    if(sub==='Type0'){
      // composite: codes are two bytes (or as the ToUnicode map's code space says), widths per CID in /W
      this.two=true;
      const cf=doc.get((doc.get(d.DescendantFonts)||[])[0])||{},w=doc.get(cf.W)||[];
      this.dw=cf.DW!=null?doc.get(cf.DW):1000;
      // (a list of widths from a code, or one width for a range: kept as a range, however wide)
      this.wranges=[];
      for(let i=0;i<w.length&&this.widths.size<200000&&this.wranges.length<RANGES;){const a=doc.get(w[i]),b=doc.get(w[i+1]);
        if(Array.isArray(b)){b.slice(0,65536).forEach((x,k)=>this.widths.set(a+k,doc.get(x)));i+=2}else{this.wranges.push({lo:a,hi:b,w:doc.get(w[i+2])});i+=3}}
      this.wranges.sort((x,y)=>x.lo-y.lo);
      this.enc=nameOf(d.Encoding)||'Identity-H';
    }else{
      const fc=doc.get(d.FirstChar)|0,ws=doc.get(d.Widths)||[];ws.forEach((x,k)=>this.widths.set(fc+k,doc.get(x)));
      if(sub==='Type3'){const fm=doc.get(d.FontMatrix);if(fm)this.scale=doc.get(fm[0])}
      // the standard 14 fonts carry no widths: Courier is 600 throughout; the others are near enough at 500 for spacing
      this.dw=/courier/i.test(base)?600:(desc&&desc.MissingWidth)||500;
      if(!ws.length&&/courier/i.test(base))this.dw=600;
      const enc=doc.get(d.Encoding),bn=nameOf(enc)||(enc&&nameOf(enc.BaseEncoding))||(sub==='TrueType'||/symbol|dingbat/i.test(base)?'WinAnsiEncoding':'StandardEncoding');
      const basef=BASE[bn]||BASE.WinAnsiEncoding,diff=new Map();
      const dl=enc&&typeof enc==='object'&&!nameOf(enc)?doc.get(enc.Differences)||[]:[];
      let code=0;for(const x of dl){const v=doc.get(x);if(typeof v==='number')code=v;else{diff.set(code,glyph(nameOf(v)));code++}}
      this.simple=c=>diff.has(c)?diff.get(c):basef(c);
    }
  }
  // the codes in a shown string, each with its text and width (in thousandths of the font size)
  codes(bytes){
    const out=[];
    for(let i=0;i<bytes.length;){
      let n=this.two?2:1;
      if(this.tu&&this.tu.spaces.length){
        // the code space decides how many bytes this code takes
        for(const sp of this.tu.spaces){if(i+sp.n>bytes.length)continue;let v=0;for(let k=0;k<sp.n;k++)v=v*256+bytes[i+k];if(v>=sp.lo&&v<=sp.hi){n=sp.n;break}}
      }
      let c=0;for(let k=0;k<n&&i+k<bytes.length;k++)c=c*256+bytes[i+k];i+=n;
      let t=this.tu?this.tu.get(c,n):undefined;
      if(t===undefined)t=this.two?(this.enc==='Identity-H'||this.enc==='Identity-V'?null:String.fromCharCode(c)):this.simple(c);
      let w=this.widths.get(c);if(w===undefined){const r=inRange(this.wranges,c);w=r?r.w:this.dw}
      out.push({t,w:w*this.scale*1000,space:n===1&&c===32});
    }
    return out;
  }
}

/* --- running a page's content --- */
const WORK=2e6;                                                       // operators one page may run, forms included
const mul=(m,n)=>[m[0]*n[0]+m[1]*n[2],m[0]*n[1]+m[1]*n[3],m[2]*n[0]+m[3]*n[2],m[2]*n[1]+m[3]*n[3],m[4]*n[0]+m[5]*n[2]+n[4],m[4]*n[1]+m[5]*n[3]+n[5]];
const ID=[1,0,0,1,0,0];

function runPage(doc,page,fonts){
  const items=[];let unknown=0,known=0;
  const fontOf=(res,nm)=>{
    const fd=doc.get(res&&res.Font)||{},r=fd[nm];if(!r)return null;
    const key=r.ref!=null?'r'+r.ref:nm;if(!fonts.has(key)){try{fonts.set(key,new Font(doc,r))}catch(e){fonts.set(key,null)}}
    return fonts.get(key);
  };
  // A drawing (form) can draw other drawings, and a hostile one draws itself, several times over: one that's already being
  // drawn isn't entered again, and a page stops after WORK operators all told (a real page has a few thousand).
  const inForm=new Set();let work=0;
  const run=(bytes,res,ctm0,depth)=>{
    if(depth>8)return;
    const lx=new Lexer(bytes),stack=[];let args=[];
    let g={ctm:ctm0,font:null,size:12,tc:0,tw:0,th:1,tl:0,rise:0},tm=ID,tlm=ID;
    for(;;){
      if(++work>WORK)return;
      const t=lx.next();if(t===undefined)break;
      const o=opOf(t);
      if(o===undefined||o==='true'||o==='false'||o==='null'){args.push(lx.value(t));continue}
      const a=args;args=[];
      switch(o){
        case 'q':stack.push({...g});break;
        case 'Q':if(stack.length)g=stack.pop();break;
        case 'cm':g.ctm=mul(a.slice(0,6),g.ctm);break;
        case 'BT':tm=tlm=ID;break;
        case 'Tf':g.font=fontOf(res,nameOf(a[0]));g.size=a[1];break;
        case 'Td':tlm=mul([1,0,0,1,a[0],a[1]],tlm);tm=tlm;break;
        case 'TD':g.tl=-a[1];tlm=mul([1,0,0,1,a[0],a[1]],tlm);tm=tlm;break;
        case 'Tm':tlm=tm=a.slice(0,6);break;
        case 'T*':tlm=mul([1,0,0,1,0,-g.tl],tlm);tm=tlm;break;
        case 'TL':g.tl=a[0];break;case 'Tc':g.tc=a[0];break;case 'Tw':g.tw=a[0];break;case 'Tz':g.th=a[0]/100;break;case 'Ts':g.rise=a[0];break;
        case "'":tlm=mul([1,0,0,1,0,-g.tl],tlm);tm=tlm;show(a[0]);break;
        case '"':g.tw=a[0];g.tc=a[1];tlm=mul([1,0,0,1,0,-g.tl],tlm);tm=tlm;show(a[2]);break;
        case 'Tj':show(a[0]);break;
        case 'TJ':(a[0]||[]).forEach(x=>{if(typeof x==='number')tm=mul([1,0,0,1,-x/1000*g.size*g.th,0],tm);else show(x)});break;
        case 'Do':{
          const xo=doc.get(res&&res.XObject)||{},ref=xo[nameOf(a[0])],o2=doc.obj(ref);
          if(o2&&nameOf(o2.v.Subtype)==='Form'&&!inForm.has(ref.ref)){
            inForm.add(ref.ref);const m=doc.get(o2.v.Matrix);
            try{run(doc.decode(o2),doc.get(o2.v.Resources)||res,mul(m?m.map(x=>doc.get(x)):ID,g.ctm),depth+1)}finally{inForm.delete(ref.ref)}
          }
          break}
        case 'BI':{                                            // an inline image: its bytes run to "EI"
          const b=lx.b;let i=lx.p;while(i<b.length&&!(b[i]===73&&b[i+1]===68&&isWs(b[i+2])))i++;i+=3;
          while(i<b.length&&!(isWs(b[i-1])&&b[i]===69&&b[i+1]===73&&(i+2>=b.length||isWs(b[i+2]))))i++;lx.p=i+2;break}
      }
    }
    function show(s){
      if(!(s instanceof Uint8Array)||!g.font)return;
      const m=mul(tm,g.ctm),x0=mul([1,0,0,1,0,g.rise],m);
      // text turned on its side (a watermark across the page) isn't the screenplay
      const sideways=Math.abs(m[1])>Math.abs(m[0])*.1||Math.abs(m[2])>Math.abs(m[3])*.1;
      let text='',adv=0;
      for(const c of g.font.codes(s)){
        if(c.t==null)unknown++;else{text+=c.t;if(c.t.trim())known++}
        adv+=(c.w/1000*g.size+g.tc+(c.space?g.tw:0))*g.th;
      }
      const scale=Math.hypot(m[0],m[1]);
      if(!sideways&&text)items.push({x:x0[4],y:x0[5],s:text,w:adv*scale,size:Math.abs(g.size*Math.hypot(m[2],m[3]))||g.size,b:g.font.bold,i:g.font.italic});
      tm=mul([1,0,0,1,adv,0],tm);
    }
  };
  // a page's content can be one stream or several, read as one
  const c=doc.get(page.node.Contents),parts=Array.isArray(c)?c:c?[page.node.Contents]:[];
  // content the page points to that isn't in the file: the file was cut short or damaged
  const missing=!c&&page.node.Contents!=null||parts.some(p=>p&&p.ref!=null&&!doc.objs.has(p.ref));
  const chunks=parts.map(p=>doc.stream(p)),len=chunks.reduce((n,x)=>n+x.length+1,0),all=new Uint8Array(len);
  let o=0;for(const ch of chunks){all.set(ch,o);o+=ch.length;all[o++]=10}
  run(all,page.res,ID,0);
  return {items,unknown,known,missing};
}

// The text of every page: [{w,h,items:[{x,y,s,w,size,b,i}]}], positions in points from the page's bottom left.
export function readPdf(bytes){
  try{return read(bytes)}
  catch(e){
    if(e instanceof PdfError)throw e;
    // anything else is a file damaged, cut short, or built in a way this reader doesn't follow: said plainly
    throw new PdfError('This PDF is damaged, or made in a way InText’s own reader can’t follow.','broken');
  }
}
function read(bytes){
  const doc=new Doc(bytes),fonts=new Map(),pages=[];let unknown=0,known=0,missing=false;
  for(const p of doc.pages()){
    const box=p.box.map(Number),r=runPage(doc,p,fonts);unknown+=r.unknown;known+=r.known;missing=missing||r.missing;
    r.items.forEach(it=>{it.x-=box[0];it.y-=box[1]});
    pages.push({w:box[2]-box[0],h:box[3]-box[1],items:r.items});
  }
  if(!pages.length||(known<20&&missing))throw new PdfError('This PDF is damaged, or made in a way InText’s own reader can’t follow.','broken');
  if(known<20&&unknown>known)throw new PdfError('This PDF’s text is stored as shapes without letters, which InText’s own reader can’t turn back into words.','glyphs');
  if(known<20)throw new PdfError('This PDF has no text to read. It may be a scan, a picture of the pages.','notext');
  return pages;
}
