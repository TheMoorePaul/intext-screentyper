// Everything Export makes: the panel with the preview (PDF, Email PDF, Sides, Word and text), Final Draft, where each file is
// saved, and Settings › Export, which every PDF starts from. The files themselves are written by pdf.js, docx.js, textexport.js
// and fdx.js, each loaded the first time it's needed; this is the screen in front of them.
//
// It was part of main.js, and reads what it needs from there through H, the object main.js hands to initExports: the open
// screenplay and where it lives (view, binder, fileRel ... always as they are now), and a few of main.js's own functions. That
// list is the whole connection between the two; nothing here changes main.js's state.
import {readFont} from './pdffont.js';
import {esc} from './html.js';
import {ask} from './ui.js';
import {getItems,getColorMarks} from './editor.js';
import {marks} from './parser.js';
import {COLORS} from './colors.js';
import {join,baseName,pickSavePath,saveAs,writeBytes,writeText} from './native.js';

var $=function(i){return document.getElementById(i)};
var H=null,pdfMod=null;
function loadPdf(){return H.loadPdf().then(function(m){return pdfMod=m})}
var pdfImgInfo={};                                          // the pictures as the PDF and its preview need them (main.js pdfImages)
var pdfFontInfo={fonts:{},data:{},missing:[]};              // and the custom fonts (main.js pdfFonts)

export function initExports(h){H=h;pdfOpts=pdfDefaults()}
export {pdfDefaults,openPdfDialog,exportFdx,fillExportDefaults};
export function exportPictures(){return pdfImgInfo}         // (scene lengths are measured with the pictures the last export read)

/* --- the export panel: PDF, Email PDF, Sides, Word and text --- */
// watermark: off until ticked; its text and opacity (10-15%) are remembered for the next export
// What every PDF starts with (Settings › Export), and the options of the PDF being made (the PDF panel starts from the defaults;
// its changes are for that PDF only)
// (in a Bible, its Export settings come on top: Bible Settings › Export, so every PDF from its Binders matches)
function pdfDefaults(){var d={contd:false,sceneNums:false,split:true,textColors:false,wm:false,wmText:'',wmOp:12};Object.assign(d,H.storeJson('fountain:pdf',{}));
  var bx=H.bible&&!H.loose&&H.bibleInfo&&H.bibleInfo.export;if(bx&&typeof bx==='object'){if(typeof bx.wmText==='string'&&bx.wmText.trim()){d.wm=true;d.wmText=bx.wmText}if(typeof bx.textColors==='boolean')d.textColors=bx.textColors}
  return d}
