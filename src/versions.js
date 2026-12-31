// Two versions of one file: how they're shown side by side (Compare With a Backup, a file that changed outside InText, a sync
// service's conflict copy), and which file a copy is a copy of. main.js asks the questions and does the saving.
import {diffLines,hunks,stats,wordDiff} from './diff.js';
import {esc} from './html.js';

export const lf=t=>String(t).replace(/\r\n?/g,'\n');
// The same words, whatever each system ends its lines with
export const sameText=(a,b)=>a!=null&&b!=null&&lf(a)===lf(b);

// Names sync services give the copy they make when two versions clash: Dropbox and Nextcloud ("conflicted copy"), Syncthing
// (".sync-conflict-"), ownCloud ("_conflict-"), Resilio and others ("(conflict)", ".conflict")
export const CONFLICT=/conflicted copy|\.sync-conflict-\d|_conflict-\d{8}-\d|\(conflict(ed)?\)|\.conflict\b/i;
// Those, and the copies InText's own Keep both makes: "Pilot (my version 2026-12-31 01-30-00)", and "Maya (mine)" for a card
const COPY=/\s*\((?:[^()]|\([^()]*\))*conflicted copy(?:[^()]|\([^()]*\))*\)|\.sync-conflict-\d{8}-\d{6}(?:-\w+)?|_conflict-\d{8}-\d{6}|\s*\(conflict(?:ed)?\)|\.conflict\b|\s*\(my version \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\)(?: \d+)?|\s*\(mine\)(?: \d+)?/i;
// The name of the file a copy was made from, or null for a file that isn't one
export function originalName(name){
  const ext=(String(name).match(/\.[^.]+$/)||[''])[0],stem=name.slice(0,name.length-ext.length),was=stem.replace(COPY,'').trimEnd();
  return was&&was!==stem?was+ext:null;
}

// What changed from one text to another, as HTML: removed lines in red, added in green, the changed words marked inside an edited
// line, and long unchanged stretches folded away. {add, del, html}; html is '' when they're the same.
export function compareHtml(from,to){
  const ops=diffLines(lf(from).split('\n'),lf(to).split('\n')),st=stats(ops),html=[];
  if(!st.add&&!st.del)return {add:0,del:0,html:''};
  const h=hunks(ops,3),line=(cls,sign,inner)=>'<div class="cmpl'+cls+'"><i>'+sign+'</i><span>'+inner+'</span></div>';
  const words=(w,mark,drop)=>w.filter(x=>x.t!==drop).map(x=>x.t===mark?'<mark>'+esc(x.text)+'</mark>':esc(x.text)).join('');
  for(let k=0;k<h.length;k++){
    const o=h[k];
    if(o.t==='skip'){html.push('<div class="cmpskip">⋯ '+o.n+' unchanged line'+(o.n===1?'':'s')+'</div>');continue}
    // a removed line right before an added one is shown as one edited line: the changed words are marked in each
    if(o.t==='-'&&h[k+1]&&h[k+1].t==='+'){
      const w=wordDiff(o.text,h[k+1].text);
      html.push(line(' del','−',words(w,'-','+')),line(' add','+',words(w,'+','-')));k++;continue;
    }
    html.push(line(o.t==='-'?' del':o.t==='+'?' add':'',o.t==='-'?'−':o.t==='+'?'+':'',esc(o.text)||'&nbsp;'));
  }
  return {add:st.add,del:st.del,html:html.join('')};
}
