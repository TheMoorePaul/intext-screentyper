// Converts other screenplay formats to Fountain text.
// parasToFountain is pure; the *ToFountain functions take an already-parsed XML/HTML document.
export const SCENE=/^(INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]/i;
// (CONT'D) after a character name, however it's typed: (CONT'D), (CONT’D), ( CONTD )
export const CONTD=/\s*\(\s*CONT['’]?D\s*\)\s*$/i;
const KIND={'scene heading':'scene',action:'action',general:'action',shot:'action',character:'char',parenthetical:'par',dialogue:'dia',transition:'tr'};
const lc=s=>(s||'').trim().toLowerCase();
const kids=n=>Array.from(n.children);

// paras: [{type:'scene'|'action'|'char'|'par'|'dia'|'lyric'|'tr'|'center'|'section'|'note'|'pb', text, dual:0|1|2}]
// ('pb' is a forced page break, ===; 'section' an act or sequence, #; 'note' a [[note]])
// Every format is first reduced to a list of typed paragraphs, then written as Fountain here. That keeps all the Fountain quirks in one place.
export function parasToFountain(paras,meta={}){
  // Fountain needs a blank line between elements, but never two in a row.
  const out=[],gap=()=>{if(out.length&&out[out.length-1]!=='')out.push('')};
  // a value of several lines goes under its key, each line indented, as Fountain's title page writes them
  Object.keys(meta).forEach(k=>{const v=(meta[k]||'').trim();if(!v)return;if(v.includes('\n')){out.push(k+':');v.split('\n').forEach(l=>out.push('    '+l.trim()))}else out.push(k+': '+v)});
  if(out.length)out.push('');
  paras.forEach(p=>{
    let t=(p.text||'').replace(/\r/g,'').trim();
    if(p.type==='pb'){gap();out.push('===');return}
    if(p.type==='section'&&t){gap();out.push('# '+t);return}
    if(p.type==='note'&&t){gap();out.push('[['+t.replace(/\]\]/g,'] ]')+']]');return}
    if(!t)return;
    if(p.type==='scene'){gap();out.push(SCENE.test(t)?t:'.'+t)}
    else if(p.type==='char'){gap();out.push((t!==t.toUpperCase()||/^[^A-Za-z0-9]/.test(t)?'@':'')+t+(p.dual===2?'^':''))}
    else if(p.type==='par')out.push(/^\(.*\)$/.test(t)?t:'('+t.replace(/^\(|\)$/g,'')+')');
    else if(p.type==='dia')out.push(t.split('\n').map(l=>l.trim()?l:'  ').join('\n'));
    else if(p.type==='lyric')out.push(t.split('\n').map(l=>'~'+l.trim()).join('\n'));
    else if(p.type==='tr'){gap();t=t.toUpperCase();out.push(/TO:$/.test(t)?t:'> '+t)}
    else if(p.type==='center'){gap();out.push('> '+t+' <')}
    else{gap();out.push(/^[.@!>~=#]/.test(t)||SCENE.test(t)||(t===t.toUpperCase()&&/[A-Z]/.test(t))?'!'+t:t)}
  });
  return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n';
}

// Final Draft stores bold/italic/underline as run styles; Fountain uses * ** _. Surrounding spaces stay outside the markers because Fountain emphasis can't start or end with a space.
export function emph(s,st){
  st=lc(st);if(!s.trim())return s;
  const w=(st.includes('bold')?'**':'')+(st.includes('italic')?'*':''),u=st.includes('underline')?'_':'',m=s.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return m[1]+u+w+m[2]+w+u+m[3];
}

// A title page's lines sorted out, the same way for every format that's read by layout (Final Draft, Word, PDF, text,
// Trelby). top: the lines under the title, in order, as {t: plain text, rich: with emphasis}; the line "Written by" (or "by",
// "Screenplay by" ...) is the credit, the next the author, and the ones after it are the source (rest:'Source') or, where
// the format doesn't place the corners apart (Word, Trelby), the contact (rest:'Contact'); "Written by Jane Doe" on one line
// is both. Without a credit, the first line is the title. corners: lines from the foot of the page, {t, right}: a date (or
// "draft", "revised") is the draft date, a copyright line the copyright, the rest the contact on the left and notes on the right.
const CREDIT=/^((written|screenplay|teleplay|story)\s+)?by$/i,CREDIT_INLINE=/^(written\s+)?by\s+\S/i;
const DATE=/\b(19|20)\d\d\b|\d{1,2}\/\d{1,2}\/\d{2,4}|draft|revis/i,COPY=/©|\(c\)|copyright/i;
export function titleMeta(top,corners=[],rest='Source'){
  const meta={},l=top.map(x=>x.t),title=n=>top.slice(0,n).map(x=>x.rich||x.t).join('\n');
  const i=l.findIndex(x=>CREDIT.test(x)),b=i<0?l.findIndex(x=>CREDIT_INLINE.test(x)):-1;
  if(i>0){meta.Title=title(i);meta.Credit=l[i];meta.Author=l[i+1]||'';if(l.length>i+2)meta[rest]=l.slice(i+2).join('\n')}
  else if(b>0){meta.Title=title(b);meta.Credit=/^written/i.test(l[b])?'Written by':'by';meta.Author=l[b].replace(/^(written\s+)?by\s+/i,'');if(l.length>b+1)meta[rest]=l.slice(b+1).join('\n')}
  else if(l.length){meta.Title=title(1);if(l.length>1)meta[rest]=l.slice(1).join('\n')}
  const date=corners.filter(c=>DATE.test(c.t)&&!/@/.test(c.t)),copy=corners.filter(c=>COPY.test(c.t)&&!date.includes(c));
  const left=corners.filter(c=>!c.right&&!date.includes(c)&&!copy.includes(c)),right=corners.filter(c=>c.right&&!date.includes(c)&&!copy.includes(c));
  const add=(k,v)=>{if(v.length)meta[k]=[meta[k],...v.map(c=>c.t)].filter(Boolean).join('\n')};
  add('Contact',left);add('Copyright',copy);add('Draft date',date);add('Notes',right);
  return meta;
}

// Final Draft (.fdx)
// Final Draft (.fdx) is XML. DualDialogue blocks hold two characters; the second is written with the ^ marker.
export function fdxToFountain(doc){
  const root=doc.documentElement,paras=[],meta={};
  const text=(p,styled)=>Array.from(p.getElementsByTagName('Text')).map(x=>styled?emph(x.textContent,x.getAttribute('Style')):x.textContent).join('');
  const add=(p,dual)=>{
    const t=KIND[lc(p.getAttribute('Type'))];if(!t)return;
    const center=t==='action'&&lc(p.getAttribute('Alignment'))==='center';
    // a forced page break before it, and the scene number Final Draft keeps as an attribute (#12A# in Fountain)
    if(lc(p.getAttribute('StartsNewPage'))==='yes'&&paras.length)paras.push({type:'pb'});
    const num=t==='scene'&&p.getAttribute('Number');
    paras.push({type:center?'center':t,dual,text:text(p,t==='action'||t==='dia'||t==='par')+(num?' #'+num.trim()+'#':'')});
  };
  const content=kids(root).find(n=>n.tagName==='Content');
  const dual=n=>{let c=0;kids(n).forEach(p=>{if(p.tagName!=='Paragraph')return;if(lc(p.getAttribute('Type'))==='character')c++;add(p,Math.min(Math.max(c,1),2))})};
  if(content)kids(content).forEach(n=>{
    // Final Draft wraps a DualDialogue in a paragraph of its own (no Type); some other apps put it straight in Content
    const dd=n.tagName==='Paragraph'&&kids(n).find(k=>k.tagName==='DualDialogue');
    if(dd)dual(dd);
    else if(n.tagName==='Paragraph')add(n,0);
    else if(n.tagName==='DualDialogue')dual(n);
  });
  const tp=root.getElementsByTagName('TitlePage')[0];
  if(tp){
    // Final Draft's title page: centered lines for the title, the credit and the author (and a source under them), and
    // left- or right-aligned lines at the foot for the contact, the draft date, a copyright line
    const ps=Array.from(tp.getElementsByTagName('Paragraph')).map(p=>({rich:text(p,true).trim(),t:text(p,false).trim(),al:p.getAttribute('Alignment')||'Left'})).filter(p=>p.t);
    Object.assign(meta,titleMeta(ps.filter(p=>p.al==='Center'),ps.filter(p=>p.al!=='Center').map(p=>({t:p.t,right:p.al==='Right'}))));
  }
  return parasToFountain(paras,meta);
}

// Open Screenplay Format (Fade In's document.xml, .osf)
// Open Screenplay Format (Fade In's document.xml) names each paragraph's style; unknown styles fall back to action.
export function osfToFountain(doc){
  return parasToFountain(Array.from(doc.getElementsByTagName('para')).map(p=>{
    const st=p.getElementsByTagName('style')[0];
    const tx=Array.from(p.getElementsByTagName('text')).map(x=>x.textContent).join('')||p.textContent;
    return {type:KIND[lc(st&&(st.getAttribute('basestyle')||st.getAttribute('name')))]||'action',dual:0,text:tx};
  }));
}

// Celtx script HTML
const CLS={sceneheading:'scene',action:'action',character:'char',dialog:'dia',dialogue:'dia',parenthetical:'par',transition:'tr',shot:'action',general:'action'};
// Celtx stores each element as <p class='...'>, so the class tells us the element type.
export function celtxHtmlToFountain(doc){
  const paras=[];
  doc.querySelectorAll('p').forEach(p=>{const t=CLS[(p.className||'').toLowerCase().trim().split(/\s+/)[0]];if(t)paras.push({type:t,dual:0,text:p.textContent})});
  return parasToFountain(paras);
}

// Word (.docx)
// A Word file is a zip of XML; word/document.xml holds the paragraphs (w:p) and word/styles.xml the styles they name. Screenplays
// come in three kinds: from a screenwriting app or template, with styles named for the elements ("Scene Heading", "Character" ...);
// typed with indents (character names far in, dialogue less, as on the page); and typed flat, one paragraph after another.
// The style names decide when there are any; otherwise where the text sits, and what it looks like, does.
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const STYLE=[[/scene|slug/,'scene'],[/char/,'char'],[/paren/,'par'],[/dialog/,'dia'],[/lyric/,'lyric'],[/trans/,'tr'],[/cent/,'center'],[/act|general|action|shot|descr/,'action']];
const TWIP=1440;                                                      // Word measures in twentieths of a point: 1440 to the inch
const on=el=>!!el&&!/^(0|false|off|none)$/i.test(el.getAttributeNS(W,'val')||'');
const wkid=(n,name)=>n&&Array.from(n.childNodes).find(c=>c.namespaceURI===W&&c.localName===name);
const wnum=(n,...names)=>{for(const k of names){const v=n&&n.getAttributeNS(W,k);if(v!=null&&v!=='')return parseInt(v,10)||0}return 0};
// what a paragraph style carries: its element (by name), its indent and alignment, whether it shows in capitals; followed
// through basedOn, since "Dialogue 2" may only change one thing of "Dialogue"
function wordStyles(doc){
  const by={},out={};
  if(doc)Array.from(doc.getElementsByTagNameNS(W,'style')).forEach(st=>{if(st.getAttributeNS(W,'type')==='paragraph')by[st.getAttributeNS(W,'styleId')]=st});
  const get=(id,seen=0)=>{
    if(out[id]||!by[id]||seen>10)return out[id]||{};
    const st=by[id],nm=lc((wkid(st,'name')||st).getAttributeNS(W,'val')||id),base=get((wkid(st,'basedOn')||st).getAttributeNS(W,'val'),seen+1);
    const pPr=wkid(st,'pPr'),rPr=wkid(st,'rPr'),ind=wkid(pPr,'ind'),jc=wkid(pPr,'jc'),caps=wkid(rPr,'caps');
    const hit=STYLE.find(([re])=>re.test(nm));
    return out[id]={type:hit?hit[1]:base.type,left:ind?wnum(ind,'left','start'):(base.left||0),jc:jc?jc.getAttributeNS(W,'val'):base.jc,caps:caps?on(caps):!!base.caps};
  };
  Object.keys(by).forEach(id=>get(id));
  return out;
}
export function docxToFountain(doc,stylesDoc){
  const styles=wordStyles(stylesDoc),body=doc.getElementsByTagNameNS(W,'body')[0];
  if(!body)throw new Error('no body');
  const ps=[];let after=false;                                          // a page break typed at the end of the paragraph before
  Array.from(body.getElementsByTagNameNS(W,'p')).forEach(p=>{
    // a text box's paragraphs (and the copy Word keeps for older readers) aren't part of the flow
    for(let a=p.parentNode;a&&a!==body;a=a.parentNode)if(a.localName==='txbxContent'||a.localName==='Fallback')return;
    const pPr=wkid(p,'pPr'),sid=(wkid(pPr,'pStyle')||{getAttributeNS:()=>''}).getAttributeNS(W,'val'),st=styles[sid]||{};
    const ind=wkid(pPr,'ind'),jc=wkid(pPr,'jc');
    let text='',plain='',brk=on(wkid(pPr,'pageBreakBefore'))||after;after=false;
    // a section ending with this paragraph starts the next one on a new page (as a title page ends), unless it's continuous
    const sp=wkid(pPr,'sectPr'),spType=sp&&wkid(sp,'type');if(sp&&!(spType&&/continuous/.test(spType.getAttributeNS(W,'val')||'')))after=true;
    // two speeches side by side: a table row of two cells, each starting with a character name (Word's dual dialogue)
    let dual=0;for(let a=p.parentNode;a&&a!==body;a=a.parentNode)if(a.localName==='tc'){
      const tr=a.parentNode,cells=Array.from(tr.childNodes).filter(c=>c.localName==='tc');
      const starts=cells.map(c=>{const fp=Array.from(c.childNodes).find(x=>x.localName==='p');const ps=fp&&wkid(wkid(fp,'pPr'),'pStyle');return ps&&(styles[ps.getAttributeNS(W,'val')]||{}).type})
      if(cells.length===2&&starts[0]==='char'&&starts[1]==='char')dual=cells.indexOf(a)+1;break;
    }
    Array.from(p.getElementsByTagNameNS(W,'r')).forEach(r=>{
      if(r.parentNode&&r.parentNode.localName==='del')return;                  // tracked deletions aren't the text
      const rPr=wkid(r,'rPr'),caps=st.caps||on(wkid(rPr,'caps')),style=[on(wkid(rPr,'b'))&&'bold',on(wkid(rPr,'i'))&&'italic',on(wkid(rPr,'u'))&&'underline'].filter(Boolean).join(' ');
      let run='';
      Array.from(r.childNodes).forEach(c=>{
        if(c.namespaceURI!==W)return;
        if(c.localName==='t')run+=c.textContent;
        else if(c.localName==='tab')run+='\t';
        // a page break before any text breaks before this paragraph; after some, before the next
        else if(c.localName==='br'||c.localName==='cr'){if(c.getAttributeNS(W,'type')==='page'){if((plain+run).trim())after=true;else brk=true}else run+='\n'}
        else if(c.localName==='noBreakHyphen')run+='-';
      });
      if(caps)run=run.toUpperCase();
      plain+=run;text+=style?emph(run,style):run;
    });
    // indent: the paragraph's own (or its style's), plus any tabs and spaces typed in front (half an inch a tab, Courier 12's
    // tenth of an inch a space)
    const lead=(plain.match(/^[\t ]*/)||[''])[0];
    const left=(ind?wnum(ind,'left','start'):(st.left||0))+(ind?wnum(ind,'firstLine'):0)+[...lead].reduce((n,c)=>n+(c==='\t'?TWIP/2:TWIP/10),0);
    ps.push({text:text.replace(/^[\t ]+/,'').replace(/[\t ]+$/,'').replace(/\t/g,' '),plain:plain.trim(),left,jc:(jc&&jc.getAttributeNS(W,'val'))||st.jc||'',type:st.type,brk,dual,
      // (a line with something at a right-hand tab stop: a title page's two corners side by side, as InText writes them)
      corners:(Array.from((wkid(pPr,'tabs')||{childNodes:[]}).childNodes).some(t=>t.localName==='tab'&&/^(right|end)$/.test(t.getAttributeNS(W,'val')||''))&&/^(.*\S)\s*\t\s*(\S.*)$/.exec(plain))||null});
  });
  if(!ps.some(p=>p.plain))throw new Error('empty');
  const meta=wordTitle(ps);                                            // (takes the title page's paragraphs out of ps)
  return parasToFountain(wordParas(ps),meta);
}
// A title page is what comes before the first page break, if that's before the first scene and short (sorted out by titleMeta:
// Word doesn't place the corners apart, so what follows the author is the contact).
function wordTitle(ps){
  const at=ps.findIndex(p=>p.brk),scene=ps.findIndex(p=>p.type==='scene'||SCENE.test(p.plain));
  if(at<=0||(scene>=0&&scene<at))return {};
  const page=ps.slice(0,at).filter(p=>p.plain).flatMap(p=>p.corners?[{plain:p.corners[1],text:p.corners[1],jc:''},{plain:p.corners[2],text:p.corners[2],jc:'right'}]:[p]);
  if(!page.length||page.length>15)return {};
  ps.splice(0,at);ps[0].brk=false;
  // set right (a draft date, notes) is told apart from the rest; the title keeps its bold and italic
  const right=page.filter(p=>/^(right|end)$/.test(p.jc));
  return titleMeta(page.filter(p=>!right.includes(p)).map(p=>({t:p.plain,rich:p.text})),right.map(p=>({t:p.plain,right:true})),'Contact');
}
function wordParas(ps){
  const styled=ps.filter(p=>p.type&&p.type!=='action').length>=3;            // enough element styles to trust them
  const indented=ps.filter(p=>p.plain&&p.left>=TWIP*0.7).length>=Math.max(2,ps.filter(p=>p.plain).length*0.1);
  const blanks=ps.some(p=>!p.plain);                                          // blank paragraphs between elements, as on a typewriter
  const caps=t=>t===t.toUpperCase()&&/\p{L}/u.test(t);
  // a character cue: in capitals, short, not a sentence, possibly with (V.O.) or (CONT'D)
  const cueText=t=>caps(t.replace(/\s*\([^)]*\)\s*$/,''))&&t.length<=45&&!/[.!?:,;]$/.test(t.replace(/\s*\([^)]*\)$/,''))&&!SCENE.test(t);
  const out=[];let inDia=false,speaker=null;
  ps.forEach((p,i)=>{
    if(p.brk&&out.length)out.push({type:'pb'});
    if(!p.plain){inDia=false;return}
    const t=p.plain,next=ps.slice(i+1).find(x=>x.plain),nextNear=ps[i+1]&&ps[i+1].plain;
    let type;
    if(p.forced)type=p.forced;                                              // (decided by the caller: dual dialogue in text)
    else if(styled&&p.type)type=p.type;
    else if(SCENE.test(t.replace(/^\d+[A-Z]{0,3}\.?\s+/,'')))type='scene';
    else if(/^(right|end)$/.test(p.jc)||(caps(t)&&/(TO:|FADE OUT\.?|FADE TO BLACK\.?)$/.test(t)))type='tr';
    // a speech: with blank lines between paragraphs, it runs to the next blank line, however it's indented (Celtx's text
    // export indents only the names); without them, it runs while the lines stay indented as dialogue
    else if(inDia&&/^\(.*\)$/.test(t)&&(blanks||!indented||p.left>=TWIP*0.7))type='par';
    else if(inDia&&(blanks||!indented||(p.left>=TWIP*0.7&&p.left<TWIP*1.9)))type='dia';
    // (in capitals at the names' indent, a name even if it ends with a period: "CHIEF GLOVER.")
    else if((cueText(t)||(indented&&p.left>=TWIP*1.9&&caps(t)&&t.length<=45))&&next&&!cueText(next.plain)&&!SCENE.test(next.plain)&&(!blanks||nextNear)&&(indented?p.left>=TWIP*1.9:true))type='char';
    else type=p.jc==='center'?'center':'action';
    // dialogue runs on to the next blank paragraph, or, without them, to where the indent goes back (or one paragraph, flat)
    if(type==='char'||type==='par')inDia=true;
    else if(type==='dia'||type==='lyric')inDia=blanks||indented||styled?true:!!(next&&/^\(.*\)$/.test(next.plain));   // (lyrics are sung dialogue)
    else inDia=false;
    let tx=type==='scene'||type==='char'||type==='tr'?t:p.text;
    // a scene number on either side of the heading ("12 INT. HOUSE - DAY 12", as Word templates print them): Fountain's #12#
    // (a heading styled as one counts even without INT./EXT.: "30 MONTAGE - VARIOUS 30")
    if(type==='scene'){const ok=h=>SCENE.test(h)||p.type==='scene'||p.forced==='scene';
      const m=tx.match(/^(\d+[A-Z]{0,3})\.?\s+(.*?)(?:\s+\1\.?)?$/);if(m&&ok(m[2]))tx=m[2]+' #'+m[1]+'#';else{const e=tx.match(/^(.*?)\s+(\d+[A-Z]{0,3})\.?$/);if(e&&ok(e[1]))tx=e[1]+' #'+e[2]+'#'}}
    // (CONT'D) where an app adds it by itself (the same character again in the same scene) is left for the app, as for a PDF:
    // InText's own (CONT'D) option puts it back on export
    if(type==='scene')speaker=null;
    if(type==='char'){const base=tx.replace(CONTD,'').trim();if(base!==tx&&base===speaker)tx=base;speaker=base}
    out.push({type,dual:p.dual||0,text:tx});
  });
  return out;
}

// Trelby (.trelby)
// Trelby's file is text: after its settings (lines starting #), each line of the screenplay begins with two characters, how
// the line ends and what element it's part of. An element runs to the line marked as its last. From Trelby's own description
// of its format (fileformat.txt); unknown marks are read as Trelby says to: a space, and action.
const TR_TYPE={'\\':'scene','.':'action','_':'char',':':'dia','(':'par','/':'tr','=':'shot','%':'note','@':'section'};
const TR_NAME={Scene:'scene',Action:'action',Character:'char',Dialogue:'dia',Parenthetical:'par',Transition:'tr',Shot:'shot',Note:'note','Act break':'section'};
const TR_JOIN={'>':' ','+':'  ','&':'','|':'\n','.':'\n'};
export function trelbyToFountain(src){
  const lines=src.replace(/^\uFEFF/,'').split('\n'),paras=[],meta={},titles=[];
  let cur=null,started=false,section=false;
  // Trelby keeps the text as typed and shows some elements in capitals; these are its defaults, and the file's settings say otherwise
  const caps={scene:true,char:true,tr:true,shot:true,section:true};
  for(const l of lines){
    // settings: "#Name value" lines, and (format 2 on) "#Begin-X" ... "#End-X" blocks of key:value lines
    if(!started&&section){
      const m=l.match(/^Element\/([^/]+)\/Export\/AllCaps:(True|False)/);if(m&&TR_NAME[m[1]])caps[TR_NAME[m[1]]]=m[2]==='True';
      if(l.startsWith('#End-'))section=false;continue;
    }
    if(!started&&l.startsWith('#Begin-')){section=true;continue}
    if(!started&&l.startsWith('#')){
      if(l.startsWith('#Start-Script')){started=true;continue}
      const m=l.match(/^#Title-String (.*)$/);
      if(m){const f=m[1].split(','),y=parseFloat(f[1])||0,size=parseFloat(f[2])||12;titles.push({y,size,text:f.slice(6).join(',').replace(/\\\\|\\n/g,x=>x==='\\n'?'\n':'\\')})}
      continue;
    }
    started=true;
    if(l.length<2)continue;
    const lb=l[0],tp=l[1],text=l.slice(2);
    if(!cur)cur={type:TR_TYPE[tp]||'action',dual:0,text:''};
    cur.text+=text+(TR_JOIN[lb]===undefined?' ':TR_JOIN[lb]);
    if(lb==='.'){paras.push(cur);cur=null}
  }
  if(cur)paras.push(cur);
  // the title page: Trelby places each string by hand, so the biggest is the title, "by" starts the credit, the rest is contact
  if(titles.length){
    titles.sort((a,b)=>a.y-b.y);
    const big=titles.reduce((a,b)=>b.size>a.size?b:a),lines=t=>t.text.split('\n').map(s=>s.trim()).filter(Boolean);
    Object.assign(meta,titleMeta([{t:lines(big).join(' ')},...titles.filter(t=>t!==big).flatMap(t=>lines(t).map(x=>({t:x})))],[],'Contact'));
  }
  if(!paras.length&&!titles.length)throw new Error('empty');
  // a shot is action in Fountain (in capitals, it's kept as action with !)
  return parasToFountain(paras.map(p=>({...p,type:p.type==='shot'?'action':p.type,text:caps[p.type]?p.text.replace(/\n$/,'').toUpperCase():p.text.replace(/\n$/,'')})),meta);
}

// Screenplay text laid out with spaces (Celtx's "Export to Text", and the plain-text exports of other apps): character names
// pushed in with spaces, dialogue too in most, transitions far right, page numbers and (MORE) on lines of their own. Read like
// a Word file typed with indents (wordParas), once the page furniture is gone and each wrapped paragraph is one again.
const SPACE=TWIP/10;                                                    // a space in 12-point Courier: a tenth of an inch
export function isIndentedScript(s){
  const ls=s.replace(/\r\n?/g,'\n').split('\n'),body=ls.filter(l=>l.trim());
  if(body.length<8)return false;
  const lead=l=>(l.match(/^[ \t]*/)[0]).replace(/\t/g,'        ').length;
  const cues=body.filter(l=>lead(l)>=15&&lead(l)<=40&&/^[^a-z]*[A-Z][^a-z]*$/.test(l.trim())&&l.trim().length<=40).length;
  const scenes=body.filter(l=>lead(l)<8&&/^(INT|EXT|EST|INT\.?\/EXT|I\/E)[. ]/i.test(l.trim())).length;
  return cues>=3&&(scenes>=1||cues>=8)&&body.filter(l=>lead(l)>=8).length>=body.length*.15;
}
export function indentedTextToFountain(src){
  // Pages (a form feed between them) are only the export's pagination: their breaks aren't kept, and the blank lines at the
  // head and foot of a page (around the page number) don't count. Where one page meets the next, the paragraph goes on if
  // the page ended with (MORE) (the name repeated with (CONT'D) at the top goes) or its last line was full; otherwise the
  // break is a blank line, as between paragraphs.
  // a row that's a character name: in capitals, short, pushed well in
  const cueRow=r=>r&&r.lead>=15&&/^[^a-z]*[A-Z][^a-z]*$/.test(r.tx)&&r.tx.length<=40;
  const pages=src.replace(/\r\n?/g,'\n').split('\f').map(pg=>{
    const mine=[];let more=false;
    pg.split('\n').forEach(l=>{
      const t=l.replace(/\t/g,'        '),tx=t.trim(),lead=t.length-t.trimStart().length;
      if(/^\d+\.?$/.test(tx)&&lead>=30)return;                            // a page number on its own
      if(/^\((MORE|CONTINUED)\)$/i.test(tx)){if(/MORE/i.test(tx))more=true;return}
      if(/^(\(?CONTINUED\)?:?)(\s*\(\d+\))?$/i.test(tx))return;
      mine.push({tx,lead,raw:t});
    });
    while(mine.length&&!mine[0].tx)mine.shift();
    while(mine.length&&!mine[mine.length-1].tx)mine.pop();
    return {rows:mine,more};
  });
  // a first page with no scene on it, when pages follow, is the title page
  let meta={};
  if(pages.length>1&&pages[0].rows.length&&!pages[0].rows.some(r=>SCENE.test(r.tx))){meta=textTitle(pages[0].rows);pages.shift()}
  // how wide each indent's lines run: a line that would have taken the next word didn't wrap, it ended. Taken from the bulk
  // of the lines (the 95th percentile), so one overlong line (a long hyphenated name no wrap could break) doesn't stretch it.
  const lens={},widest={};pages.forEach(p=>p.rows.forEach(r=>{if(r.tx)(lens[r.lead]=lens[r.lead]||[]).push(r.tx.length)}));
  Object.keys(lens).forEach(k=>{const a=lens[k].sort((x,y)=>x-y);widest[k]=a[Math.min(a.length-1,Math.floor(a.length*.95))]});
  const full=(a,b)=>!!(a&&b&&a.tx&&Math.abs(a.lead-b.lead)<=1&&a.tx.length+1+b.tx.split(/\s/)[0].length>(widest[a.lead]||0));
  // the text's own left edge: the leftmost indent a good share of the lines start at (dialogue can outnumber action, so not
  // simply the most common), measured past a scene number in the margin, which pushes everything in
  const lead0=r=>{const m=r.raw&&r.raw.match(/^(\s*)\d+[A-Z]{0,3}\.?\s{2,}(?=\S)/);return m?m[0].length:r.lead};
  const leads={};let n=0;pages.forEach(p=>p.rows.forEach(r=>{if(r.tx){const l=lead0(r);leads[l]=(leads[l]||0)+1;n++}}));
  const edge=+Object.keys(leads).map(Number).sort((a,b)=>a-b).find(k=>leads[k]>=Math.max(2,n*.05))||0,mid=edge+30;
  const rows=[];let lastCue='';
  pages.forEach((p,k)=>{
    let mine=p.rows;
    if(k&&rows.length&&mine.length){
      if(pages[k-1].more){if(cueRow(mine[0])&&mine[0].tx.replace(CONTD,'')===lastCue)mine=mine.slice(1)}
      // (a name or a parenthetical left at the foot of a page has its speech at the top of the next)
      // (and a speech whose last line on one page and first on the next are both pushed in as dialogue goes on)
      else{const a=rows[rows.length-1],b=mine[0],speechGoesOn=a.lead-edge>=8&&b.lead-edge>=8&&a.lead-edge<20&&b.lead-edge<20&&!cueRow(b);
        if(!full(a,b)&&!cueRow(a)&&!/^\(/.test(a.tx)&&!speechGoesOn)rows.push({tx:'',lead:0})}
    }
    mine.forEach(r=>{if(cueRow(r))lastCue=r.tx.replace(CONTD,'');rows.push(r)});
  });
  // the pieces of a row: text separated by three spaces or more (the two names of dual dialogue, a date beside the contact)
  const chunks=r=>[...(r.raw||'').matchAll(/\S(?:.*?\S)?(?=\s{3,}|\s*$)/g)].map(m=>({t:m[0],x:m.index}));
  const ps=[];
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(!r.tx){ps.push({text:'',plain:'',left:0,jc:''});continue}
    // dual dialogue: two names in capitals on one line, far apart; their speeches run side by side to the next blank line
    const ch=chunks(r);
    if(ch.length===2&&ch[0].x>edge&&ch[1].x-ch[0].x>=20&&ch.every(c=>/^[^a-z]*[A-Z][^a-z]*$/.test(c.t)&&c.t.length<=30&&!SCENE.test(c.t))&&rows[i+1]&&rows[i+1].tx){
      const split=(ch[0].x+ch[1].x)/2,cols=[[ch[0].t],[ch[1].t]];let j=i+1;
      for(;j<rows.length&&rows[j].tx;j++)chunks(rows[j]).forEach(c=>cols[c.x<split?0:1].push(c.t));
      cols.forEach((c,k)=>{
        ps.push({text:c[0],plain:c[0],left:0,jc:'',forced:'char',dual:k+1});
        let cur=null;
        c.slice(1).forEach(t=>{
          const par=/^\(/.test(t)||(cur&&cur.forced==='par'&&!/\)$/.test(cur.plain));
          if(cur&&(cur.forced==='par')===par&&!(par&&/^\(/.test(t)))cur.plain=cur.text=cur.plain+' '+t;
          else{cur={text:t,plain:t,left:0,jc:'',forced:par?'par':'dia',dual:k+1};ps.push(cur)}
        });
      });
      i=j-1;continue;
    }
    // text centered on the page, standing alone (a blank line above and below): centered, as "> THE END <"
    const alone=(!rows[i-1]||!rows[i-1].tx)&&(!rows[i+1]||!rows[i+1].tx);
    if(alone&&ch.length===1&&r.lead>edge+4&&Math.abs(r.lead+r.tx.length/2-mid)<=1&&!/:$/.test(r.tx)){ps.push({text:r.tx,plain:r.tx,left:r.lead*SPACE,jc:'center'});continue}
    let tx=r.tx;
    // in a speech (a name above, no blank line since), a line starting "(" starts a parenthetical, not a wrapped line
    let speech=false;for(let k=i-1;k>=0&&rows[k].tx;k--)if(cueRow(rows[k])){speech=true;break}
    // a wrapped paragraph: the next line at the same indent, whose first word wouldn't have fitted on this one
    // (joined with a space, or none after a hyphen: "RE-" / "ELECTION")
    const wraps=(t,n)=>!!(n&&n.tx&&full({tx:t,lead:r.lead},n)&&!(speech&&/^\(/.test(n.tx)));
    while(wraps(tx,rows[i+1])){tx+=(/\p{L}-$/u.test(tx)&&/^\p{L}/u.test(rows[i+1].tx)?'':' ')+rows[i+1].tx;i++}
    ps.push({text:tx,plain:tx,left:r.lead*SPACE,jc:r.lead>=45&&/:$|\.$/.test(tx)&&tx===tx.toUpperCase()?'right':''});
  }
  return parasToFountain(wordParas(ps),meta);
}
// A title page in text: the lines centered under the title (the first line) are the title, the credit ("Written by") and the
// author; in the bottom corners, what's on the left is the contact and what's on the right the draft date (or notes). Text
// separated by three spaces or more on one line is two pieces (the contact and the date often share the last line).
function textTitle(rows){
  const bits=[];
  rows.forEach(r=>{for(const m of r.raw.matchAll(/\S(?:.*?\S)?(?=\s{3,}|\s*$)/g))bits.push({t:m[0],x:m.index,mid:m.index+m[0].length/2})});
  if(!bits.length)return {};
  const mid=bits[0].mid,centered=b=>Math.abs(b.mid-mid)<=3&&b.x>=4;
  return titleMeta(bits.filter(centered),bits.filter(b=>!centered(b)).map(b=>({t:b.t,right:b.x>=mid})));
}