var pdfOpts=null;                                           // (set as InText starts, and again each time the panel opens)
// The preview is built from the same drawing instructions the PDF uses, drawn at real page size (612x792) and scaled to fit.
function renderPrev(){
  var box=$('pdfPrev');
  if(!pdfMod)return;                                        // the dialog loads the PDF writer before the first preview
  // Fit the page to the preview, less its own padding (it sits beside the options, or under them on a narrow screen), and no
  // bigger than 90% of real size.
  // When there's room, a whole page fits in view top to bottom too; on a short or stacked layout, width alone decides.
  var cs=getComputedStyle(box),padW=parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+4,padH=parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom)+4;
  var byW=(box.clientWidth-padW)/pdfMod.PAGE.W,byH=(box.clientHeight-padH)/pdfMod.PAGE.H;
  box.style.setProperty('--s',Math.max(.2,Math.min(.9,byW,byH>=.45?byH:byW)));
  box.innerHTML=pdfMod.renderPages(exportItems(),runOpts()).map(function(ops){
    return '<div class="pgw"><div class="pg">'+ops.map(function(o){
      var q=pdfMod.opPos(o);
      if(o.img){var inf=pdfImgInfo[o.img.name];return '<img src="'+esc(inf&&inf.url||'')+'" style="left:'+o.x.toFixed(1)+'px;top:'+q.top+'px;width:'+o.w.toFixed(1)+'px;height:'+o.h.toFixed(1)+'px">'}
      // Bold, italic and underline exactly as the PDF prints them
      return '<span style="left:'+q.x.toFixed(1)+'px;top:'+q.top+'px'+(q.z!==1?';font-size:'+(12*q.z).toFixed(1)+'px':'')+(q.ff?";font-family:'"+q.ff.replace(/['\"\\\\]/g,'')+"',var(--mono)":'')+(q.it?';font-style:italic':'')+(q.b?';font-weight:700':'')+(q.u?';text-decoration:underline':'')+(q.rgb?';color:rgb('+q.rgb.map(function(v){return Math.round(v*255)}).join(',')+')':'')+'">'+esc(q.t)+'</span>';
    }).join('')+wmPreview()+'</div></div>';
  }).join('');
}
// The page options plus the picture data prepared for this export
function runOpts(){return Object.assign({},pdfOpts,{images:pdfImgInfo,sizes:H.lineSizes(),fonts:pdfFontInfo.fonts,fontData:pdfFontInfo.data,watermark:wmChosen(),baseFont:pdfBase||null},
  pdfOpts.textColors?{colors:lineColors(),colorRGB:printColors()}:{})}
// Print Text Colors: each text color as ranges of its line's own text, as the parser gives it (the PDF prints that text: leading
// spaces and a force flag are not part of it), {item index: [{a, b, c}]}, c being the color's number (1-8, colors.js order).
function lineColors(){
  var out={},doc=H.view.state.doc,its=getItems(H.view.state);
  getColorMarks(H.view).forEach(function(m){
    var c=COLORS.indexOf(m.color)+1;if(!c)return;
    var a=doc.lineAt(m.from).number,b=doc.lineAt(Math.max(m.from,m.to-1)).number;
    for(var n=a;n<=b;n++){
      var L=doc.line(n),it=its[n-1];if(!it||!it.text)continue;
      var lead=L.text.length-L.text.replace(/^\s+/,'').length,off=lead+marks(it,L.text.trim())[0];   // where the item's text starts in the line
      var s=Math.max(m.from,L.from)-L.from-off,e=Math.min(m.to,L.to)-L.from-off;
      if(e>0&&s<it.text.length)(out[n-1]=out[n-1]||[]).push({a:Math.max(0,s),b:Math.min(it.text.length,e),c:c});
    }
  });
  return out;
}
// The color each text color prints in: its ink as the light theme draws it on the white page (color-blind mode's when that's on),
// read from the stylesheet so the PDF and the page always agree. [[r,g,b] 0-1], by color number.
function printColors(){
  var probe=document.createElement('span'),out={};probe.style.display='none';
  // the light theme's values, whatever theme is on screen: paper is white
  probe.setAttribute('data-print','');document.body.appendChild(probe);
  COLORS.forEach(function(c,i){
    probe.style.color='var(--pd-'+c+')';var m=getComputedStyle(probe).color.match(/[\d.]+/g)||[0,0,0];
    out[i+1]=[+m[0]/255,+m[1]/255,+m[2]/255];
  });
  probe.remove();return out;
}
// The watermark to print, or null (not ticked, or no text yet)
function wmChosen(){return pdfOpts.wm&&String(pdfOpts.wmText||'').trim()?{text:pdfOpts.wmText,opacity:pdfOpts.wmOp/100}:null}
// The preview's watermark: the same tiles as the PDF (pdf.js watermarkTiles). A span's top-left sits on the text's baseline,
// then it's turned about that point; translateY lifts the letters onto the line first (Courier's capitals are ~0.8 em tall).
function wmPreview(){
  var w=wmChosen(),t=w&&pdfMod.watermarkTiles(w.text);if(!t)return '';
  return '<div class="wm" style="opacity:'+pdfMod.wmOpacity(w.opacity)+';font-size:'+t.size.toFixed(1)+'px">'+t.tiles.map(function(p){
    return '<span style="left:'+p.x.toFixed(1)+'px;top:'+(pdfMod.PAGE.H-p.y).toFixed(1)+'px;transform:rotate(-'+pdfMod.WM_ANGLE+'deg) translateY(-.8em)">'+esc(t.text)+'</span>';
  }).join('')+'</div>';
}
// ---- where a PDF is saved ----
// By default next to the script, inside its binder ("Act 1/Sunset Nights.pdf"). "Change…" picks any other place; that choice is
// remembered for this script (the exact file the system's save dialog gave permission to write).
function pdfKey(){return 'fountain:pdfpath:'+(H.binder||'')+':'+(H.fileRel||'')}
function pdfDefault(){return H.absPath((H.dirOf(H.fileRel||'')?H.dirOf(H.fileRel)+'/':'')+(H.cleanName(H.scriptBase())||'Screenplay')+'.pdf')}
function pdfTarget(){return H.store(pdfKey())||pdfDefault()}
function showPdfTarget(){
  if(!H.tauri||!H.binder||!H.fileRel){$('pdfTo').hidden=true;return}      // a browser downloads the PDF instead
  var p=pdfTarget(),inside=H.binder&&p.indexOf(H.binder)===0;
  $('pdfTo').hidden=false;
  $('pdfWhere').textContent=inside?(H.loose?baseName(p):p.slice(H.binder.length+1)):p;   // inside the binder: shown relative to it
  $('pdfWhere').title=p;
}
$('pdfWhereBtn').onclick=function(){
  pickSavePath({name:baseName(pdfTarget()),label:'PDF',ext:'pdf'}).then(function(p){
    if(!p)return;
    if(p===pdfDefault())H.store(pdfKey(),'');else H.store(pdfKey(),p);
    showPdfTarget();
  }).catch(H.failed);
};
// Write the PDF where it belongs. If that place can't be written (moved, or access was lost), ask where instead.
// forEmail: the email app can only be handed a file inside the Binder (lib.rs email_file attaches nothing else on the computer),
// so a PDF for an email goes next to the screenplay when the chosen export folder is somewhere else
async function writePdf(bytes,forEmail){
  var p=pdfTarget();
  if(forEmail&&!H.loose&&H.binder&&p.indexOf(H.binder+'/')!==0&&p.indexOf(H.binder+'\\')!==0)p=pdfDefault();
  try{await writeBytes(p,bytes);return p}
  catch(e){
    var alt=await saveAs({name:baseName(p),label:'PDF',ext:'pdf'},bytes);
    if(alt){H.store(pdfKey(),alt);showPdfTarget()}
    return alt;
  }
}

// mode: 'save' (Export to PDF), 'email' (Email PDF: the same dialog and options, then a new email with the PDF attached),
// 'sides' (a PDF of chosen scenes), 'docx' (Export to Word) or 'txt' (Export as Text). Word and text show the same preview:
// text is the PDF's layout itself, and Word's pages come close (Word sets its own page breaks).
var pdfMode='save';
var PDF_MODES={save:['Export to PDF','Export'],email:['Email PDF','Email'],sides:['Sides','Export'],docx:['Export to Word','Export'],txt:['Export as Text','Export']};
async function openPdfDialog(mode){
  pdfMode=PDF_MODES[mode]?mode:'save';
  if(H.mdMode){H.toast((pdfMode==='docx'?'Word':pdfMode==='txt'?'Text':'PDF')+' export is for screenplays. Use Carbon Copy to save a note.',3500);return}
  $('pdfH').textContent=PDF_MODES[pdfMode][0];$('pdfGo').textContent=PDF_MODES[pdfMode][1];
  showPdfTarget();if(pdfMode!=='save'&&pdfMode!=='email')$('pdfTo').hidden=true;   // (only a PDF has a remembered place)
  await loadPdf();await pdfBaseFont();pdfImgInfo=await H.pdfImages();pdfFontInfo=await H.pdfFonts();fontNote();
  pdfOpts=pdfDefaults();                                    // each PDF starts from Settings › Export
  // what each format can carry: Word lays out its own pages (no breaking choice, no watermark); text has no colors, no watermark
  var fmt=pdfMode==='docx'||pdfMode==='txt';
  $('oWm').closest('label').hidden=fmt;if(fmt)pdfOpts.wm=false;
  $('oSplit').closest('label').hidden=pdfMode==='docx';
  $('oColors').closest('label').hidden=pdfMode==='txt';if(pdfMode==='txt')pdfOpts.textColors=false;
  $('pdfFmtNote').hidden=!fmt;
  // (Word breaks its own pages, so its (CONT'D) is only the one for a character who speaks again after action)
  var cs=$('oContd').closest('label').querySelector('small');cs.dataset.all=cs.dataset.all||cs.textContent;
  cs.textContent=pdfMode==='docx'?'Marks a character who speaks again after action.':cs.dataset.all;
  $('pdfFmtNote').textContent=pdfMode==='docx'?'Word sets its own page breaks, so its pages may break a little differently from these, with no (MORE) at the foot of a page. Fonts print in Courier New.':
    pdfMode==='txt'?'Plain text has no bold, italic or colors, and a picture becomes a line naming it. Pages are separated the way printers expect (a form feed).':'';
  if(fmt)$('pdfFontNote').hidden=true;
  // Sides: the scene list (the scene the cursor is in, ticked to start), scene numbers on, a title page off
  $('sidesBox').hidden=$('oSidesPageL').hidden=$('oSidesTitleL').hidden=pdfMode!=='sides';
  if(pdfMode==='sides'){pdfOpts.sceneNums=true;pdfOpts.sidesPage=false;pdfOpts.sidesTitle=false;$('oSidesPage').checked=false;$('oSidesTitle').checked=false;fillSides()}
  $('oContd').checked=pdfOpts.contd;$('oNums').checked=pdfOpts.sceneNums;$('oSplit').checked=pdfOpts.split;$('oColors').checked=!!pdfOpts.textColors;
  $('oWm').checked=!!pdfOpts.wm;$('oWmText').value=pdfOpts.wmText||'';$('oWmOp').value=pdfOpts.wmOp;$('oWmOpV').textContent=pdfOpts.wmOp+'%';$('wmOpts').hidden=!pdfOpts.wm;
  $('pdfd').hidden=false;renderPrev();
}
// Under the preview: which custom fonts will print in Courier instead, and why
function fontNote(){
  var n=$('pdfFontNote');if(!n)return;
  n.textContent=pdfFontInfo.missing.length?'Printed in Courier: '+pdfFontInfo.missing.join('; ')+'.':'';n.hidden=!pdfFontInfo.missing.length;
}
function closePdfDialog(){$('pdfd').hidden=true;$('pdfPrev').innerHTML=''}
[['oContd','contd'],['oNums','sceneNums'],['oSplit','split'],['oColors','textColors'],['oSidesPage','sidesPage'],['oSidesTitle','sidesTitle']].forEach(function(p){
  $(p[0]).addEventListener('change',function(){pdfOpts[p[1]]=this.checked;renderPrev()});   // this PDF only
});
// The watermark: ticking it shows its text and opacity (and puts the caret in the text); the preview follows as they change
function saveWm(){renderPrev()}                              // (the watermark's text and opacity are for this PDF only)
// (on a phone the options scroll in a short box: bring the text and the slider into view together)
$('oWm').addEventListener('change',function(){
  pdfOpts.wm=this.checked;$('wmOpts').hidden=!this.checked;
  if(this.checked){$('oWmText').focus({preventScroll:true});$('wmOpts').scrollIntoView({block:'nearest'})}
  saveWm();
});
$('oWmText').addEventListener('input',function(){pdfOpts.wmText=this.value;saveWm()});
$('oWmOp').addEventListener('input',function(){pdfOpts.wmOp=Math.min(15,Math.max(10,+this.value||12));$('oWmOpV').textContent=pdfOpts.wmOp+'%';saveWm()});
$('pdfX').onclick=closePdfDialog;
$('pdfd').addEventListener('click',function(e){if(e.target===this)closePdfDialog()});
window.addEventListener('resize',function(){if(!$('pdfd').hidden)renderPrev()});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!$('pdfd').hidden)closePdfDialog()});
// PDFs are exports: they never become the open script. Resolves false if the save dialog was canceled (the dialog stays open).
async function exportPdf(){
  await pdfBaseFont();pdfImgInfo=await H.pdfImages();pdfFontInfo=await H.pdfFonts();
  if(pdfMode==='docx')return exportDocx();
  if(pdfMode==='txt')return exportTxt();
  if(pdfMode==='sides'){
    if(!sidesPick.size){H.toast('Tick the scenes to include.',3000);return false}
    var sb=(await loadPdf()).buildPdf(exportItems(),runOpts());
    return saveExport((H.cleanName(H.scriptBase())||'Screenplay')+' - Sides.pdf','pdf','PDF',sb,'application/pdf');
  }
  var bytes=(await loadPdf()).buildPdf(H.pdfItems(),runOpts()),name=H.scriptBase()+'.pdf';
  if(!H.tauri){H.save(name,bytes,'application/pdf');return true}
  // no binder open (shouldn't happen in the desktop app): ask where
  var p=H.binder&&H.fileRel?await writePdf(bytes):await saveAs({name:name,label:'PDF',ext:'pdf'},bytes);
  if(p)H.toast('Saved '+(H.binder&&p.indexOf(H.binder)===0&&!H.loose?p.slice(H.binder.length+1):p),4000);
  return !!p;
}
$('pdfGo').onclick=function(){(pdfMode==='email'?emailPdf():exportPdf()).then(function(ok){if(ok)closePdfDialog()}).catch(H.failed)};

