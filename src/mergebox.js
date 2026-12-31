// The merge panel: the places two versions both changed, one after another, each with Mine, Theirs or Both. Everything else is
// already merged by the time it opens (merge.js); nothing is written until every place has a choice and Merge is pressed.
import {esc} from './html.js';
import {wordDiff} from './diff.js';

const $=id=>document.getElementById(id);
let done=null;

// a's text, with the words that aren't in b marked (sign: which side of the comparison a is)
function words(a,b,sign){
  const x=a.join('\n').trim(),y=b.join('\n').trim();
  if(!y||x.length>4000||y.length>4000)return esc(x);          // (all of it is different, or too much to be worth marking)
  const w=sign==='-'?wordDiff(x,y):wordDiff(y,x);
  return w.filter(o=>o.t==='='||o.t===sign).map(o=>o.t===sign?'<mark>'+esc(o.text)+'</mark>':esc(o.text)).join('');
}
const empty=l=>!l.some(x=>x.trim());

// o: {title, intro, clashes, mine, theirs (what the sides are called), whole (offer choosing one whole version)}
// Resolves to the choices in order ('mine', 'theirs', 'both'), 'whole', or null (canceled)
export function askClashes(o){
  return new Promise(res=>{
    $('mgH').textContent=o.title;$('mgM').textContent=o.intro;$('mgWhole').hidden=!o.whole;
    const n=o.clashes.length;
    $('mgList').innerHTML=o.clashes.map((c,i)=>{
      const opt=(v,name,html,cls)=>'<label class="mgo '+cls+'"><input type="radio" name="mg'+i+'" value="'+v+'"><span><b>'+esc(name)+'</b>'+html+'</span></label>';
      const side=(l,other,sign)=>empty(l)?'<i>'+(c.field?'Empty':'Removed or moved')+'</i>':'<pre>'+words(l,other,sign)+'</pre>';
      return '<fieldset><legend>'+(n>1?(i+1)+' of '+n+' · ':'')+esc(c.where||'The beginning')+(c.field?' · '+esc(c.field):'')+'</legend>'
        +opt('mine',o.mine,side(c.mine,c.theirs,'+'),'a')+opt('theirs',o.theirs,side(c.theirs,c.mine,'-'),'b')
        +(c.field||empty(c.mine)||empty(c.theirs)?'':opt('both','Both','<i>'+esc(o.mine)+' first, then '+esc(o.theirs.charAt(0).toLowerCase()+o.theirs.slice(1))+'</i>','c'))+'</fieldset>';
    }).join('');
    $('mgList').scrollTop=0;count(n);
    $('mgList').onchange=()=>count(n);
    const end=v=>{$('mgd').hidden=true;$('mgList').innerHTML='';document.removeEventListener('keydown',key);const d=done;done=null;if(d)d(v)};
    const key=e=>{if(e.key==='Escape'&&!$('mgd').hidden)end(null)};
    $('mgX').onclick=()=>end(null);$('mgWhole').onclick=()=>end('whole');$('mgOk').onclick=()=>{const p=picks(n);if(p.every(Boolean))end(p)};
    // (a tap beside the panel doesn't close it, as it does others: the choices made so far would go with it)
    document.addEventListener('keydown',key);
    done=res;$('mgd').hidden=false;
  });
}
const picks=n=>[...Array(n).keys()].map(i=>{const r=$('mgList').querySelector('input[name="mg'+i+'"]:checked');return r&&r.value});
function count(n){const left=picks(n).filter(p=>!p).length;$('mgOk').disabled=left>0;$('mgOk').textContent=left?left+' to choose':'Merge'}
