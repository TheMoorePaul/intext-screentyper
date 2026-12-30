// Picture lines: how a picture is written in a screenplay and in a note, in one place, so everything that has to follow a
// picture (moving a file, the health check, backups, Yeet Binder) finds it the same way in both.
//
// - In a screenplay: [[image: maya.png]] on a line of its own (a Fountain note, so other apps ignore it).
// - In a note: ![maya](../.binder/images/maya.png) on a line of its own, ordinary Markdown with the real path to the file, so
//   other Markdown apps can show it too. InText goes by the file's name, so the picture still shows if the path is out of date.
// Both name a file in the Binder's .binder/images (or the Bible's .bible/images). A note can also show a picture kept anywhere
// else in its Binder, by a path from the note, as other Markdown apps write them: those are shown, never moved or cleaned up.
//
// Pictures at web addresses are left as text on purpose: opening a note must never fetch something from the internet.

const FOUNTAIN=/^\s*\[\[image:\s*(.+?)\s*\]\]\s*$/i;
// ![alt](address), ![alt](<address>) or either with a "title" after it, alone on the line. An address with spaces isn't strict
// Markdown, but people type them, and there's nothing else it could mean.
const MARKDOWN=/^ {0,3}!\[([^\]\n]*)\]\(\s*(?:<([^<>\n]+)>|([^<>\n]+?))(\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)\s*$/;
const STORE=/(?:^|\/)\.(?:binder|bible)\/images\/([^\/]+)$/;
const PICTURE=/\.(png|jpe?g|gif|webp)$/i;

const decode=s=>{try{return decodeURIComponent(s)}catch(e){return s}};              // a stray % is just a %
// A path as a Markdown address: spaces, brackets and the like as %20, or they'd end the address early
export const address=p=>p.split('/').map(x=>encodeURIComponent(x).replace(/[()'!*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())).join('/');

// The picture on one line of a note, or null: {alt, title, name} for one InText keeps, {alt, title, file} for one elsewhere in
// the Binder (file: its path from the note)
export function notePicture(line){
  const m=String(line).match(MARKDOWN);if(!m)return null;
  const to=decode((m[2]||m[3]).trim()).replace(/\\/g,'/'),alt=m[1],title=m[4]||'';
  if(/^[a-z][a-z0-9+.\-]*:/i.test(to)||to.startsWith('/')||!PICTURE.test(to))return null;         // a web address, a full path, or not a picture
  const s=to.match(STORE);
  return s?{alt,title,name:s[1]}:{alt,title,file:to};
}
export function pictureLine(name){return '[[image: '+name+']]'}
export function notePictureLine(alt,to,title=''){return '!['+String(alt).replace(/[\[\]\n]/g,'')+']('+address(to)+title+')'}

// Every kept picture a text places, screenplay or note, with the line each is on (1-based)
export function imageRefs(text){
  const out=[];let fence='';
  String(text).split(/\r?\n/).forEach((l,i)=>{
    const f=l.match(/^ {0,3}(`{3,}|~{3,})/);                        // (a line inside a note's code block is code, not a picture)
    if(fence){if(f&&f[1].startsWith(fence)&&!l.trim().slice(f[1].length))fence='';return}
    if(f){fence=f[1][0].repeat(3);return}
    const m=l.match(FOUNTAIN),p=m?null:notePicture(l);
    if(m)out.push({name:m[1],line:i+1});else if(p&&p.name)out.push({name:p.name,line:i+1});
  });
  return out;
}
// The names a note's pictures by path end in (img/maya.png → maya.png). The health check counts a kept picture of that name as
// used: better to keep one that isn't needed than to offer the Trash one that might be.
export const looseNames=text=>String(text).split(/\r?\n/).map(notePicture).filter(p=>p&&p.file).map(p=>p.file.split('/').pop());

// fn for every line of a text; a Windows file's \r stays where it is
const eachLine=(text,fn)=>String(text).split('\n').map(l=>l.endsWith('\r')?fn(l.slice(0,-1))+'\r':fn(l)).join('\n');
// Kept pictures renamed (map: old name → new) in a screenplay or a note
export function renamePictures(text,map){
  return eachLine(text,l=>{
    const m=l.match(FOUNTAIN);if(m)return map[m[1]]?pictureLine(map[m[1]]):l;
    const p=notePicture(l),to=p&&p.name&&map[p.name];if(!to)return l;
    // only the name at the end of the address changes; the path before it, the words and the title stay as written
    const raw=l.match(MARKDOWN),a=(raw[2]||raw[3]).trim(),cut=Math.max(a.lastIndexOf('/'),a.lastIndexOf('\\'))+1;
    return notePictureLine(p.alt,decode(a.slice(0,cut)).replace(/\\/g,'/')+to,p.title);
  });
}

const parts=p=>p?p.split('/'):[];
// Where a path from a folder leads ('' is the top), or null if it goes above the top
export function within(dir,path){
  const out=parts(dir);
  for(const p of path.split('/')){if(p==='..'){if(!out.length)return null;out.pop()}else if(p&&p!=='.')out.push(p)}
  return out.join('/');
}
// The way from a folder to a file, both from the top
export function pathFrom(dir,file){
  const a=parts(dir),b=parts(file);let k=0;while(k<a.length&&k<b.length-1&&a[k]===b[k])k++;
  return '../'.repeat(a.length-k)+b.slice(k).join('/');
}
// A note that moves: its pictures' addresses, written again so they still lead to the same files from its new folder.
// from, to: its folder before and after (from the top of the Binder). home: 'binder' or 'bible' when it now belongs to the other
// one's pictures. carried: a folder that moved with the note inside it (its path before), whose own files keep their addresses.
export function moveNotePictures(text,from,to,{home,carried}={}){
  if(from===to&&!home)return text;
  return eachLine(text,l=>{
    const p=notePicture(l);if(!p)return l;
    if(p.name){
      const raw=l.match(MARKDOWN),up=/\.bible[\/\\]images/.test(decode(raw[2]||raw[3]));
      // (a Bible's pictures are one folder further up, unless the note is the Bible's own)
      const toBible=home?home==='bible':up,own=home==='bible';
      return notePictureLine(p.alt,'../'.repeat(parts(to).length+(toBible&&!own?1:0))+(toBible?'.bible':'.binder')+'/images/'+p.name,p.title);
    }
    const at=within(from,p.file);
    if(at==null||(carried&&at.startsWith(carried+'/')))return l;
    return notePictureLine(p.alt,pathFrom(to,at),p.title);
  });
}
// A note's text as a screenplay's: kept pictures written the way a screenplay places them
export const picturesForScreenplay=text=>eachLine(text,l=>{const p=notePicture(l);return p&&p.name?pictureLine(p.name):l});
