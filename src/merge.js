// Merging two versions of a file that grew from the same one: yours, theirs, and the version you both started from (the base).
// What only one side changed is taken as it is; what both changed in the same place is a clash, for the writer to decide.
// Pure functions: main.js finds the three texts, asks about the clashes (mergebox.js) and saves.
//
// The smallest thing that's ever merged is a paragraph or a speech, never a line. If one writer changes the direction under a
// character's name and another changes what the character says, both edits would fit together line by line, into a speech nobody
// wrote. So two changes in one block (lines with no blank line between them) are a clash. In a note, each list item and heading
// is a block of its own. Two new paragraphs in the same gap are a clash too: which comes first matters.
//
// Nothing here ever guesses that text should go: a line disappears only when one side removed it and the other left it alone.
import {diffLines} from './diff.js';
import {splitMeta,liftSubtitle,joinMeta} from './meta.js';
import {lf} from './versions.js';

// Two spaces on an otherwise empty line are Fountain's way of keeping a speech going: not a blank line
const blank=l=>l===undefined||(!l.trim()&&l.length<2);
const ITEM=/^\s*(?:[-*+]|\d+[.)])\s/,HEAD=/^#{1,6}\s/;
const joined=(a,b,note)=>!blank(a)&&!blank(b)&&!(note&&(ITEM.test(b)||HEAD.test(a)||HEAD.test(b)));

// What one side did, as stretches of the base replaced by other lines: {f, t, l} (f to t, not including t, became l)
export function edits(base,side){
  const out=[];let i=0,cur=null;
  for(const o of diffLines(base,side)){
    if(o.t==='='){if(cur)out.push(cur);cur=null;i++;continue}
    cur=cur||{f:i,t:i,l:[]};
    if(o.t==='-')cur.t=++i;else cur.l.push(o.text);
  }
  if(cur)out.push(cur);
  return out;
}
// The part of the base an edit touches: itself, and the rest of any block it reaches into. gap: a new paragraph on its own, and
// the run of blank lines it went into.
function reach(base,e,note){
  const J=(a,b)=>joined(a,b,note),first=e.l[0],last=e.l[e.l.length-1],above=base[e.f-1],below=base[e.t];
  const up=e.f<e.t&&J(above,base[e.f])||J(above,e.l.length?first:below),down=e.f<e.t&&J(base[e.t-1],below)||J(e.l.length?last:above,below);
  let g0=e.f,g1=e.t;
  if(up){g0--;while(g0>0&&J(base[g0-1],base[g0]))g0--}
  if(down){g1++;while(g1<base.length&&J(base[g1-1],base[g1]))g1++}
  if(g0===g1){let a=g0;while(a>0&&blank(base[a-1]))a--;return {g0,g1,gap:a}}
  return {g0,g1};
}

