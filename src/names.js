// How long a file's name may be. Most systems stop at 255: Mac and Windows count letters, Linux, Android and most servers count
// bytes, and a letter takes 1 byte in English, 2 in Russian or Greek, 3 in Japanese or Hindi, 4 or more for an emoji. InText
// counts bytes everywhere, so a Binder made on one system opens on the others, and leaves room for what it adds to a name itself:
// a backup's date, a copy's number, ".saving".

export const NAME_MAX=160;                                 // bytes, for a name InText makes or the writer types (without the extension)
const SYSTEM=255,enc=new TextEncoder();
export const bytesOf=s=>enc.encode(s).length;

// s, or as much of its beginning as fits in max bytes: whole letters only (an accent or a joined emoji isn't split from its letter)
export function cutName(s,max=NAME_MAX){
  s=String(s);if(bytesOf(s)<=max)return s;
  const parts=typeof Intl!=='undefined'&&Intl.Segmenter?Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),x=>x.segment):Array.from(s);
  let out='',n=0;
  for(const p of parts){const b=bytesOf(p);if(n+b>max)break;out+=p;n+=b}
  return out.replace(/[. ]+$/,'');
}
// A short mark that tells two cut names apart (FNV-1a)
function mark(s){let h=0x811c9dc5;for(const b of enc.encode(s)){h^=b;h=Math.imul(h,0x01000193)>>>0}return ('0000000'+h.toString(16)).slice(-8)}
// A name InText builds from a path in the Binder (a styling file, a backup). Several folders deep it can be longer than any of
// them: then it's the beginning and a mark made from all of it, the same every time. Shorter ones are left exactly as they are.
export const keyName=(s,max)=>bytesOf(s)<=max?s:cutName(s,max-9)+'~'+mark(s);
// A styling file: the path with __ for each / (or for \ and : in a loose screenplay's full path), before ".json"
export const styleName=s=>keyName(s,SYSTEM-'..json.saving'.length);
// The hidden file a save is written to first (native.js writeText): ".Name.fountain.saving". A name from elsewhere that's already
// as long as the system allows loses its end, but not its extension.
export function savingName(name){
  const room=SYSTEM-'..saving'.length;if(bytesOf(name)<=room)return '.'+name+'.saving';
  const ext=(/\.[^.]{1,12}$/.exec(name)||[''])[0];
  return '.'+keyName(name.slice(0,name.length-ext.length),room-bytesOf(ext))+ext+'.saving';
}
