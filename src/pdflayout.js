// A screenplay PDF's pages back into Fountain. The text comes from pdfread.js (InText's own reader) or from PDF.js, as pieces
// of text with where they sit; this works out the screenplay from the layout.
//
// Every screenplay is laid out on the same plan, measured from the left margin: action and scene headings at the margin,
// dialogue about an inch in, parentheticals about an inch and a half, character names about two, transitions far right.
// Apps differ by a few tenths, and A4 pages move everything, so the margin is found from the file itself (where most lines
// start) and the rest is measured from it. Page furniture goes: page numbers, (MORE), CONTINUED, and a speech split across
// a page is joined again. A first page with no scene on it is the title page.
import {parasToFountain,emph,SCENE} from './convert.js';

const IN=72;                                                          // points to the inch
const NUM=/^\d+[A-Z]{0,3}\.?$/;                                         // a scene number: 12, 12A, 12.
const MORE=/^\(\s*(MORE|CONTINUED)\s*\)$/i,CONTINUED=/^(\(?\s*CONTINUED\s*\)?:?)(\s*\(\d+\))?$/i,CONTD=/\s*\(\s*CONT['’]?D\s*\)\s*$/i;
const caps=t=>t===t.toUpperCase()&&/\p{Lu}/u.test(t);
const median=a=>{if(!a.length)return 0;const b=a.slice().sort((x,y)=>x-y);return b[b.length>>1]};
const mostCommon=a=>{const m=new Map();a.forEach(v=>m.set(v,(m.get(v)||0)+1));let best=0,bv=0;m.forEach((n,v)=>{if(n>best){best=n;bv=v}});return bv};

// Pieces of text into lines, and each line into segments where there's a wide gap (a scene number beside its heading, the
// two columns of dual dialogue). Each segment keeps its runs of bold and italic.
function linesOf(page,cw0){
  const its=[];
  for(const it of page.items){
    const s=it.s.replace(/[\u0000-\u001f]/g,'');if(!s.trim())continue;
    const cw=it.w&&s.length?it.w/s.length:cw0,lead=s.length-s.trimStart().length,trail=s.length-s.trimEnd().length;
    its.push({...it,s:s.trim(),x:it.x+lead*cw,w:Math.max(0,(it.w||s.length*cw)-(lead+trail)*cw),cw});
  }
  its.sort((a,b)=>b.y-a.y||a.x-b.x);
  const lines=[];
  for(const it of its){
    const l=lines.find(l=>Math.abs(l.y-it.y)<=Math.max(2,.3*it.size));
    if(l)l.items.push(it);else lines.push({y:it.y,size:it.size,items:[it]});
  }
  for(const l of lines){
    l.items.sort((a,b)=>a.x-b.x);const segs=[];let seg=null;
    for(const it of l.items){
      const gap=seg?it.x-seg.end:0,cw=it.cw||cw0;
      if(!seg||gap>1.8*cw){seg={x:it.x,end:it.x+it.w,runs:[]};segs.push(seg)}
      else if(gap>.25*cw)add(seg.runs,' ',it);
      add(seg.runs,it.s,it);seg.end=Math.max(seg.end,it.x+it.w);
    }
    segs.forEach(s=>{s.text=s.runs.map(r=>r.t).join('')});
    l.segs=segs;
  }
  return lines.sort((a,b)=>b.y-a.y);
}
function add(runs,t,it){const last=runs[runs.length-1];if(last&&last.b===!!it.b&&last.i===!!it.i)last.t+=t;else runs.push({t,b:!!it.b,i:!!it.i})}
const runsText=runs=>runs.map(r=>r.b||r.i?emph(r.t,(r.b?'bold ':'')+(r.i?'italic':'')):r.t).join('');

// pages: [{w,h,items:[{x,y,s,w,size,b,i}]}] -> Fountain text
export function pdfToFountain(pages){
  const cws=[];pages.forEach(p=>p.items.forEach(it=>{const t=it.s.trim();if(t.length>=4&&it.w)cws.push(it.w/it.s.length)}));
  const cw0=median(cws)||7.2;
  let all=pages.map((p,i)=>({p,i,lines:linesOf(p,cw0)}));
  // page furniture: the header and footer bands, and (MORE) / CONTINUED wherever they are
  for(const pg of all){
    const h=pg.p.h;
    pg.lines=pg.lines.filter(l=>{
      const t=l.segs.map(s=>s.text).join(' ').trim();
      if(l.y>h-.78*IN||l.y<.6*IN)return false;
      if(MORE.test(t)){pg.more=true;return false}
      if(CONTINUED.test(t))return false;
      return true;
    });
  }
  // the title page: a first page with no scene heading on it, when more pages follow
  let meta={};
  if(all.length>1&&all[0].lines.length&&all[0].lines.length<=30&&!all[0].lines.some(l=>SCENE.test(l.segs.map(s=>s.text).join(' ').replace(/^\d+[A-Z]{0,3}\.?\s+/,'')))){
    meta=titleOf(all[0]);all=all.slice(1);
  }
  const body=[];all.forEach(pg=>pg.lines.forEach((l,k)=>body.push({...l,page:pg.i,first:k===0,last:k===pg.lines.length-1,more:pg.more&&k===pg.lines.length-1,w:pg.p.w})));
  if(!body.length)return parasToFountain([],meta);
  // the margin: the leftmost place where a good share of lines start (a scene number in the margin doesn't count)
  const starts=body.map(l=>Math.round((l.segs.length>1&&NUM.test(l.segs[0].text)?l.segs[1]:l.segs[0]).x));
  const counts=new Map();starts.forEach(x=>counts.set(x,(counts.get(x)||0)+1));
  const need=Math.max(2,body.length*.05),base=[...counts.keys()].sort((a,b)=>a-b).find(x=>counts.get(x)>=need)??Math.min(...starts);
  // the line height: the usual distance from one line to the next
  const dys=[];for(let i=1;i<body.length;i++)if(body[i].page===body[i-1].page){const d=Math.round((body[i-1].y-body[i].y)*2)/2;if(d>0)dys.push(d)}
  const lh=Math.min(mostCommon(dys)||12,median(dys.filter(d=>d>0))||12)||12;
  const right=median(body.filter(l=>Math.round(l.segs[0].x)===base).map(l=>l.segs[l.segs.length-1].end).sort((a,b)=>b-a).slice(0,Math.max(3,body.length>>3)))||base+6*IN;
  const mid=(base+right)/2;

  // the usual place character names start (the most common start among lines in capitals followed by dialogue)
  const cueInd=(mostCommon(body.filter((l,k)=>caps(l.segs[0].text)&&body[k+1]&&body[k+1].page===l.page&&(l.y-body[k+1].y)/lh<=1.3&&(body[k+1].segs[0].x-base)/IN>=.4&&(body[k+1].segs[0].x-base)/IN<2.2&&(l.segs[0].x-base)/IN>=1.5).map(l=>Math.round(l.segs[0].x)))-base)/IN;
  // how far right action and dialogue reach, at most: a line ending well short of that ended on purpose
  // (from the bulk of the lines, the 95th percentile, so one line that ran over doesn't stretch it)
  const ends={dia:[],par:[]};
  body.forEach(l=>{const ind=(l.segs[0].x-base)/IN,e=l.segs[l.segs.length-1].end;if(l.segs.length===1&&ind>=.4&&ind<1.1)ends.dia.push(e);if(l.segs.length===1&&ind>=1.1&&ind<1.9)ends.par.push(e)});
  const p95=a=>{if(!a.length)return 0;a.sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor(a.length*.95))]};
  const widest={action:right,dia:p95(ends.dia)||base+4.5*IN,par:0};widest.par=p95(ends.par)||widest.dia;
  const paras=[];let cur=null,inDia=false,openPar=false,lastCue=null,speaker=null,tail=null;   // tail: the paragraph's last line so far
  const push=p=>{paras.push(p);cur=p;return p};
  for(let i=0;i<body.length;i++){
    const l=body[i],prev=body[i-1],next=body[i+1];
    let segs=l.segs.slice(),num='';
    // a scene number in the left margin (and its copy on the right)
    if(segs.length>1&&NUM.test(segs[0].text)&&segs[0].x<base-2){num=segs[0].text.replace(/\.$/,'');segs.shift();if(segs.length>1&&segs[segs.length-1].text.replace(/\.$/,'')===num)segs.pop()}
    else if(segs.length>1&&NUM.test(segs[segs.length-1].text)&&SCENE.test(segs[0].text)){num=segs[segs.length-1].text.replace(/\.$/,'');segs.pop()}
    const gap=prev&&prev.page===l.page?(prev.y-l.y)/lh:null;          // in lines; null across a page break
    const x=segs[0].x,ind=(x-base)/IN,text=segs.map(s=>s.text).join(' ').trim(),runs=segs.flatMap((s,k)=>k?[{t:' ',b:false,i:false},...s.runs]:s.runs);
    // the next line's distance in lines; a name left at the foot of a page (by a word processor) has its speech at the top of the next
    const nextGap=next&&next.page===l.page?(l.y-next.y)/lh:next&&l.last&&next.first?1:null,nextInd=next?(next.segs[0].x-base)/IN:null;
    const bare=text.replace(/\s*\([^)]*\)\s*$/,'');
    const cueLike=caps(text.replace(CONTD,'').replace(/\s*\([^)]*\)\s*$/,''))&&text.length<=50&&!SCENE.test(text);
    const sentence=/[!?,;]$|[^.]\.$/.test(bare)&&!/\.\s*\w\.$/.test(bare);   // ends like a sentence (not "O.S." or "JR.")
    // dual dialogue: two character names side by side, then two columns until the next blank line
    if(segs.length===2&&cueLike&&!sentence&&caps(segs[0].text)&&caps(segs[1].text)&&segs[1].x-segs[0].x>=2*IN&&!NUM.test(segs[1].text)){
      const split=(segs[0].x+segs[1].x)/2,cols=[[segs[0]],[segs[1]]].map(c=>[{text:c[0].text,runs:c[0].runs,x:c[0].x}]);
      let j=i+1;
      for(;j<body.length&&body[j].page===l.page&&(body[j-1].y-body[j].y)/lh<=1.3;j++)
        body[j].segs.forEach(s=>cols[s.x<split?0:1].push({text:s.text,runs:s.runs,x:s.x}));
      cols.forEach((c,k)=>{
        push({type:'char',dual:k+1,text:c[0].text});let p=null;
        c.slice(1).forEach(s=>{
          const par=/^\(/.test(s.text)||(p&&p.type==='par'&&!/\)$/.test(p.text));
          if(p&&(p.type==='par')===par&&!(par&&/^\(/.test(s.text)&&/\)$/.test(p.text)))p.text+=' '+runsText(s.runs);
          else p=push({type:par?'par':'dia',dual:k+1,text:runsText(s.runs)});
        });
      });
      i=j-1;inDia=false;openPar=false;cur=null;lastCue=null;continue;
    }
    // a speech split over a page: (MORE) at the foot, the name again with (CONT'D) at the head; it's one speech
    if(l.first&&cueLike&&prev&&prev.more&&lastCue&&text.replace(CONTD,'').trim()===lastCue&&cur&&(cur.type==='dia'||cur.type==='par'))continue;
    // the same paragraph: the next line down; over a page break, only if the sentence runs on. (A paragraph an app split at
    // the end of a sentence comes back as two, which is harmless; joining two paragraphs into one wouldn't be.)
    const sameBlock=gap!=null?gap<=1.3:!!(prev&&!/[.!?:"”)]$/.test(cur&&cur.text||'.'));
    let type;
    if(SCENE.test(text)&&ind<.4)type='scene';
    else if(caps(text)&&(ind>=3.4||(l.segs[l.segs.length-1].end>=right-IN*.3&&ind>=2.5&&/:$|TO\.?$|OUT\.?$|BLACK\.?$/.test(text))))type='tr';
    else if(inDia&&(openPar||/^\(/.test(text))&&ind>=1.1&&ind<2.2&&(sameBlock||l.first))type='par';
    else if(inDia&&ind>=.4&&ind<1.9&&(sameBlock||l.first))type='dia';
    // a name in capitals, about two inches in, with a line of dialogue (or a parenthetical) straight under it
    else if(cueLike&&ind>=1.5&&ind<3.4&&next&&nextGap!=null&&nextGap<=1.3&&nextInd>=.4&&nextInd<2.2&&(!sentence||Math.abs(ind-cueInd)<.15))type='char';
    else if(caps(text)&&Math.abs((x+segs[segs.length-1].end)/2-mid)<.25*IN&&ind>=.5)type='center';
    else type='action';
    // one paragraph: lines of the same kind with no blank line between them
    // A line that ended early, when the next line's first word would have fitted on it, ended because the writer started a
    // new line (or paragraph) there; a full one wrapped.
    const word=(text.match(/^\S+/)||[''])[0],fits=!!tail&&tail.segs[tail.segs.length-1].end+(word.length+1)*cw0<=(widest[type]||right)-cw0*.5;
    let joins=!!cur&&cur.type===type&&(type==='action'||type==='dia'||(type==='par'&&openPar));
    // over a page break: a speech goes on (it has no new name); action only if the sentence runs on and the line above was full
    if(joins)joins=gap!=null?gap<=1.3:type==='action'?!/[.!?:"”)]$/.test(cur.text)&&!fits:true;
    if(joins){
      const t=runsText(runs);
      // a wrapped line joins with a space, or none at a hyphen or a dash ("well-" / "known", "RICARDO" / "-GONZALEZ", "think—" / "and")
      cur.text+=fits?'\n'+t:(/\w-$|[—–]$/.test(cur.text)&&/^\w/.test(t))||(/\w$/.test(cur.text)&&/^-\w/.test(t))?t:' '+t;
    }
    else{
      let t=type==='scene'?text+(num?' #'+num+'#':''):type==='char'||type==='tr'||type==='center'?text:runsText(runs);
      // (CONT'D) where an app adds it by itself (the same character again in the same scene) is left for the app: InText's
      // own (CONT'D) option puts it back on export. One the writer typed anywhere else stays.
      if(type==='char'&&CONTD.test(t)&&t.replace(CONTD,'').trim()===speaker)t=t.replace(CONTD,'');
      push({type,dual:0,text:t});
    }
    tail=l;
    if(type==='scene')speaker=null;
    if(type==='char'){inDia=true;lastCue=text.replace(CONTD,'').trim();speaker=lastCue}
    else if(type==='par'){openPar=!/\)$/.test(cur.text)}
    else if(type!=='dia')inDia=false;
    if(type!=='par')openPar=false;
  }
  return parasToFountain(paras,meta);
}

// The title page: the centered block at the top is the title, the credit ("Written by") and the author; at the foot, what's
// on the left is the contact and what's on the right the draft date (or notes).
function titleOf(pg){
  // each segment on its own: the contact on the left and the date on the right often share a line
  const w=pg.p.w,h=pg.p.h,lines=pg.lines.flatMap(l=>l.segs.map(s=>({y:l.y,x:s.x,end:s.end,t:s.text.trim()}))).filter(l=>l.t);
  // an address, a phone number or an email is contact wherever it sits
  const contact=l=>/@|\b\d{3}[ .-]\d{3,4}\b|\(\d{3}\)|www\.|https?:|\.(com|net|org)\b/i.test(l.t);
  const top=lines.filter(l=>l.y>h*.38&&!contact(l)),foot=lines.filter(l=>l.y<=h*.38||contact(l)),meta={};
  const cr=top.findIndex(l=>/^((written|screenplay|teleplay|story)\s+)?by$/i.test(l.t)),inline=top.findIndex(l=>/^(written\s+)?by\s+\S/i.test(l.t));
  if(cr>0){meta.Title=top.slice(0,cr).map(l=>l.t).join('\n');meta.Credit=top[cr].t;meta.Author=(top[cr+1]||{}).t||'';const rest=top.slice(cr+2).map(l=>l.t);if(rest.length)meta.Source=rest.join('\n')}
  else if(inline>0){meta.Title=top.slice(0,inline).map(l=>l.t).join('\n');meta.Credit=/^written/i.test(top[inline].t)?'Written by':'by';meta.Author=top[inline].t.replace(/^(written\s+)?by\s+/i,'');const rest=top.slice(inline+1).map(l=>l.t);if(rest.length)meta.Source=rest.join('\n')}
  else if(top.length)meta.Title=top.map(l=>l.t).join('\n');
  const left=foot.filter(l=>(l.x+l.end)/2<w/2||contact(l)),rt=foot.filter(l=>!left.includes(l));
  if(left.length)meta.Contact=left.map(l=>l.t).join('\n');
  const date=rt.filter(l=>/\b(19|20)\d\d\b|draft|revis/i.test(l.t));
  if(date.length)meta['Draft date']=date.map(l=>l.t).join('\n');
  const notes=rt.filter(l=>!date.includes(l));if(notes.length)meta.Notes=notes.map(l=>l.t).join('\n');
  return meta;
}
