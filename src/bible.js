// Bibles: a folder that holds several Binders (the seasons of a show, the films of a franchise) so they can share things.
// On disk a Bible is a plain folder: a hidden .bible folder (bible.json: its format, what it is; later its shared cards and
// words), a visible "Bible Notes" folder of ordinary notes, and its Binders beside them, each unchanged inside. A Binder knows
// it's in a Bible by the folder above it having .bible, so a Binder moved out still works on its own, and an older InText,
// which knows nothing of Bibles, opens each Binder normally.
//
// What a Bible is (bible.json "label"), and what that makes its Binders:
//   series     each Binder is a season: shown as "Season 2" (its number typed in Binder Settings, binder.json "season")
//   franchise  each Binder is a film: shown as "Film"
//   mixed      Binders of every kind together, each with its own label (Feature, Series, Short, Undefined), as outside a Bible,
//              except that a Series Binder is called a Season there too: one Binder of several is a season of something. That's
//              only what it's called ("kind" stays "series"), so taken out of the Bible it's a Series again.
// A Binder's own label (binder.json "kind") is never changed by its Bible's: in a Series or a Franchise it's only set aside,
// and comes back when the Bible is Mixed again (one that never had one gets Series or Feature then: see mixedKind).
import {join,exists,readJson,writeJson,listDir,ensureDir} from './native.js';

const BIBLE_FORMAT=1;                // the .bible folder's layout; a Bible from a newer InText is left unchanged (see bibleIsCurrent)
export const BIBLE_NOTES='Bible Notes';
export const BIBLE_LABELS={series:'Series',franchise:'Franchise',mixed:'Mixed'};
const NUMBERINGS={season:'Season + Episode (201)',show:'Through the Show (11, 12…)'};
const KIND_LABELS={feature:'Feature',series:'Series',short:'Short',undefined:'Undefined'};

// The folder a path sits in ('' at the top)
export function parentOf(p){p=String(p).replace(/[\\/]+$/,'');const i=Math.max(p.lastIndexOf('/'),p.lastIndexOf('\\'));return i>0?p.slice(0,i):''}
const bibleJson=b=>join(join(b,'.bible'),'bible.json');

// A Bible's settings, with what's missing filled in (an unknown label reads as Mixed, an unknown numbering as season + episode)
export function cleanBible(info){
  const o=info&&typeof info==='object'?info:{};
  return Object.assign({},o,{
    label:Object.prototype.hasOwnProperty.call(BIBLE_LABELS,o.label)?o.label:'mixed',
    numbering:Object.prototype.hasOwnProperty.call(NUMBERINGS,o.numbering)?o.numbering:'season',
  });
}
export async function readBible(b){return cleanBible(await readJson(bibleJson(b),null))}
// One write at a time per Bible: each reads what's there and adds to it, so two quick changes (the title in Bible Settings, then
// a color's meaning) must not both read the file before either writes, or the second would undo the first.
const saving=new Map();
export function saveBible(b,more){
  const run=(saving.get(b)||Promise.resolve()).catch(()=>{}).then(async()=>{
    const cur=await readJson(bibleJson(b),{});
    await ensureDir(join(b,'.bible'));
    await writeJson(bibleJson(b),Object.assign({},cur&&typeof cur==='object'?cur:{},more,{app:'InText',version:Math.max(BIBLE_FORMAT,(cur&&cur.version)|0)}));
  });
  saving.set(b,run);return run;
}
// Made by a newer InText (a higher format number than this one knows)? Then it isn't changed: answers false.
export async function bibleIsCurrent(b){const i=await readJson(bibleJson(b),null);return !(i&&Number.isInteger(i.version)&&i.version>BIBLE_FORMAT)}

// The Bible a Binder sits in, or null. Remembered per path for the session (a Binder only changes Bibles by being moved, which
// changes its path).
const bibleOfCache=new Map();
export async function bibleOf(binder){
  if(!binder)return null;
  if(bibleOfCache.has(binder))return bibleOfCache.get(binder);
  const up=parentOf(binder);let b=null;
  try{if(up&&await exists(join(up,'.bible')))b=up}catch(e){}       // (a folder InText can't read isn't a Bible to it)
  bibleOfCache.set(binder,b);return b;
}
export function forgetBibleOf(p){if(p)bibleOfCache.delete(p);else bibleOfCache.clear()}

// The Binders in a Bible (folders with .binder right inside it), by name
export async function bibleBinders(b){
  const out=[];
  for(const e of await listDir(b).catch(()=>[])){
    if(!e.dir||e.name[0]==='.'||e.name===BIBLE_NOTES)continue;
    const p=join(b,e.name);
    if(await exists(join(p,'.binder')).catch(()=>false))out.push(p);
  }
  return out.sort((x,y)=>x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'}));
}

// Whether a Binder in a Bible is a season: every one in a Series, and a Mixed Bible's Series Binders
export function isSeason(bibleLabel,kind){return bibleLabel==='series'||bibleLabel==='mixed'&&kind==='series'}
// What a Binder in a Bible is shown as. info: its binder.json ({kind, season}).
export function binderLabel(bibleLabel,info){
  info=info||{};
  if(isSeason(bibleLabel,info.kind)){const n=parseInt(info.season,10);return n>0?'Season '+n:'Season'}
  if(bibleLabel==='franchise')return 'Film';
  return KIND_LABELS[info.kind]||'Undefined';
}
// A new Bible's label, from the Binders going into it: Series if they're all Series Binders, Franchise if they're all Features,
// otherwise Mixed
export function labelFromKinds(kinds){
  if(kinds.length&&kinds.every(k=>k==='series'))return 'series';
  if(kinds.length&&kinds.every(k=>k==='feature'))return 'franchise';
  return 'mixed';
}
// When a Series or Franchise Bible becomes Mixed: a Binder gets back its own label; one that never had one becomes Series (from a
// Series Bible) or Feature (from a Franchise). Answers the kind to write, or null to leave binder.json as it is.
export function mixedKind(was,info){
  const k=info&&info.kind;
  if(k&&k!=='undefined'&&Object.prototype.hasOwnProperty.call(KIND_LABELS,k))return null;
  return was==='series'?'series':was==='franchise'?'feature':null;
}
// Whether a Binder holds episodes: a Series Binder on its own or in a Mixed Bible, or any Binder of a Series Bible (a season)
export function holdsEpisodes(bibleLabel,kind){return bibleLabel==='series'||((!bibleLabel||bibleLabel==='mixed')&&kind==='series')}

// The next Episode number a new screenplay in a season suggests, from the episode numbers already in that Binder (nums: what its
// screenplays' Episode fields say) and, for numbering through the show, in the Bible's other seasons (before: the highest
// number in the seasons before this one). season + episode: Season 2's episodes are 201, 202…; through the show: one more than
// the highest so far.
export function nextEpisode(numbering,season,nums,before){
  const ints=nums.map(n=>parseInt(String(n).replace(/\D+/g,''),10)).filter(n=>n>0);
  if(numbering==='show'){const top=Math.max(before|0,...ints,0);return String(top+1)}
  const s=parseInt(season,10)>0?parseInt(season,10):1,base=s*100;
  const mine=ints.filter(n=>n>base&&n<base+100);
  return String(mine.length?Math.max(...mine)+1:base+1);
}
// A folder name from a Bible's name: the characters a folder name can't have are dropped (the name shown keeps them)
export function bibleFolderName(name){return String(name||'').replace(/[<>:"/\\|?*\u0000-\u001f]+/g,'').replace(/^[.\s]+|[.\s]+$/g,'').slice(0,120)}