// What the preview and the export print: the screenplay, or for Sides only the scenes chosen
function exportItems(){return pdfMode==='sides'?sidesItems(H.pdfItems()):H.pdfItems()}

// ---- Sides ----
// The scenes a Sides PDF prints, by the line their heading is on. Scenes not chosen are kept as lines that don't print (as notes
// are), so every line keeps its place, and what's tracked by line (text colors, sizes, fonts) stays with its text. Each scene
// keeps the number it has in the whole script (as #12# on its heading, which the PDF prints as written).
var sidesPick=new Set();
function sideScenes(its){
  var out=[],n=0;
  its.forEach(function(it,i){if(it.type!=='scene')return;n++;var t=String(it.text||''),m=t.match(/\s+#([^#\s]+)#\s*$/);out.push({i:i,num:m?m[1]:String(n),text:m?t.slice(0,t.length-m[0].length):t})});
  return out;
}
function sidesItems(its){
  var sc=sideScenes(its),keep=new Array(its.length).fill(false),out=its.slice();
  sc.forEach(function(s,k){if(!sidesPick.has(s.i))return;var end=k+1<sc.length?sc[k+1].i:its.length;for(var j=s.i;j<end;j++)keep[j]=true});
  out=out.map(function(it,j){return keep[j]||it.type==='blank'?it:Object.assign({},it,{type:'note'})});
  var first=true;
  sc.forEach(function(s){
    if(!sidesPick.has(s.i))return;
    if(!/\s+#[^#\s]+#\s*$/.test(String(its[s.i].text||'')))out[s.i]=Object.assign({},out[s.i],{text:its[s.i].text+' #'+s.num+'#'});
    // each scene on a new page: the blank line before its heading (Fountain always has one) becomes a page break
    if(pdfOpts.sidesPage&&!first&&s.i>0&&(out[s.i-1].type==='blank'||!keep[s.i-1]))out[s.i-1]=Object.assign({},out[s.i-1],{type:'pb',text:''});
    first=false;
  });
  out.meta=pdfOpts.sidesTitle?its.meta:{};
  return out;
}
// The scene list in the dialog; to start, the scene the cursor is in
function fillSides(){
  var its=H.pdfItems(),sc=sideScenes(its),line=H.view.state.doc.lineAt(H.view.state.selection.main.head).number-1,at=null;
  sc.forEach(function(s){if(s.i<=line)at=s.i});
  sidesPick=new Set(at!=null?[at]:[]);
  $('sidesList').innerHTML=sc.length?sc.map(function(s){return '<label><input type="checkbox" data-i="'+s.i+'"'+(sidesPick.has(s.i)?' checked':'')+'><b>'+esc(s.num)+'</b><span>'+esc(sideLabel(s.text))+'</span></label>'}).join(''):'<p class="askm">This screenplay has no scene headings yet.</p>';
}
function sideLabel(t){return String(t).replace(/\*+|_+/g,'').replace(/\[\[.*?\]\]/g,'').trim()}
$('sidesList').addEventListener('change',function(e){var c=e.target.closest('input[data-i]');if(!c)return;if(c.checked)sidesPick.add(+c.dataset.i);else sidesPick.delete(+c.dataset.i);renderPrev()});
$('sidesAll').onclick=function(){sideScenes(H.pdfItems()).forEach(function(s){sidesPick.add(s.i)});$('sidesList').querySelectorAll('input').forEach(function(c){c.checked=true});renderPrev()};
$('sidesNone').onclick=function(){sidesPick.clear();$('sidesList').querySelectorAll('input').forEach(function(c){c.checked=false});renderPrev()};

// ---- Word and text ----
// How Final Draft, Word, text and Sides exports are saved: a browser downloads the file; a phone or tablet puts it next to the
// screenplay ("Name.docx", "Name 2.docx" ..., never over another file), since the system's save screen hands back an address
// the file functions can't write to; the desktop asks where. Resolves false if the save was canceled (the dialog stays open).
async function saveExport(name,ext,label,data,mime){
  if(!H.tauri){H.save(name,data,mime);return true}
  if(document.documentElement.classList.contains('mobile')){
    var dir=H.binder?H.absPath(H.dirOf(H.fileRel||'')):await H.looseHome(),nm=await H.uniqueIn(dir,name.slice(0,-ext.length-1),'.'+ext);
    if(typeof data==='string')await writeText(join(dir,nm),data);else await writeBytes(join(dir,nm),data);
    H.toast('Saved '+nm+' next to the screenplay',4000);return true;
  }
  var p=await saveAs({name:name,label:label,ext:ext},data);
  if(p)H.toast('Saved '+baseName(p),4000);
  return !!p;
}
async function exportDocx(){
  var m=await import('./docx.js'),o={contd:pdfOpts.contd,sceneNums:pdfOpts.sceneNums,images:pdfImgInfo};
  if(pdfOpts.textColors){o.colors=lineColors();o.colorRGB=printColors()}
  return saveExport((H.cleanName(H.scriptBase())||'Screenplay')+'.docx','docx','Word',m.buildDocx(H.pdfItems(),o),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
async function exportTxt(){
  var m=await import('./textexport.js');
  return saveExport((H.cleanName(H.scriptBase())||'Screenplay')+'.txt','txt','Text',m.buildText(H.pdfItems(),runOpts()),'text/plain');
}

// Email PDF: build the PDF exactly as Export would, then open a new message in the default email app with it attached.
// Email links (mailto:) can't carry attachments, so the desktop app asks the system to do it (email_file in src-tauri/src/lib.rs);
// a browser uses the system share sheet where it can. If neither works, the PDF can be saved to attach by hand.
function emailText(){
  var t=H.oneLine(H.mget('Title'))||H.scriptBase(),by=[H.oneLine(H.mget('Credit')),H.oneLine(H.mget(H.tpKey('Author')))].filter(Boolean).join(' ');
  return {subject:t,body:t+(by?', '+by.charAt(0).toLowerCase()+by.slice(1):'')+'. The screenplay is attached as a PDF.'};
}
// Email PDF: the PDF attached to a new email. A browser uses the share sheet, or downloads it and opens an email to attach it
// to; the desktop app saves it and hands it to the email app (lib.rs email_file).
async function emailPdf(){
  pdfImgInfo=await H.pdfImages();
  var bytes=(await loadPdf()).buildPdf(H.pdfItems(),runOpts()),name=(H.cleanName(H.scriptBase())||'Screenplay')+'.pdf',m=emailText();
  if(!H.tauri){
    var file=new File([bytes],name,{type:'application/pdf'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({files:[file],title:m.subject,text:m.body});return true}catch(e){if(e&&e.name==='AbortError')return false}
    }
    // no share sheet: download the PDF and start the email; the writer attaches the download
    H.save(name,bytes,'application/pdf');
    location.href='mailto:?subject='+encodeURIComponent(m.subject)+'&body='+encodeURIComponent(m.body+'\n\n(Attach '+name+', just downloaded.)');
    H.toast('The PDF was downloaded. Attach it to the new email.',6000);return true;
  }
  // the PDF is saved like an export (next to the script, or where the writer chose), and attached from there
  var p=await writePdf(bytes,true);if(!p)return false;name=baseName(p);
  try{
    var how=await (await import('@tauri-apps/api/core')).invoke('email_file',{path:p,subject:m.subject,body:m.body});
    // "manual": the email app can't take attachments from other apps (Windows Mail, the new Outlook), so a new email opened and
    // the PDF is shown selected in a folder window, to drag in
    H.toast(how==='shared'?'Pick your email app in the Share panel: it opens a new email with '+name+' attached.':how==='manual'?'A new email opened. Drag '+name+' from the folder window into it to attach it.':'Opening a new email with '+name+' attached…',how==='attached'?3500:9000);
    return true;
  }catch(e){
    var go=await ask({title:'Couldn’t start an email with the PDF',message:String((e&&e.message)||e)+'\n\nSave the PDF instead, so you can attach it yourself?',ok:'Save PDF…'});
    if(!go)return false;
    var sp=await saveAs({name:name,label:'PDF',ext:'pdf'},bytes);
    if(sp)H.toast('Saved '+baseName(sp));
    return !!sp;
  }
}

/* --- Settings › Export: what every PDF starts with ---
   Kept on this device. Export to PDF (and Email PDF) start from these; a change in the PDF panel is for that PDF only. */
function fillExportDefaults(){
  var d=pdfDefaults();
  $('xContd').checked=d.contd;$('xNums').checked=d.sceneNums;$('xSplit').checked=d.split;$('xColors').checked=!!d.textColors;$('xWm').checked=!!d.wm;
  $('xWmText').value=d.wmText||'';$('xWmOp').value=d.wmOp;$('xWmOpV').textContent=d.wmOp+'%';$('xWmOpts').hidden=!d.wm;
}
function saveExportDefaults(){
  H.store('fountain:pdf',JSON.stringify({contd:$('xContd').checked,sceneNums:$('xNums').checked,split:$('xSplit').checked,textColors:$('xColors').checked,wm:$('xWm').checked,
    wmText:$('xWmText').value,wmOp:Math.min(15,Math.max(10,+$('xWmOp').value||12))}));
  fillExportDefaults();
}
['xContd','xNums','xSplit','xColors','xWm'].forEach(function(id){$(id).addEventListener('change',saveExportDefaults)});
$('xWmText').addEventListener('input',function(){var d=pdfDefaults();d.wmText=this.value;H.store('fountain:pdf',JSON.stringify(d))});
$('xWmOp').addEventListener('input',saveExportDefaults);

/* --- Export to Final Draft (FDX) ---
   The screenplay as a .fdx file for Final Draft and the apps that read it (see fdx.js for what carries over). It's a copy for
   sending on, like a PDF: the open screenplay stays the .fountain file. */
function toFdx(t){return import('./fdx.js').then(function(m){return m.fountainToFdx(t)})}
async function exportFdx(){
  if(H.mdMode){H.toast('Final Draft export is for screenplays. Use Carbon Copy to save a note.',3500);return}
  var xml=await toFdx(H.scriptText()),name=H.cleanName(H.scriptBase())||'Screenplay';
  await saveExport(name+'.fdx','fdx','Final Draft',xml,'application/xml');
}
/* --- the PDF's own page font --- */
// Courier Prime for the PDF's page font, read once: {F1 regular, F2 italic, F3 bold, F4 bold italic} as pdffont.js reads them.
// If any face can't be read, false: the PDF falls back to the standard Courier every PDF reader has.
// The four faces are built into the app as files (vite.config.js pdfFontsPlugin): WOFF 1, which pdffont.js reads, Latin, which
// covers every character the PDF can print. Courier Prime is under the SIL Open Font License, which allows embedding it in documents.
var CP_FILES=['latin-400-normal','latin-400-italic','latin-700-normal','latin-700-italic'].map(function(f){return 'fonts/courier-prime-'+f+'.woff'});
var pdfBase=null;
async function pdfBaseFont(){
  if(pdfBase!==null)return pdfBase;
  try{
    var f=await Promise.all(CP_FILES.map(function(u){return fetch(u).then(function(r){if(!r.ok)throw new Error(r.status);return r.arrayBuffer()}).then(function(a){return readFont(new Uint8Array(a))})}));
    pdfBase=f.every(Boolean)?{F1:f[0],F2:f[1],F3:f[2],F4:f[3]}:false;
  }catch(e){console.warn('Courier Prime for the PDF',e);pdfBase=false}
  return pdfBase;
}
