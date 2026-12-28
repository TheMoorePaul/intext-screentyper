// Yeet Binder (.yeetbin): one file for sharing a script between InText users. It used to be called an InText Pack
// (.intextpack); the inside is the same, and both open, because InText recognizes the file by its contents, not its name.
//
// It is an ordinary zip containing
//   <Script name>.fountain   the script exactly as it is on disk, so any app (or a person unzipping it) still gets a normal Fountain file
//   intext.json              everything InText adds: which fonts the script uses and where to get them, the styled ranges, dictionary words
//   fonts/...                font FILES, only if the sender chose to include them
// Fonts are referenced by source (Fontsource id / Google family) rather than copied, so the recipient downloads them from the
// original publisher and no font license is stretched by passing files around.
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';

const PACK_VERSION=1;

// ---- Every zip InText opens is checked first ----
// A Yeet Binder, a Yeet Bible, a zipped Highland, Fade In or Celtx file: a small file can claim to unpack into far more than
// memory holds (a "zip bomb"), so before anything is unpacked, what it holds must stay within ZIP_UNPACKED bytes (four times the
// largest file InText opens) and ZIP_FILES files. The sizes are read through fflate itself: its filter is shown each file's
// unpacked size, the very amount it would set aside, before unpacking it; turning every file down unpacks nothing. A table of
// contents of our own reading could be made to disagree with fflate's (a broken entry once made such a check give up while
// fflate still unpacked everything); this one can't.
// true: within the limits; false: not a zip fflate can read (the caller goes on as before: tries another format, or says so);
// a file over the limits throws, with the reason.
export const ZIP_UNPACKED=400*1024*1024,ZIP_FILES=20000;
const TOO_BIG={};
export function checkZip(bytes){
  let total=0,files=0;
  try{unzipSync(bytes,{filter:f=>{total+=f.originalSize;files++;if(!(total<=ZIP_UNPACKED)||files>ZIP_FILES)throw TOO_BIG;return false}})}
  catch(e){if(e===TOO_BIG)throw new Error('This file unpacks to more than InText opens at once ('+Math.round(ZIP_UNPACKED/1048576)+' MB or '+ZIP_FILES.toLocaleString('en-US')+' files), so it wasn’t opened.');return false}
  return true;
}

// fonts: [{family,source,file,bytes?}]  styles: [{from,to,font,text}]  sizes: [{from,to,size,text}]  colors: [{from,to,color,text}]
// dictionary: [word]
// images: [{name,bytes,width,px}] pictures the script uses; they always travel with it (a script with holes where pictures were is useless)
export function buildPack({name,text,fonts=[],styles=[],sizes=[],colors=[],dictionary=[],includeFiles=false,images=[]}){
  const files={};
  files[name]=strToU8(text);
  const manifest={
    format:'intext-pack',version:PACK_VERSION,app:'InText',script:name,created:new Date().toISOString(),
    fonts:fonts.map(f=>({family:f.family,source:f.source||{type:'file'},file:includeFiles&&f.bytes?'fonts/'+f.file:undefined})),
    styles:{fonts:styles,sizes,colors},          // (colors: text colors; an older InText ignores them)
    dictionary,
    images:images.map(i=>({name:i.name,width:i.width,px:i.px}))
  };
  images.forEach(i=>{files['images/'+i.name]=i.bytes});
  if(includeFiles)fonts.forEach(f=>{if(f.bytes)files['fonts/'+f.file]=f.bytes});
  files['intext.json']=strToU8(JSON.stringify(manifest,null,2));
  return zipSync(files);
}

// bytes -> {manifest,name,text,fontFiles}, or null when this zip is not a pack (so the caller can try other formats).
export function readPack(bytes){
  if(!checkZip(bytes))return null;
  let z;try{z=unzipSync(bytes)}catch(e){return null}
  if(!z['intext.json'])return null;
  let manifest;try{manifest=JSON.parse(strFromU8(z['intext.json']))}catch(e){return null}
  if(manifest.format!=='intext-pack')return null;
  if(manifest.version>PACK_VERSION)throw new Error('This Yeet Binder was made by a newer version of InText. Update the app to open it.');
  const name=manifest.script&&z[manifest.script]?manifest.script:Object.keys(z).find(n=>/\.fountain$/i.test(n)&&!n.includes('/'));
  if(!name)throw new Error('This Yeet Binder has no screenplay in it.');
  const fontFiles={};
  for(const n of Object.keys(z))if(n.startsWith('fonts/')&&n.length>6)fontFiles[n.slice(6)]=z[n];
  const imageFiles={};
  for(const n of Object.keys(z))if(n.startsWith('images/')&&n.length>7)imageFiles[n.slice(7)]=z[n];
  return {manifest,name,text:strFromU8(z[name]).replace(/^\uFEFF/,''),fontFiles,imageFiles};
}

// ---- Yeet Bible (.yeetbible): a whole Bible in one file (bible.js) ----
// A zip of the Bible's folder as it is on disk (its .bible settings, Bible Notes, character cards, pictures, and every Binder in
// it, each with its .binder), plus intext-bible.json saying what it is. Backups and InText's Trash stay home. Opening one makes a
// new Bible from it, so nothing already there is changed.
const BIBLE_PACK_VERSION=1;
// files: {relativePath: bytes} ('Season 1/Pilot.fountain', '.bible/bible.json'...)
export function buildBiblePack({name,files,binders}){
  const z={};
  for(const p of Object.keys(files))z['bible/'+p]=files[p];
  z['intext-bible.json']=strToU8(JSON.stringify({format:'intext-bible',version:BIBLE_PACK_VERSION,app:'InText',name,binders,created:new Date().toISOString()},null,2));
  return zipSync(z);
}
// A file path from a pack is only ever used inside the new Bible's folder: no "..", no absolute paths, no drive letters, no
// characters a folder or file name can't have
export function safePackPath(p){
  if(typeof p!=='string'||!p||p.length>400||/^[\\/]|^[A-Za-z]:|\\/.test(p))return false;
  return p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!/[<>:"|?*\u0000-\u001f]/.test(s));
}
// bytes -> {manifest, name, files: {relativePath: bytes}}, or null when it isn't a Yeet Bible (so other formats can be tried)
export function readBiblePack(bytes){
  if(!checkZip(bytes))return null;
  let z;try{z=unzipSync(bytes)}catch(e){return null}
  if(!z['intext-bible.json'])return null;
  let m;try{m=JSON.parse(strFromU8(z['intext-bible.json']))}catch(e){return null}
  if(m.format!=='intext-bible')return null;
  if(m.version>BIBLE_PACK_VERSION)throw new Error('This Yeet Bible was made by a newer version of InText. Update the app to open it.');
  const files={};
  for(const n of Object.keys(z)){
    if(!n.startsWith('bible/')||n.endsWith('/'))continue;
    const p=n.slice(6);if(!safePackPath(p))throw new Error('This Yeet Bible has a file InText won’t write: '+p);
    files[p]=z[n];
  }
  if(!files['.bible/bible.json'])throw new Error('This Yeet Bible has no Bible settings in it.');
  return {manifest:m,name:String(m.name||'Bible'),files};
}
