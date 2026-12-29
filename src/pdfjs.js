// Reading a PDF with Mozilla's PDF.js (Apache-2.0), for Settings › Saving › Open PDFs With PDF.js.
//
// PDF.js reads nearly any PDF, including ones locked with a password, but it's 1.9 MB, so it isn't part of InText: it's
// downloaded the first time it's needed, only with that setting on, and kept for next time (offline too). The PDF itself
// never leaves the device; only PDF.js comes over the network.
//
// Code from the network runs only if it's exactly the code InText was built for: each file's SHA-256 is pinned below, and a
// download (or a kept copy) that doesn't match is thrown away, never run. It runs from a blob: address made after the check,
// never straight from the network. The version is pinned too; the legacy build is the one that runs in older system web
// views (macOS, Linux, Android) as well as browsers.
const VERSION='6.5.438',CDN='https://cdn.jsdelivr.net/npm/pdfjs-dist@'+VERSION+'/';
const FILES={
  'legacy/build/pdf.min.mjs':'UirSyDvIoAEOfwzGDQiSt3yNK/LJcC3BIogxHZQnD0I=',
  'legacy/build/pdf.worker.min.mjs':'tMg1Pe0NiNLiAJV0op604MP/fpQuzfUe9fcVZqlmfzE='
};
// (not "intext-…": the web app's service worker clears its own old stores by that prefix on each update)
const STORE='pdfjs-'+VERSION;
let base=CDN;                                                          // tests point it at a local copy
export function useSource(url){base=url;loaded=null}

const b64=buf=>{let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
async function sha256(buf){return b64(await crypto.subtle.digest('SHA-256',buf))}

// One file: the kept copy if it's still the right one, otherwise downloaded, checked and kept
async function file(path){
  const url=base+path,want=FILES[path];
  let cache=null;try{cache=await globalThis.caches.open(STORE)}catch(e){}         // (no Cache Storage in some app web views: download each time)
  if(cache){try{const hit=await cache.match(url);if(hit){const b=await hit.arrayBuffer();if(await sha256(b)===want)return b;await cache.delete(url)}}catch(e){}}
  let r;
  try{r=await fetch(url,{cache:'no-cache'})}catch(e){throw new Error('PDF.js couldn’t be downloaded (are you online?).')}
  if(!r.ok)throw new Error('PDF.js couldn’t be downloaded ('+r.status+').');
  const b=await r.arrayBuffer();
  if(await sha256(b)!==want)throw new Error('The PDF.js download wasn’t the expected file, so InText didn’t use it.');
  if(cache){try{await cache.put(url,new Response(b,{headers:{'Content-Type':'text/javascript'}}))}catch(e){}}
  return b;
}
let loaded=null;
function load(){
  if(!loaded)loaded=(async()=>{
    const [lib,worker]=await Promise.all([file('legacy/build/pdf.min.mjs'),file('legacy/build/pdf.worker.min.mjs')]);
    const js=b=>URL.createObjectURL(new Blob([b],{type:'text/javascript'}));
    const m=await import(/* @vite-ignore */js(lib));
    // its worker, from the checked copy: PDF.js is told to use this one rather than fetch its own
    m.GlobalWorkerOptions.workerPort=new Worker(js(worker),{type:'module'});
    return m;
  })().catch(e=>{loaded=null;throw e});
  return loaded;
}
// true when PDF.js is ready without the network (kept from an earlier download)
export async function isKept(){
  try{const c=await globalThis.caches.open(STORE);for(const p of Object.keys(FILES))if(!await c.match(base+p))return false;return true}catch(e){return false}
}

// The PDF's pages as pdflayout.js wants them: [{w,h,items:[{x,y,s,w,size,b,i}]}]. askPassword() is asked for a password
// when the PDF needs one (null: the writer gave up).
export async function pdfjsPages(bytes,askPassword){
  let pdfjs;
  try{pdfjs=await load()}catch(e){e.unavailable=true;throw e}       // (the caller falls back to InText's own reader)
  const task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,
    cMapUrl:base+'cmaps/',cMapPacked:true,stopAtErrors:false});
  let tries=0;
  task.onPassword=async(give,reason)=>{
    const pw=askPassword?await askPassword(tries++>0||reason===2):null;
    if(pw==null){task.destroy();return}
    give(pw);
  };
  let doc;
  try{doc=await task.promise}
  catch(e){if(e&&e.name==='PasswordException')throw new Error('This PDF needs its password to open.');throw new Error('PDF.js couldn’t read this PDF ('+((e&&e.message)||e)+').')}
  const pages=[];
  try{
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n),view=page.view,tc=await page.getTextContent();
      // which fonts are bold or italic: known once the page's fonts are loaded
      const fonts={};try{await page.getOperatorList();tc.items.forEach(it=>{if(it.fontName&&!(it.fontName in fonts)){try{const f=page.commonObjs.get(it.fontName);fonts[it.fontName]={b:!!(f&&(f.bold||/bold|black|heavy/i.test(f.name||''))),i:!!(f&&(f.italic||/italic|oblique/i.test(f.name||'')))}}catch(e){fonts[it.fontName]={}}}})}catch(e){}
      const items=[];
      for(const it of tc.items){
        if(!it.str)continue;
        const t=it.transform,f=fonts[it.fontName]||{};
        if(Math.abs(t[1])>Math.abs(t[0])*.1)continue;               // sideways (a watermark)
        items.push({x:t[4]-view[0],y:t[5]-view[1],s:it.str,w:it.width,size:Math.hypot(t[2],t[3])||12,b:f.b,i:f.i});
      }
      pages.push({w:view[2]-view[0],h:view[3]-view[1],items});
      page.cleanup();
    }
  }finally{task.destroy()}                                            // (the loading task ends the document and its worker side)
  return pages;
}
