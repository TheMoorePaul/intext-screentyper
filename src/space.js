// Running out of storage: the strip along the bottom of the window that says so, and what it says.
//
// Yellow is a warning: space is running low, backups have stopped, or a save failed but InText holds a safety copy. Red means
// storage is full, or that what's been written isn't kept anywhere. The words and the mark at the start say which as well, so
// nothing depends on telling the two colors apart.
//
// Free space is never checked before a save. It can change between the look and the write, and cloud folders and quotas often
// report it wrongly, so what decides is whether the save worked (saves never leave a half-written file: native.js writeText).
// The check here is only the early warning.

export const LOW=200*1048576,FULL=2*1048576;               // bytes: worth a mention; not enough for a screenplay and its backup
const AGAIN=5;                                             // minutes between looks, or every minute while something is wrong

// Did this fail for want of room? By the system's own error numbers where it gives them (28: Linux and macOS, 112 and 39:
// Windows, 122 and 69: over a quota), which are there in any language, or the words of a browser, the server or Node.
export const isFull=e=>{
  const t=((e&&e.name)||'')+' '+((e&&e.message)||e||'');
  return /\bos error (?:28|112|39|122|69)\)|ENOSPC|EDQUOT|no space left|not enough space|quota ?exceeded|exceeded the quota|disk(?: is)? full/i.test(t);
};
export const sizeText=n=>n>=1073741824?(n/1073741824).toFixed(1).replace(/\.0$/,'')+' GB':n>=1048576?Math.round(n/1048576)+' MB':n>0?'under 1 MB':'nothing';

// What the strip says. s: {save: null or {msg, full, kept, what: the card's name when it's a card that isn't saving}, backup: null or {msg, full}, free: null or {free, total}, server}
// Returns null (nothing to say) or {tone: 'yellow' | 'red', kind, text, copy: offer to save a copy, close: it may be put away}
export function notice(s){
  const it=s.server?'The server’s storage':'Storage',out=!!(s.free&&s.free.total>0&&s.free.free<FULL);
  if(s.save){
    const full=s.save.full,on=s.save.what?' to “'+s.save.what+'”':'',why=String(s.save.msg||'').replace(/[.\s]+$/,'');
    if(!s.save.kept)return {tone:'red',kind:'lost',copy:true,text:(full?it+' is full, and your latest changes'+on+' aren’t safely kept. Don’t close InText: free up some space, or save a copy elsewhere.'
      :'Your latest changes'+on+' couldn’t be saved, and there’s no safety copy. Don’t close InText. ('+why+')')};
    return {tone:full?'red':'yellow',kind:'unsaved',copy:true,text:full?it+' is full, so your latest changes'+on+' aren’t in the file yet. InText keeps a copy of them and keeps trying.'
      :'Couldn’t save'+(s.save.what?' “'+s.save.what+'”':'')+': '+why+'. InText keeps a copy of your text and keeps trying.'};
  }
  if(out||(s.backup&&s.backup.full))return {tone:'red',kind:'full',close:true,text:it+' is full. '+(s.backup?'No new backups can be made, and the':'The')+' next save may fail. Free up some space.'};
  if(s.backup)return {tone:'yellow',kind:'backup',close:true,text:'New backups can’t be made: '+String(s.backup.msg||'').replace(/[.\s]+$/,'')+'. Your writing is still being saved.'};
  if(s.free&&s.free.total>0&&s.free.free<LOW)return {tone:'yellow',kind:'low',close:true,text:it+' is running low: '+sizeText(s.free.free)+' left.'};
  return null;
}

const $=id=>document.getElementById(id);
const S={save:null,backup:null,free:null,server:false};
let H=null,away='',ticks=0,looking=false;

// h: {freeSpace(path), where() (the open Binder's folder), copy() (save a copy elsewhere), copyLabel, retryBackup(), said(text), server}
export function initSpace(h){
  H=h;S.server=!!h.server;
  $('spCopy').textContent=h.copyLabel;$('spCopy').onclick=()=>h.copy();
  // what's pinned to the bottom of the window makes way for it (--strip in style.css), whatever height its words come to
  if(window.ResizeObserver)new ResizeObserver(()=>document.documentElement.style.setProperty('--strip',$('space').offsetHeight+'px')).observe($('space'));
  $('spX').onclick=()=>{const n=notice(S);away=n?n.kind:'';draw()};
}
function draw(){
  const n=notice(S),el=$('space');
  if(!n){el.hidden=true;away='';$('spT').textContent='';return}
  if(n.kind!==away)away='';                                 // (put away, but something else is wrong now)
  el.hidden=!!away;el.className=n.tone+(n.kind==='low'?' low':'');
  el.setAttribute('role',n.tone==='red'?'alert':'status');$('spMark').textContent=n.tone==='red'?'✕':'!';
  if($('spT').textContent!==n.text)$('spT').textContent=n.text;                                    // (said once by a screen reader)
  $('spCopy').hidden=!n.copy;$('spX').hidden=!n.close;
}
// The open file and a card beside it save on their own, so either can fail: what: the card's name ('' for the open file). The strip
// has room for one, so the worse of the two: text that isn't kept, then a full disk, then the open file.
const broken=new Map();
function worst(){S.save=[...broken.values()].sort((a,b)=>a.kept-b.kept||b.full-a.full||!!a.what-!!b.what)[0]||null}
export function saveBroke(e,kept,what=''){
  broken.set(what?'card':'file',{msg:(e&&e.message)||String(e),full:isFull(e),kept:!!kept,what});worst();draw();if(S.save.full)look();
}
export function saveWorks(what=''){if(!broken.delete(what?'card':'file'))return;worst();draw();look()}
export function backupBroke(e){S.backup={msg:(e&&e.message)||String(e),full:isFull(e)};draw()}
export function backupWorks(){if(!S.backup)return;S.backup=null;draw();H.said('Backups are working again.')}
// How much room there is where the Binder is. Unknown (a folder a browser was given, an unusual drive) says nothing.
export async function look(){
  const p=H&&H.where();if(!p||looking)return;
  looking=true;
  try{
    S.free=await H.freeSpace(p).catch(()=>null);draw();
    if(S.backup)await H.retryBackup().catch(()=>{});        // (its next turn may be half an hour away)
  }finally{looking=false}
}
export function spaceTick(){if(++ticks>=AGAIN||notice(S)){ticks=0;look()}}
