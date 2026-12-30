// Today: a quiet count of what you've written today, in words and about how many pages. It's a number, not a judge: no streaks,
// no history, nothing said when a target is or isn't met. Kept on this device only, and forgotten the next day.
//
// What counts as written: words you type (or dictate, or accept from a suggestion). Deleting takes them away again, but never
// below nothing: cutting an old scene doesn't undo this morning's work. Moving text (cut and paste, dragging a scene, Undo) comes
// out even. Pasting something that wasn't cut from here today doesn't count, or opening InText with a paste would "write" a draft.

const WORD=/[\p{L}\p{N}]+(?:['’\-.][\p{L}\p{N}]+)*/gu;
export const countWords=t=>(String(t).match(WORD)||[]).length;

export const dayOf=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const n0=v=>Math.max(0,Math.floor(+v)||0);
// The day's count as it was stored, or a fresh one (another day, nothing yet, or something unreadable).
//   words: written today; cut: words taken out today and not put back yet, of which over were older than today
export function readDay(v,day=dayOf()){
  return v&&v.day===day?{day,words:n0(v.words),cut:n0(v.cut),over:Math.min(n0(v.over),n0(v.cut))}:{day,words:0,cut:0,over:0};
}
// One edit: d words more (or fewer), typed or not (a paste, a move, Undo and Redo aren't)
export function addEdit(s,d,typed){
  if(d<0){
    const mine=Math.min(s.words,-d);
    return {...s,words:s.words-mine,cut:s.cut-d,over:s.over-d-mine};
  }
  if(typed)return {...s,words:s.words+d};
  // put back: only as much as was taken out, the older words first (they were never today's)
  const back=Math.min(d,s.cut),old=Math.min(back,s.over);
  return {...s,words:s.words+back-old,cut:s.cut-back,over:s.over-old};
}

// How many words an edit added or took away (tr: a CodeMirror transaction). Whole lines are counted on both sides, so a word
// typed letter by letter counts once, and splitting a line in two counts nothing.
export function wordsChanged(tr){
  const o=tr.startState.doc,n=tr.newDoc,spans=[];
  tr.changes.iterChangedRanges((a,b,c,e)=>{
    const s=[o.lineAt(a).from,o.lineAt(b).to,n.lineAt(c).from,n.lineAt(e).to],last=spans[spans.length-1];
    // two changes on one line (before or after the edit) are one stretch, or that line's words would be counted twice
    if(last&&(s[0]<=last[1]||s[2]<=last[3])){last[1]=s[1];last[3]=s[3]}else spans.push(s);
  });
  return spans.reduce((d,[a,b,c,e])=>d+countWords(n.sliceString(c,e))-countWords(o.sliceString(a,b)),0);
}
// Whether the writer typed it: CodeMirror names each edit for what it was. An edit with no name is InText's own (a scene color,
// a reload), which is treated like a move: it can only put back.
export const isTyped=tr=>tr.isUserEvent('input')&&!tr.isUserEvent('input.paste')&&!tr.isUserEvent('input.drop')&&!tr.isUserEvent('input.replace');

// About how many pages that is: by this screenplay's own words to a page once it has a few pages, or a usual 180
export function pagesOf(words,scriptWords,scriptPages){
  const per=scriptPages>=3&&scriptWords>0?scriptWords/scriptPages:180;
  return Math.round(words/per*10)/10;
}