const SCENE=/^\s*(?:(?:INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]|\.[^.\s])/i;
// {parts, clashes, mine, theirs}. parts: the merged lines in order, as arrays of lines and clashes; mine, theirs: how many
// places only that side changed. A clash: {mine, theirs (their lines there), where (the scene or heading above it)}
export function mergeLines(base,mine,theirs,note=false){
  const all=[];
  [mine,theirs].forEach((x,s)=>edits(base,x).forEach(e=>all.push(Object.assign({s},e,reach(base,e,note)))));
  all.sort((p,q)=>p.g0-q.g0||p.g1-q.g1||p.s-q.s);
  const groups=[];
  for(const e of all){
    const g=groups[groups.length-1];
    if(g&&(e.g0<g.t||(e.gap!==undefined&&g.gap===e.gap))){g.t=Math.max(g.t,e.g1);g.e.push(e);if(e.gap===undefined)g.gap=undefined}
    else groups.push({f:e.g0,t:e.g1,gap:e.gap,e:[e]});
  }
  const parts=[],clashes=[];let at=0,nm=0,nt=0;
  const as=(g,s)=>{const r=[];let p=g.f;for(const e of g.e.filter(e=>e.s===s).sort((a,b)=>a.f-b.f)){r.push(...base.slice(p,e.f),...e.l);p=e.t}return r.concat(base.slice(p,g.t))};
  for(const g of groups){
    parts.push(base.slice(at,g.f));at=g.t;
    const m=g.e.some(e=>!e.s),t=g.e.some(e=>e.s),a=as(g,0),b=as(g,1);
    if(m&&t&&a.join('\n')!==b.join('\n')){
      let k=g.f;while(k>=0&&!(note?HEAD:SCENE).test(base[k]||''))k--;
      const c={mine:a,theirs:b,where:k<0?'':base[k].trim().replace(note?/^#+\s*/:/^\./,'')};clashes.push(c);parts.push(c);
    }else{parts.push(m?a:b);if(!t)nm++;else if(!m)nt++}
  }
  parts.push(base.slice(at));
  return {parts,clashes,mine:nm,theirs:nt};
}
// A clash settled: 'mine', 'theirs' or 'both' (yours, then theirs)
function settled(c,pick){
  if(pick==='mine')return c.mine;
  if(pick==='theirs')return c.theirs;
  const a=c.mine,b=c.theirs;
  return a.length&&b.length&&!blank(a[a.length-1])&&!blank(b[0])?[...a,'',...b]:[...a,...b];
}

// Three values of one thing: what a merge makes of it, or undefined for a clash
const three=(b,m,t,same=(x,y)=>x===y)=>same(m,t)||same(t,b)?{v:m}:same(m,b)?{v:t}:null;

// Two versions of a whole file, title page and all. base, mine, theirs: the texts; note: it isn't a screenplay.
// {clashes, mine, theirs, text(picks)}: picks has one choice for each clash, in order. The title page goes field by field;
// the draft date is InText's own stamp, so two of them never clash.
export function mergeTexts(base,mine,theirs,note=false){
  const all=[base,mine,theirs].map(lf);
  if(note){
    const r=mergeLines(...all.map(x=>x.split('\n')),true);
    return {clashes:r.clashes,mine:r.mine,theirs:r.theirs,text:(p=[])=>join(r,p)};
  }
  const S=all.map(splitMeta),M=S.map(s=>liftSubtitle(s.meta)),r=mergeLines(...S.map(s=>s.body.split('\n')));
  const low=M.map(m=>new Map(Object.keys(m).map(k=>[k.toLowerCase(),k]))),val=(i,k)=>low[i].has(k)?String(M[i][low[i].get(k)]||'').trim():'';
  const fields=new Map(),clashes=[];let nm=0,nt=0,prev=null;
  Object.keys(M[1]).forEach(k=>fields.set(k.toLowerCase(),k));
  // a field only they have goes after the field it follows on their title page
  for(const k of Object.keys(M[2])){
    const l=k.toLowerCase();
    if(!fields.has(l)){const list=[...fields],i=prev===null?0:list.findIndex(x=>x[0]===prev)+1;list.splice(i,0,[l,k]);fields.clear();list.forEach(x=>fields.set(...x))}
    prev=l;
  }
  const out=[...fields].map(([l,k])=>{
    const b=val(0,l),m=val(1,l),t=val(2,l);
    if(l==='draft date')return [k,m||t];
    const w=three(b,m,t);
    if(w){if(m!==t){if(m!==b)nm++;else nt++}return [k,w.v]}
    const c={mine:m?m.split('\n'):[],theirs:t?t.split('\n'):[],where:'Title page',field:k};clashes.push(c);return [k,c];
  });
  return {clashes:clashes.concat(r.clashes),mine:nm+r.mine,theirs:nt+r.theirs,text:(p=[])=>{
    const meta={};let i=0;out.forEach(([k,v])=>{meta[k]=typeof v==='string'?v:(p[i++]==='theirs'?v.theirs:v.mine).join('\n')});
    const body=join(r,p.slice(clashes.length));
    // (nothing on it at all: no title page)
    return joinMeta(meta,body,S[1].blocks.concat(S[2].blocks),S[1].orig&&Object.assign({},S[1].orig,{meta:M[1]===S[1].meta?S[1].orig.meta:{}}));
  }};
}
function join(r,picks){let i=0;return r.parts.flatMap(p=>Array.isArray(p)?p:settled(p,picks[i++])).join('\n')}

// ---- What's kept beside the text ----
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Three versions of a list of settings (roles, picture widths): each entry taken from the side that changed it; both did, yours.
export function mergeKeys(base,mine,theirs){
  base=plain(base)?base:{};mine=plain(mine)?mine:{};theirs=plain(theirs)?theirs:{};
  const out={};
  for(const k of new Set([...Object.keys(mine),...Object.keys(theirs)])){
    const b=base[k],m=mine[k],t=theirs[k],w=three(b,m,t,eq),v=w?w.v:plain(m)&&plain(t)?mergeKeys(b,m,t):m;
    if(v!==undefined)out[k]=v;
  }
  return out;
}

// Where a stretch of one text is in another: its line is followed through the changes, then its words are looked for from there
function finder(from,to){
  if(from===to)return m=>m;
  const a=from.split('\n'),starts=[],to0=[];let p=0;for(const l of a){starts.push(p);p+=l.length+1}
  p=0;for(const l of to.split('\n')){to0.push(p);p+=l.length+1}
  const map=[];let i=0,j=0;const del=[],add=[];
  // lines replaced by as many others are the same lines, edited
  const pair=()=>{del.forEach((d,k)=>{map[d]=add.length===del.length?add[k]:-1-Math.min(j,to0.length-1)});del.length=add.length=0};
  for(const o of diffLines(a,to.split('\n'))){if(o.t==='-')del.push(i++);else if(o.t==='+')add.push(j++);else{pair();map[i++]=j++}}
  pair();
  return m=>{
    let lo=0,hi=starts.length-1;while(lo<hi){const k=(lo+hi+1)>>1;if(starts[k]<=m.from)lo=k;else hi=k-1}
    const k=map[lo],near=k>=0?to0[k]+m.from-starts[lo]:to0[-1-k];
    if(k>=0&&to.startsWith(m.text,near))return Object.assign({},m,{from:near,to:near+m.text.length});
    if(m.text.length<3)return null;                             // (too short to be sure of)
    const x=to.indexOf(m.text,near),y=to.lastIndexOf(m.text,near),at=x<0?y:y<0||x-near<near-y?x:y;
    return at<0?null:Object.assign({},m,{from:at,to:at+m.text.length});
  };
}
// Fonts, text sizes or text colors (key) of three versions, for the merged text. Each side: {body, marks: [{from,to,text,[key]}]}.
// A mark either side added is there; one either side took off is gone; two different ones on the same words, yours.
export function mergeMarks(key,base,mine,theirs,body){
  const id=m=>m.from+':'+m.to+':'+m[key],place=s=>{const f=finder(s.body,body);return (s.marks||[]).filter(m=>m&&typeof m.text==='string'&&m.text&&m.to>m.from).map(f).filter(Boolean)};
  const B=new Set(place(base).map(id)),M=place(mine),T=place(theirs),has=new Set(T.map(id));
  const out=M.filter(m=>!B.has(id(m))||has.has(id(m)));
  for(const t of T)if(!B.has(id(t))&&!out.some(m=>m.from<t.to&&m.to>t.from))out.push(t);
  return out.sort((a,b)=>a.from-b.from);
}

// ---- A conflict copy's starting point ----
// A copy a sync service made doesn't say what it grew from, but Backups may have it. backups: the original's, newest first.
// The right one is the newest from before the two went separate ways. One from after that holds one side's changes already, and
// against it the other side would seem to undo them, back to words an older backup has: that's how it's told apart, and why a
// backup with nothing older to check it by isn't used. Returns its index, or -1.
export function commonBackup(backups,a,b,note=false){
  const body=t=>note?lf(t):splitMeta(lf(t)).body,L=backups.map(body),sides=[body(a),body(b)].map(t=>t.split('\n'));
  const wrap=t=>'\n'+t+'\n';
  for(let i=0;i<L.length;i++){
    const older=[...new Set(L.slice(i+1))].filter(t=>t!==L[i]);if(!older.length)return -1;
    const base=L[i].split('\n');
    const undoes=e=>{
      const now=e.l.filter(l=>!blank(l)).join('\n'),was=base.slice(e.f,e.t).filter(l=>!blank(l));
      return now?!wrap(L[i]).includes(wrap(now))&&older.some(t=>wrap(t).includes(wrap(now))):was.length>0&&older.some(t=>was.every(l=>!wrap(t).includes(wrap(l))));
    };
    if(!sides.some(s=>edits(base,s).some(undoes)))return i;
  }
  return -1;
}
// With no backup to go by: the lines the two share. What's in only one of them then counts as new there, so it's kept.
export const sharedLines=(a,b)=>diffLines(lf(a).split('\n'),lf(b).split('\n')).filter(o=>o.t==='=').map(o=>o.text).join('\n');
