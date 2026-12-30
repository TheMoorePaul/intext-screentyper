// The Today row under the Scenes tab's numbers: words written today, about how many pages that is, and a thin bar when there's a
// target. What counts is in today.js; this keeps the count, draws the row and offers its menu.
import {addEdit,countWords,dayOf,isTyped,pagesOf,readDay,wordsChanged} from './today.js';

const KEY='fountain:today',TARGET='fountain:todaytarget',SHOW='fountain:todayshow';
const $=id=>document.getElementById(id);
let H=null,waiting=[],timer=0;

const day=()=>readDay(H.storeJson(KEY,null));
// {n, unit: 'words' or 'pages'}, or null
function target(){const t=H.storeJson(TARGET,null);return t&&+t.n>0?{n:+t.n,unit:t.unit==='pages'?'pages':'words'}:null}
export const todayOn=()=>H.store(SHOW)!=='off';
export function setTodayOn(on){H.store(SHOW,on?'on':'off');drawToday()}

// h: {store, storeJson, ask, showCtx, stats()} (stats: the open screenplay's {items, pages}, or null in a note)
export function initToday(h){
  H=h;
  $('today').onclick=()=>{const r=$('today').getBoundingClientRect();menu(r.left,r.top)};
  $('today').addEventListener('contextmenu',e=>{e.preventDefault();menu(e.clientX,e.clientY)});
  // (two windows share the count: each adds its own edits to what's stored, and shows the other's)
  addEventListener('storage',e=>{if(e.key===KEY||e.key===TARGET||e.key===SHOW)drawToday()});
  addEventListener('pagehide',keep);
}
// Called for every edit to a screenplay. The counting is the edit's own lines, so it costs the same in a script of any length;
// storing waits for a pause.
export function todayEdit(tr){
  const d=wordsChanged(tr);if(!d)return;
  waiting.push([dayOf(),d,isTyped(tr)]);
  clearTimeout(timer);timer=setTimeout(()=>{keep();drawToday()},400);
}
function keep(){
  if(!waiting.length)return;
  let s=day();
  for(const [on,d,typed] of waiting)if(on===s.day)s=addEdit(s,d,typed);          // (typed just before midnight: yesterday's, let go)
  waiting=[];H.store(KEY,JSON.stringify(s));
}
const n1=(n,one,many)=>n.toLocaleString()+' '+(n===1?one:many);
export function drawToday(){
  const st=H.stats(),on=todayOn();
  $('tdS').textContent=on?'On':'Off';
  $('today').hidden=!on||!st||!H.showing();
  if($('today').hidden)return;
  const w=day().words,t=target(),pg=pagesOf(w,w?st.items.reduce((n,it)=>n+(/^(action|dia|par|char|scene|tr|center|lyric)$/.test(it.type)?countWords(it.text):0),0):0,st.pages);
  $('tdW').textContent=n1(w,'word','words')+(t&&t.unit==='words'?' of '+t.n.toLocaleString():'');
  $('tdP').textContent=t&&t.unit==='pages'?'≈ '+pg+' of '+n1(t.n,'page','pages'):pg?'≈ '+n1(pg,'page','pages'):'';
  $('tdBar').hidden=!t;
  if(t)$('tdBar').firstChild.style.width=Math.min(100,Math.round((t.unit==='words'?w:pg)/t.n*100))+'%';
}
function menu(x,y){
  const t=target(),items=[{header:'Today'},{label:t?'Change target…':'Set a target…',run:setTarget}];
  if(t)items.push({label:'Remove target',run:()=>{H.store(TARGET,'');drawToday()}});
  items.push({label:'Start today’s count over',run:()=>{waiting=[];H.store(KEY,'');drawToday()}},{sep:1},{label:'Hide Today',run:()=>{setTodayOn(false);H.said('Hidden. Settings › View shows it again.')}});
  H.showCtx(x,y,items);
}
async function setTarget(){
  const t=target(),r=await H.ask({title:'Target for a Day',message:'A thin line under Today fills as you write. Nothing happens if you don’t reach it.',input:true,value:t?String(t.n):'',ok:'Set',
    select:{label:'Counted in',value:t?t.unit:'words',options:[{value:'words',label:'Words'},{value:'pages',label:'Pages'}]}});
  if(!r)return;
  const n=Number(r.text.replace(/[\s,]/g,''));
  if(!(n>0&&n<=100000)){H.said('A target is a number, like 500.');return}
  H.store(TARGET,JSON.stringify({n:r.choice==='pages'?Math.round(n*10)/10||.1:Math.round(n)||1,unit:r.choice}));drawToday();
}
