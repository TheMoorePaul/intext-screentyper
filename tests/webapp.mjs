// Tests of the web app (the PWA): InText as built, running in a real Chrome with the browser's own storage, the way someone uses
// a self-hosted copy. Creating a Binder, writing, reopening after a reload, the Trash, and opening with no connection at all.
//
//   npx vite build && node tests/webapp.mjs [dist folder]        (CHROME=/path/to/chrome if it isn't found by itself)
//
// Like tests/editor.mjs it needs no test libraries: Chrome is driven over the DevTools Protocol with Node's own http and WebSocket.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.resolve(process.argv[2]||path.join(root,'dist'));
let passes=0,fails=0;
const ok=(c,m)=>{if(c){passes++;console.log('  ok   '+m)}else{fails++;console.log('  FAIL '+m)}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const colorsMod=await import(new URL('../src/colors.js',import.meta.url).href);   // the palette, to know which color initials give

// ---- a static server for dist/, which can be switched off to test working offline ----
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.json':'application/json','.webmanifest':'application/manifest+json','.aff':'text/plain','.dic':'text/plain'};
let online=true;
// The same security headers a self-hosted copy sends (deploy/security-headers.conf), so anything they would block fails here
const HEADERS=Object.fromEntries([...fs.readFileSync(path.join(root,'deploy/security-headers.conf'),'utf8').matchAll(/^add_header ([\w-]+) "([^"]+)" always;/gm)].map(m=>[m[1],m[2]]));
const server=http.createServer((q,r)=>{
  if(!online){r.socket.destroy();return}                     // as good as no connection
  const u=decodeURIComponent(q.url.split('?')[0]),f=path.join(dist,u==='/'?'index.html':u);
  if(!f.startsWith(dist)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return}
  r.writeHead(200,Object.assign({'content-type':TYPES[path.extname(f)]||'application/octet-stream'},HEADERS));fs.createReadStream(f).pipe(r);
});
// localhost, not 127.0.0.1: service workers need a secure address, and localhost counts as one
await new Promise(r=>server.listen(0,'localhost',r));
const site='http://localhost:'+server.address().port+'/';

// ---- Chrome (as in editor.mjs) ----
const chrome=process.env.CHROME||['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/opt/pw-browsers/chromium-1243/chrome-linux64/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p=>fs.existsSync(p));
if(!chrome){console.error('No Chrome found: set CHROME=/path/to/chrome');process.exit(1)}
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'intext-web-'));
const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--no-default-browser-check','--window-size=1200,900',
  '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let port=null,chromeErr='';proc.stderr.on('data',d=>{chromeErr+=d});
for(let i=0;i<600&&!port;i++){await sleep(100);try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]}catch(e){}}
if(!port){console.error('Chrome did not start within 60 seconds.\n'+chromeErr.slice(-2000));proc.kill();process.exit(1)}
const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let seq=0;const pending=new Map(),problems=[];
ws.onmessage=e=>{
  const m=JSON.parse(e.data);
  if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.j(new Error(m.error.message)):p.r(m.result)}
  else if(m.method==='Fetch.requestPaused')fakeNet(m.params).catch(()=>{});
  else if(m.method==='Runtime.exceptionThrown')problems.push('exception: '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
};
// Openverse (Settings › Theme › Background) can't be reached from here: the browser's requests to it are answered by the test,
// with a search result and the fixture picture, and every request is remembered so the test can see what InText asked for.
const openverseAsked=[];
const pdfjsAsked=[];let pdfjsServe=()=>null;
const PIC=fs.readFileSync(new URL('./fixtures/pixel.jpg',import.meta.url)).toString('base64');
async function fakeNet(p){
  const u=p.request.url;
  // PDF.js from the CDN: answered from the npm package the test fetched (or, to test the check, a changed copy)
  const pj=u.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/pdfjs-dist@[^/]+\/(.+)$/);
  if(pj){pdfjsAsked.push(pj[1]);const b=pdfjsServe(pj[1]);
    return b?send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/javascript'},{name:'Access-Control-Allow-Origin',value:'*'}],body:b.toString('base64')})
      :send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:404,responseHeaders:[{name:'Access-Control-Allow-Origin',value:'*'}],body:''})}
  openverseAsked.push(u);
  if(/\/v1\/images\/\?/.test(u)){
    const results=[{id:'aaaa-1',title:'Misty forest',creator:'Jo Example',license:'cc0',foreign_landing_url:'https://example.org/1'},
      {id:'bbbb-2',title:'Pine road',creator:'Sam Example',license:'cc0',foreign_landing_url:'https://example.org/2'},
      {id:'cccc-3',title:'Not CC0',creator:'X',license:'by',foreign_landing_url:'https://example.org/3'}];
    return send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],
      body:Buffer.from(JSON.stringify({result_count:3,page_count:1,page:1,results})).toString('base64')});
  }
  return send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'image/jpeg'},{name:'Access-Control-Allow-Origin',value:'*'}],body:PIC});
}
const send=(method,params={})=>new Promise((r,j)=>{const id=++seq;pending.set(id,{r,j});ws.send(JSON.stringify({id,method,params}))});
const js=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
const SETTLE=120;
// Clicks the way a person does, at the element's place on screen. It waits for the element to stop moving first (menus and
// panels slide in for a fraction of a second: a click aimed while they move lands on whatever is passing under it), and checks
// that the element really is what's under that point (not a panel or a neighbor covering it), so a click that would land
// somewhere else fails here, by name, instead of quietly doing the wrong thing and breaking a later test.
async function click(sel,tries=12){
  const b=await js(`(async()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});
    let r=e.getBoundingClientRect();
    for(let i=0;i<20;i++){await new Promise(f=>setTimeout(f,50));const n=e.getBoundingClientRect();if(n.left===r.left&&n.top===r.top&&n.width===r.width&&n.height===r.height)break;r=n}
    const x=r.left+Math.min(r.width/2,40),y=r.top+r.height/2,at=document.elementFromPoint(x,y);
    return {x,y,hit:!!at&&(at===e||e.contains(at)||at.contains(e)),what:at?(at.id?'#'+at.id:at.tagName.toLowerCase()+(at.className&&typeof at.className==='string'?'.'+at.className.split(' ')[0]:'')):'nothing'}})()`);
  if(!b)throw new Error('nothing to click: '+sel);
  // something passing over it (a shade fading out as the Infodrawer closes): wait a moment and look again, then give up by name
  if(!b.hit){if(tries>0){await sleep(100);return click(sel,tries-1)}throw new Error('can\'t click '+sel+': '+b.what+' is in the way')}
  for(const t of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type:t,x:b.x,y:b.y,button:'left',clickCount:1});
  await sleep(SETTLE);
}
// Waiting for something to happen. until() stops the run if it never does (it used to give up quietly, so a step that didn't
// happen, a panel that never opened, showed up later as a puzzling failure somewhere else); seen() just answers yes or no, for
// tests that check it themselves.
// (each look is cut off after 2 seconds, so a promise that never settles, like serviceWorker.ready with no worker, can't hang the run)
const seen=async(expr,ms=8000)=>{for(let i=0;i<ms/100;i++){if(await js(`Promise.race([(async()=>(${expr}))(),new Promise(r=>setTimeout(()=>r(false),2000))])`).catch(()=>false))return true;await sleep(100)}return false};
// The Infodrawer open on one of its tabs (f: Binder, c: Characters, s: Scenes), as a person would get there: ≡ only if it's
// closed (pressing it while open closes it), then the tab.
// Tab (or Shift+Tab) as the keyboard sends it: Chrome moves the focus by itself
const tab=async back=>{for(const type of ['rawKeyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:back?8:0});await sleep(60)};
const infobar=async t=>{if(!(await js(`document.body.classList.contains('open')`))){await click('#bScenes');await sleep(300)}await click(t==='f'?'#tabF':'.tabs [data-t="'+t+'"]');await sleep(400)};
const until=async(expr,ms=8000)=>{if(!(await seen(expr,ms)))throw new Error('waited '+ms/1000+'s and this never came true: '+expr);return true};
async function answer(text){                                   // InText's own question box (ui.js ask)
  await until(`!document.getElementById('ask').hidden`);
  if(text!==undefined)await js(`(()=>{const i=document.getElementById('askI');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input'))})()`);
  await click('#askOk');await sleep(300);
}
const load=async()=>{await send('Page.navigate',{url:site});await until(`document.documentElement.classList.contains('booted')`,15000);await sleep(800)};
// Everything in the browser's storage, as paths (InText's own .binder and .config folders not opened up)
const stored=()=>js(`(async()=>{const out=[];async function w(d,p){for await(const [n,h] of d.entries()){out.push(p+n+(h.kind==='directory'?'/':''));if(h.kind==='directory'&&n!=='.binder'&&n!=='.config')await w(h,p+n+'/');else if(n==='.binder')for await(const [m,g] of h.entries())if(m==='cards'&&g.kind==='directory'){out.push(p+n+'/cards/');for await(const [k] of g.entries())out.push(p+n+'/cards/'+k)}}}await w(await navigator.storage.getDirectory(),'');return out.sort()})()`);
const shelf=()=>js(`[...document.querySelectorAll('#spRecent .rc')].map(b=>b.dataset.p)`);
const files=()=>js(`[...document.querySelectorAll('#list .fr')].map(r=>r.dataset.rel)`);

await send('Runtime.enable');await send('Page.enable');
await send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI))`});
try{
  console.log('\nThe web app in a real browser ('+path.basename(chrome)+')');
  await load();
  ok(await js(`document.documentElement.classList.contains('web')&&!document.getElementById('splash').classList.contains('closed')`),'it starts at the Shelf, like the installed app (the browser\'s own storage is there)');
  ok(await js(`getComputedStyle(document.getElementById('spUpd')).display==='none'`),'the splash has no Check for updates (the web app updates itself)');
  await js(`document.getElementById('spSet').click()`);await sleep(300);
  ok(await js(`(()=>{const b=document.getElementById('spSet').getBoundingClientRect(),l=document.getElementById('lookd'),e=document.elementFromPoint(innerWidth/2,innerHeight/2);
    return b.width>0&&!l.hidden&&l.contains(e)})()`),'the start page has Settings…, which opens Settings over it');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(300);
  ok(await js(`document.getElementById('lookd').hidden&&!document.getElementById('splash').classList.contains('closed')`),'and Escape closes Settings, back on the start page');
  ok(await js(`(()=>{const f=document.getElementById('spQuote');return !!f.querySelector('blockquote').textContent.trim()&&!!f.querySelector('cite').textContent.trim()})()`),'the splash shows a screenwriter\'s line, with who said it and where');
  ok(Object.keys(HEADERS).length>=4&&await js(`window.__csp.length===0`),'nothing is blocked by the security headers a self-hosted copy sends'+(await js(`window.__csp.join(', ')`)?': '+await js(`window.__csp.join(', ')`):''));
  ok(await js(`fetch('manifest.webmanifest').then(r=>r.json()).then(m=>m.name==='InText'&&m.display==='standalone'&&m.icons.some(i=>i.purpose==='maskable'))`),'it can be installed: a manifest with a name, its own window and home-screen icons');

  // A new Binder: the folder chooser opens on the browser's storage, which itself can't be a Binder
  await click('#spNew');await until(`!document.getElementById('fbd').hidden`);await sleep(300);
  ok(await js(`document.getElementById('fbPath').textContent==='In this browser'&&document.getElementById('fbUse').disabled`),'Create Binder opens the folder chooser on "In this browser", where a folder has to be made first');
  await click('#fbNew');await answer('Pilot');
  ok(await js(`document.getElementById('fbPath').textContent==='In this browser/Pilot'&&!document.getElementById('fbUse').disabled`),'New folder makes one and goes into it');
  await click('#fbUse');await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1500);
  // a new Binder opens its setup, with the usual choices picked; "Use these settings" chooses them
  ok(await js(`!document.getElementById('bkd').hidden&&document.getElementById('bkH').textContent==='Set Up Pilot'&&document.getElementById('bkAge').checked&&document.getElementById('bkGo').textContent==='Use these settings'`),'creating a Binder opens its setup, with the usual backup schedule picked');
  ok(await js(`document.querySelector('#bkKinds [data-kind="feature"]').classList.contains('on')&&document.querySelectorAll('#bkKinds .on').length===1`),'it asks what the Binder is for, with Feature picked');
  await click('#bkKinds [data-kind="series"]');
  ok(await js(`(()=>{const k=document.getElementById('bkKinds'),cs=getComputedStyle(k,'::before');return k.style.getPropertyValue('--x')==='1'&&cs.transitionDuration.startsWith('0.26s')&&cs.opacity==='1'})()`),'the chosen kind\'s highlight slides over to it, as on the theme picker');
  await click('#bkGo');await sleep(800);
  ok(await js(`(async()=>{const f=await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getFileHandle('binder.json')).getFile();const j=JSON.parse(await f.text());return j.kind==='series'})()`),'choosing Series keeps it in .binder/binder.json as "kind"');
  ok(await js(`(async()=>{const f=await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getFileHandle('binder.json')).getFile();const j=JSON.parse(await f.text());return j.backups&&j.backups.mode==='age'&&j.backups.days===30})()`),'"Use these settings" keeps the choice in .binder/binder.json');
  let s=await stored();
  ok(s.includes('Pilot/')&&s.includes('Pilot/.binder/')&&s.includes('Pilot/Untitled.fountain'),'Use this folder makes it a Binder, with its .binder folder and a first screenplay');
  // that first screenplay is started as Untitled, and New Screenplay's panel then offers its title page (after Set Up);
  // Cancel keeps it Untitled, and the title page panel in the header then has Give me a dumb idea
  ok(await seen(`!document.getElementById('nsd').hidden`)&&await js(`document.getElementById('nsName').textContent==='Saved in Pilot once it has a name'&&!!document.querySelector('#nsF label>span:first-child')`),
    'a new Binder\'s first screenplay offers its title page once Set Up is answered');
  ok(await js(`(()=>{const v=k=>{const i=document.querySelector('#nsF [data-k="'+k+'"]');return !!i&&!i.closest('label').hidden};return v('Episode')&&v('Episode Title')&&!v('Subtitle')})()`),
    'in a Series Binder, New Screenplay asks for Episode and Episode Title instead of a Subtitle');
  await click('#nsX');await sleep(400);
  ok((await stored()).includes('Pilot/Untitled.fountain')&&await js(`document.getElementById('nsd').hidden`),'Cancel keeps it Untitled');
  await click('#ttlBox');await sleep(300);
  {
    const has=await js(`!!document.getElementById('tpDumb')&&!document.getElementById('tpDumb').disabled`);
    await click('#tpDumb');await sleep(1500);
    const t=await js(`document.querySelector('#tpF [data-k="Title"]').value`),hd=await js(`document.getElementById('tTitle')?document.getElementById('tTitle').textContent:''`);
    const off=await js(`document.getElementById('tpDumb').disabled===false`);
    ok(has&&/^\p{Lu}\p{L}+ \p{Lu}\p{L}+$/u.test(t)&&off,'the title page panel of an Untitled screenplay has Give me a dumb idea, and its idea goes in as the title '+JSON.stringify([t,hd]));
    ok(await js(`!!document.querySelector('#tpF [data-k="Episode"]')&&!!document.querySelector('#tpF [data-k="Episode Title"]')&&!document.querySelector('#tpF [data-k="Subtitle"]')`),
      'in a Series Binder, the title page panel has Episode and Episode Title in place of Subtitle');
    // Clearing the Author to retype it keeps the Copyright, which then follows the new name (it used to be emptied for good)
    {const set=(k,v)=>js(`(()=>{const i=document.querySelector('#tpF [data-k="${k}"]');if(!i)return false;i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
     const cpv=()=>js(`(document.querySelector('#tpF [data-k="Copyright"]')||{}).value`);
     await set('Author','Paul Moore');await sleep(150);const hadCp=await set('Copyright','© 2025 Paul Moore');await sleep(150);
     await set('Author','');await sleep(150);const kept=await cpv();
     for(const n of ['J','Ja','Jane','Jane Roe']){await set('Author',n);await sleep(60)}
     const now=await cpv();
     ok(!hadCp||kept==='© 2025 Paul Moore'&&now==='© 2025 Jane Roe','clearing Author keeps the Copyright line, and typing the new name moves it there '+JSON.stringify([hadCp,kept,now]));
     ok(/^Draft · /.test(await js(`document.getElementById('draft').textContent`)),'with a title page, the draft box shows the date a save will stamp');
     await set('Author','');await set('Copyright','');await set('Credit','');await sleep(300)}
    // put it back the way it was, so the steps below find Untitled.fountain as they expect
    await js(`(()=>{const i=document.querySelector('#tpF [data-k="Title"]');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(300);
    await js(`document.getElementById('ttlBox').click()`);await sleep(300);
    ok(await js(`document.getElementById('draft').textContent===''&&document.getElementById('stDraft').textContent===''`),'with no title page, the draft box is hidden (saving stamps no date there)');
  }

  // Writing is saved to the browser's storage and is there after a reload
  await click('.cm-content');await js(`document.querySelector('.cm-content').focus()`);
  await send('Input.insertText',{text:'INT. DINER - NIGHT'});await sleep(3500);
  ok(/INT\. DINER - NIGHT/.test(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle('Untitled.fountain')).then(f=>f.getFile()).then(f=>f.text())`)),'what is typed is saved to Pilot/Untitled.fountain in the browser\'s storage');
  // -- a Series episode: Episode and Episode Title saved as title page fields, printed under the title; the Binder's label changed
  {
    const file=()=>js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle('Untitled.fountain')).then(f=>f.getFile()).then(f=>f.text())`);
    const panel=async()=>{if(await js(`document.getElementById('tp').hidden`)){await click('#ttlBox');await sleep(300)}};
    const set=(k,v)=>js(`(()=>{const i=document.querySelector('#tpF [data-k="${k}"]');if(!i)return false;i.value=${JSON.stringify(v)};i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await panel();await set('Title','Night Owl');await set('Episode','102');await set('Episode Title','Pilot');await sleep(3500);
    let t=await file();
    ok(/^Title: Night Owl\nEpisode: 102\nEpisode Title: Pilot\n/.test(t),'Episode and Episode Title are saved as title page fields, right after the title '+JSON.stringify(t.slice(0,80)));
    ok(await js(`document.getElementById('tTitle').textContent==='Night Owl - Pilot'&&document.getElementById('tpage').innerText.includes('"Pilot"\\nEpisode 102')`),
      'the header shows "Night Owl - Pilot", and the title page above the script "Pilot" with Episode 102 under it');
    await js(`document.getElementById('ttlBox').click()`);await sleep(300);
    // out of a Series: keep the episode title as the Subtitle (the number goes)
    await infobar('f');await click('#bbSet');await until(`!document.getElementById('bsetd').hidden`);await sleep(300);
    await click('#bsKinds [data-kind="feature"]');
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Keep the episode titles?'`),'Series to Feature asks whether to keep the episode titles');
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Keep as subtitles').click()`);await sleep(2500);
    t=await file();
    ok(/^Title: Night Owl\nSubtitle: Pilot\n/.test(t)&&!/Episode/.test(t),'Keep as subtitles makes the episode title the Subtitle and removes the number '+JSON.stringify(t.slice(0,60)));
    // into a Series: the Subtitle becomes the episode title
    await click('#bsKinds [data-kind="series"]');
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Make the subtitles episode titles?'`),'Feature to Series offers to make the subtitles episode titles');
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Make them episode titles').click()`);await sleep(2500);
    t=await file();
    ok(/^Title: Night Owl\nEpisode Title: Pilot\n/.test(t)&&!/Subtitle/.test(t),'Make them episode titles turns the Subtitle into the episode title '+JSON.stringify(t.slice(0,60)));
    ok(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('backups')).then(async d=>{for await(const k of d.keys())if(/Untitled/.test(k))return true;return false}).catch(()=>false)`),
      'a backup of the screenplay is kept before it\'s rewritten');
    await click('#bsetX');await sleep(300);await js(`document.getElementById('sh').click()`);await sleep(400);
    // back the way it was, so the steps below find Untitled.fountain with no title page
    await panel();await set('Episode Title','');await set('Title','');await sleep(300);await js(`document.getElementById('ttlBox').click()`);await sleep(3500);
  }
  // settings left behind by files and Binders InText no longer knows are let go when the start page shows (pruneStore)
  await js(`localStorage.setItem('fountain:folds:/web/Gone/A.fountain','[1]');localStorage.setItem('fountain:last:/web/Gone','A.fountain');localStorage.setItem('fountain:folds:/web/Pilot/Untitled.fountain','[2]')`);
  await load();
  ok((await shelf()).includes('/web/Pilot'),'after a reload the Binder is on the Shelf');
  ok(await js(`localStorage.getItem('fountain:folds:/web/Gone/A.fountain')===null&&localStorage.getItem('fountain:last:/web/Gone')===null&&localStorage.getItem('fountain:folds:/web/Pilot/Untitled.fountain')==='[2]'`),'settings for a Binder that\'s gone are let go at the start page; those for one on the Shelf stay');
  await click('#spRecent .rc');await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1500);
  ok(/INT\. DINER - NIGHT/.test(await js(`document.querySelector('.cm-content').innerText`)),'opening it from the Shelf brings back the screenplay as it was');

  await click('#bHome');await sleep(1200);
  ok(await js(`!document.getElementById('bHome').disabled&&!document.getElementById('splash').classList.contains('closed')`),'the wordmark goes back to the Shelf');
  // With a keyboard: Tab goes round the start page's own buttons, never to the header or the screenplay hidden behind it
  {
    const where=[];for(let i=0;i<14;i++){await tab();where.push(await js(`document.getElementById('splash').contains(document.activeElement)`))}
    const ids=new Set();for(let i=0;i<12;i++){await tab();ids.add(await js(`document.activeElement.id||document.activeElement.className`))}
    ok(where.every(Boolean)&&ids.has('spOpen'),'Tab stays on the start page and goes round its buttons (Open Binder among them)');
  }
  await click('#spRecent .rc');await sleep(1500);
  // ...and round the Infodrawer while it's open, not to what its shade covers
  {
    await infobar('s');await js(`document.querySelector('#panel .tabs button.on').focus()`);
    const inside=[];for(let i=0;i<20;i++){await tab();inside.push(await js(`document.getElementById('panel').contains(document.activeElement)`))}
    await tab(true);const back=await js(`document.getElementById('panel').contains(document.activeElement)`);
    ok(inside.every(Boolean)&&back,'Tab and Shift+Tab go round the open Infodrawer');
    await js(`document.body.classList.remove('open')`);await sleep(300);
  }
  // Removing goes to InText's Trash, after asking; Restore from Trash puts it back
  await infobar('f');
  // + Screenplay asks for the title page first: Cancel makes nothing; the file is named from Title and Subtitle, cleaned
  await click('#list button.mi[data-act="newscript"]');await until(`!document.getElementById('nsd').hidden`);await sleep(200);
  ok(await js(`document.getElementById('nsOk').disabled&&document.activeElement===document.getElementById('nsTitle')&&document.getElementById('nsCredit').value==='Written by'`),
    '+ Screenplay asks for its title page first (Title required, Credit starts as Written by)');
  await click('#nsX');await sleep(400);
  ok((await files()).length===1&&await js(`document.getElementById('nsd').hidden`),'Cancel makes nothing');
  await click('#list button.mi[data-act="newscript"]');await until(`!document.getElementById('nsd').hidden`);await sleep(200);
  // Give me a dumb idea: two dictionary words as the title, asked again while it's still its idea; never over the writer's own
  {
    await click('#nsDumb');await sleep(1500);
    const t1=await js(`document.getElementById('nsTitle').value`);
    const two=/^\p{Lu}\p{L}+ \p{Lu}\p{L}+$/u.test(t1)&&t1.split(' ')[0].toLowerCase()!==t1.split(' ')[1].toLowerCase();
    await click('#nsDumb');await sleep(1200);
    const t2=await js(`document.getElementById('nsTitle').value`),again=/^\p{Lu}\p{L}+ \p{Lu}\p{L}+$/u.test(t2);
    await js(`(()=>{const i=document.getElementById('nsTitle');i.value='Mine';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(100);
    const off=await js(`document.getElementById('nsDumb').disabled`);
    ok(two&&again&&off&&await js(`!document.getElementById('nsOk').disabled`),'Give me a dumb idea fills a blank title with two dictionary words, can be asked again, and leaves a title of your own alone '+JSON.stringify([t1,t2]));
    await js(`(()=>{const i=document.getElementById('nsTitle');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));i.focus()})()`);await sleep(100);
  }
  await send('Input.insertText',{text:'Night/Shift: Pilot?'});
  // (this Binder is a Series: Episode Title takes Subtitle's place, and names the file the same way)
  await js(`document.getElementById('nsEpisodeTitle').focus()`);await send('Input.insertText',{text:'Part *One*'});await sleep(200);
  const nsName=await js(`document.getElementById('nsName').textContent`);
  await click('#nsOk');await sleep(1500);
  const made=(await files()).find(f=>/NightShift/.test(f))||'';
  const madeText=made?await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle(${JSON.stringify(made.replace(/^Pilot\//,''))})).then(f=>f.getFile()).then(f=>f.text()).catch(e=>String(e))`):'';
  ok(nsName==='Saved in Pilot as NightShift Pilot - Part One.fountain'&&/NightShift Pilot - Part One\.fountain$/.test(made)&&/^Title: Night\/Shift: Pilot\?\nEpisode Title: Part \*One\*\nCredit: Written by\n/.test(madeText),
    'the file is named “Title - Episode Title” (as “Title - Subtitle” outside a Series) with the characters a file name can’t have taken out (only there: the title page keeps them) '+JSON.stringify([nsName,made,madeText.slice(0,60)]));
  // (renamed Untitled 2, which the steps below expect; renaming it yourself also stops InText renaming it from the title)
  await click('#list .fr[data-rel="NightShift Pilot - Part One.fountain"] .mo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Rename/.test(b.textContent)).click()`);await until(`!document.getElementById('ask').hidden`);
  await js(`document.getElementById('askI').value='Untitled 2'`);await click('#askOk');await sleep(1200);
  ok((await files()).length===2&&(await files()).includes('Untitled 2.fountain'),'+ Screenplay adds a second screenplay');
  // + Note asks for a name (cleaned the same way), and goes into Notes
  {
    await infobar('f');await click('#list button.mi[data-act="newnote"]');await until(`!document.getElementById('ask').hidden`);
    const t=await js(`document.getElementById('askT').textContent`);
    const h0=await js(`document.getElementById('askH').textContent`);
    await js(`(()=>{const i=document.getElementById('askI');i.value='Ideas: Act 2?';i.dispatchEvent(new Event('input'))})()`);
    const h1=await js(`document.getElementById('askH').textContent`);
    ok(h0==='Saved in Pilot › Notes once it has a name'&&h1==='Saved in Pilot › Notes as Ideas Act 2.md','under the box: where it goes, and the cleaned name as it\'s typed '+JSON.stringify([h0,h1]));
    // Start from: an outline of a story structure, named after it
    const opts=await js(`[...document.querySelectorAll('#askS option')].map(o=>o.textContent).length`);
    await js(`(()=>{document.getElementById('askI').value='';const s=document.getElementById('askS');s.value='seven-point';s.dispatchEvent(new Event('change'))})()`);await sleep(100);
    const named=await js(`document.getElementById('askI').value`),good=await js(`document.getElementById('askSN').hidden?'':document.getElementById('askSN').textContent`);
    const offered=await js(`[...document.querySelectorAll('#askS option')].map(o=>o.textContent.replace('An outline: ',''))`),kind=await js(`(async()=>{try{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder');return JSON.parse(await (await (await d.getFileHandle('binder.json')).getFile()).text()).kind||''}catch(e){return ''}})()`);
    ok(/^Good for a fast first plan/.test(good)&&(kind!=='series'||offered.slice(1,5).join('|')==='Sitcom|One-Hour Drama|Pilot|Season Arc'&&!offered.includes('Beat Sheet'))&&(kind!=='feature'||offered.includes('Beat Sheet')&&!offered.includes('Sitcom')),
      'Start from offers the outlines that fit the Binder ('+(kind||'undefined')+'), and says what the chosen one is good for '+JSON.stringify([good.slice(0,30),offered.slice(0,6)]));
    await js(`(()=>{const i=document.getElementById('askI');i.value='Ideas: Act 2?';i.dispatchEvent(new Event('input'))})()`);
    await click('#askOk');await sleep(1500);
    const ol=await js(`(()=>{const c=document.querySelector('#ed .cm-content');const v=(c.cmView&&c.cmView.view)||(c.cmTile&&c.cmTile.view);return v.state.doc.toString()})()`);
    ok(opts>=2&&/Seven-Point Structure$/.test(named)&&/^# Seven-Point Structure/.test(ol)&&/\n## Hook\n/.test(ol)&&/\n## Resolution\n/.test(ol),'New Note can start from an outline (Seven-Point here): named after it until a name is typed, its beats as headings '+JSON.stringify([opts,named,ol.slice(0,40)]));
    const st=await stored();
    ok(t==='New Note'&&st.includes('Pilot/Notes/Ideas Act 2.md')&&await js(`document.getElementById('ttl')?true:true`),'+ Note asks for a name, cleaned for a file name (Notes/Ideas Act 2.md) '+JSON.stringify(st.filter(x=>/Notes\//.test(x))));
    // back to the screenplay the steps below work on
    await infobar('f');await click('#list .fr[data-rel="Untitled 2.fountain"]');await sleep(1200);await infobar('f');
  }
  await click('#list .fr[data-rel="Untitled.fountain"] .mo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Delete/.test(b.textContent)).click()`);
  await until(`!document.getElementById('ask').hidden`);
  ok(await js(`/InText Trash/.test(document.getElementById('askT').textContent)&&/restore/i.test(document.getElementById('askM').textContent)`),'deleting asks first, and says it goes to the InText Trash');
  await click('#askOk');await sleep(1500);
  s=await stored();
  ok(!s.includes('Pilot/Untitled.fountain')&&s.some(p=>/^\.intext-trash\/[^/]+\/Untitled\.fountain$/.test(p)),'the file moves into the Trash (nothing is deleted for good)');
  await js(`document.getElementById('sh').click()`);await sleep(400);await click('#bMenu');await until(`!document.getElementById('menu').hidden`);await click('#mTrash');await until(`!document.getElementById('ask').hidden`);
  ok(await js(`/Untitled\\.fountain — from Pilot/.test(document.getElementById('askL').innerText)`),'Restore from Trash lists it, with where it came from');
  await click('#askL button');await sleep(300);if(await js(`!document.getElementById('ask').hidden`))await click('#askOk');await sleep(1500);
  ok((await stored()).includes('Pilot/Untitled.fountain'),'and puts it back where it was');
  // The bottom of the Binder tab: Backups (left) and the Binder Settings gear (right); emptying the Trash from there
  await infobar('f');
  const bar=await js(`(()=>{const b=document.getElementById('bbar'),l=document.getElementById('list').getBoundingClientRect(),r=b.getBoundingClientRect(),k=document.getElementById('bbBk').getBoundingClientRect(),g=document.getElementById('bbSet').getBoundingClientRect();return {shown:!b.hidden&&r.height>0,below:r.top>=l.bottom-1,left:k.left<r.left+r.width/3,right:g.right>r.right-r.width/3}})()`);
  ok(await js(`(()=>{const k=document.getElementById('bbBk').getBoundingClientRect(),f=document.getElementById('bbRef').getBoundingClientRect(),t=document.getElementById('bbTrash').getBoundingClientRect();return f.left>k.right&&f.right<t.left})()`),'Refresh sits between Backups and Empty Trash');
  await js(`(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot');await d.getDirectoryHandle('From outside',{create:true})})()`);
  const seen0=await js(`!!document.querySelector('#list .fr[data-rel="From outside"]')`);
  await click('#bbRef');await sleep(800);
  ok(!seen0&&await js(`!!document.querySelector('#list .fr[data-rel="From outside"]')`),'Refresh rescans the Binder: a folder added outside InText appears in the tree');
  // Settings: one panel with Theme, Page, View, Shortcuts, Spelling, Export and Updates (Appearance and Keyboard shortcuts were two)
  await js(`document.getElementById('sh').click()`);await sleep(400);          // (the Infodrawer is open: close it, as a person would, before the menu)
  await click('#bMenu');await sleep(200);
  ok(await js(`!document.querySelector('#menu [data-m="keys"]')&&/^Settings/.test(document.querySelector('#menu [data-m="look"]').textContent)`),'⋯ has Settings… (Keyboard shortcuts is inside it now)');
  await js(`document.querySelector('#menu [data-m="look"]').click()`);await sleep(400);
  ok(await js(`!document.getElementById('lookd').hidden`)&&await js(`[...document.querySelectorAll('#lookd .ptabs [role=tab]')].filter(t=>!t.hidden).map(t=>t.textContent).join('|')==='Theme|Page|View|Shortcuts|Saving|Spelling|Export|Profile|Updates'&&document.getElementById('lookH').textContent==='Settings'`),'Settings has Theme, Page, View, Shortcuts, Saving, Spelling, Export, Profile and Updates');
  await js(`document.querySelector('#lookd [data-pt=\"keys\"]').click()`);await sleep(200);
  ok(await js(`document.querySelectorAll('#klist .krow').length>8&&!document.getElementById('pt-keys').hidden`),'Shortcuts lists every shortcut');
  await js(`document.querySelector('#lookd [data-pt=\"spell\"]').click()`);await sleep(200);
  await js(`(()=>{const i=document.getElementById('dictCentralIn');i.value='Zorblax'})()`);await click('#dictCentralGo');await sleep(300);
  ok(await js(`/zorblax/.test(document.getElementById('dictCentral').textContent)`),'Spelling: a word added to your dictionary is listed');
  await click('#dictCentral [data-dw="zorblax"]');await sleep(300);
  ok(await js(`!/zorblax/.test(document.getElementById('dictCentral').textContent)`),'and Remove takes it out');
  // the dictionaries are tabs; the Global dictionary gets other languages (GitHub's folder list and npm's files stood in for here)
  ok(await js(`[...document.querySelectorAll('#dictTabs [data-dt]')].map(b=>b.textContent+(b.classList.contains('on')?'*':'')).join('|')==='Your Dictionary*|This Binder’s Dictionary|Global Dictionary'&&document.getElementById('dt-binder').hidden&&!document.getElementById('dt-mine').hidden`),'Spelling: Your dictionary, This Binder’s and Global dictionary are tabs, one shown at a time');
  await js(`(()=>{const real=window.fetch.bind(window);window.__realFetch=real;window.fetch=(u,o)=>{u=String(u);
    if(u==='https://api.github.com/repos/wooorm/dictionaries/contents/dictionaries')return Promise.resolve(new Response(JSON.stringify([{name:'en',type:'dir'},{name:'fr',type:'dir'},{name:'de',type:'dir'},{name:'it',type:'dir'}])));
    if(u==='https://cdn.jsdelivr.net/npm/dictionary-fr/package.json')return Promise.resolve(new Response(JSON.stringify({version:'3.0.0',license:'MPL-2.0'})));
    if(u==='https://cdn.jsdelivr.net/npm/dictionary-fr@3.0.0/index.aff')return Promise.resolve(new Response('SET UTF-8\\n'));
    if(u==='https://cdn.jsdelivr.net/npm/dictionary-fr@3.0.0/index.dic')return Promise.resolve(new Response('3\\nbonjour\\ncafé\\nmerci\\n'));
    return real(u,o)}})()`);
  await click('#dictTabs [data-dt="global"]');await sleep(800);
  ok(await js(`[...document.querySelectorAll('#dictAvail .fi span')].map(e=>e.firstChild.textContent).join('|')==='French|German|Italian'`),'Global dictionary lists the collection’s languages by name (English, built in, isn’t offered again)');
  const warns=await js(`[...document.querySelectorAll('#dictAvail .fi')].map(f=>{const w=f.nextElementSibling;return f.querySelector('small').textContent+':'+(w&&w.classList.contains('lwarn')?(w.classList.contains('heavy')?'heavy':'large'):'-')}).join(' ')`);
  ok(warns==='fr:large de:- it:heavy'&&/about 3\.6 s to load in the background.*295 MB of memory/.test(await js(`document.getElementById('dictAvail').textContent`)),'a large dictionary has a word about load time and memory under it, a very large one a stronger one ('+warns+')');
  await click('[data-lget="it"]');await sleep(300);
  ok(await js(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Get Italian anyway?'`),'a very large one asks before it’s downloaded');
  await click('#askX');await sleep(300);
  ok(!/Italian/.test(await js(`document.getElementById('dictLangs').innerText`)),'(and “no” gets nothing)');
  await click('[data-lget="fr"]');await sleep(1500);
  const lj=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('.config')).then(d=>d.getDirectoryHandle('dictionaries')).then(async d=>JSON.stringify([await (await (await d.getFileHandle('languages.json')).getFile()).text(),(await (await d.getFileHandle('fr.dic')).getFile()).size]))`).then(JSON.parse);
  ok(/French\s*fr · MPL-2\.0/.test(await js(`document.getElementById('dictLangs').innerText`))&&JSON.parse(lj[0])[0].code==='fr'&&JSON.parse(lj[0])[0].on===true&&lj[1]>10,'Get downloads French, keeps it on this device with its license, and turns it on');
  await click('#lookX');await sleep(300);
  await js(`(()=>{const v=document.querySelector('.cm-content');v.focus()})()`);await send('Input.insertText',{text:'\nBonjour, merci beaucoup.\n'});await sleep(900);
  const bad=await js(`[...document.querySelectorAll('.misspelled')].map(e=>e.textContent).join(',')`);
  ok(/beaucoup/.test(bad)&&!/merci|bonjour/i.test(bad),'French words it knows aren’t underlined any more (French loaded in a background worker); one it doesn’t is ('+bad+')');
  // turned off: its worker ends, and its words are underlined again
  await click('#bMenu');await click('#menu [data-m="look"]');await sleep(300);await click('#lookd [data-pt="spell"]');await sleep(300);
  await click('[data-lon="fr"]');await sleep(300);await click('#lookX');await sleep(600);
  ok(/merci/.test(await js(`[...document.querySelectorAll('.misspelled')].map(e=>e.textContent).join(',')`)),'turned off, French no longer counts (its worker is ended, its memory given back)');
  await click('#bMenu');await click('#menu [data-m="look"]');await sleep(300);await click('#lookd [data-pt="spell"]');await sleep(300);
  await click('[data-lon="fr"]');await sleep(300);await click('#lookX');await sleep(800);
  ok(!/merci/.test(await js(`[...document.querySelectorAll('.misspelled')].map(e=>e.textContent).join(',')`)),'and on again, it loads again in the background');
  for(let i=0;i<1;i++){await send('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',modifiers:2,windowsVirtualKeyCode:90});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'z',code:'KeyZ',modifiers:2,windowsVirtualKeyCode:90})}
  await sleep(300);
  ok(!/beaucoup/.test(await js(`document.querySelector('.cm-content').innerText`)),'(the test line undone)');
  await click('#bMenu');await click('#menu [data-m="look"]');await sleep(300);await click('#lookd [data-pt="spell"]');await sleep(300);
  await click('[data-ldel="fr"]');await sleep(300);
  ok(await js(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Remove French?'`),'removing a language asks first');
  await click('#askOk');await sleep(800);
  ok(await js(`!/French/.test(document.getElementById('dictLangs').innerText)`),'and then it’s gone (its files to the Trash)');
  await js(`document.querySelector('#dictTabs [data-dt="mine"]').click();window.fetch=window.__realFetch`);
  await click('#lookd [data-m="spell"]');await sleep(200);
  ok(await js(`document.getElementById('spS').textContent==='Off'&&localStorage.getItem('fountain:spelloff')==='1'`),'Check spelling can be turned off');
  await click('#lookd [data-m="spell"]');await sleep(200);
  await js(`document.querySelector('#lookd [data-pt=\"export\"]').click()`);await sleep(200);
  await click('#pt-export label:has(#xNums)');await sleep(200);
  ok(await js(`JSON.parse(localStorage.getItem('fountain:pdf')).sceneNums===true`),'Export: a default is kept as soon as it changes');
  // Theme › Background: a CC0 picture from Openverse behind the page, blurred; No Picture goes back
  {
    await send('Fetch.enable',{patterns:[{urlPattern:'https://api.openverse.org/*'},{urlPattern:'https://cdn.jsdelivr.net/npm/pdfjs-dist@*'}]});
    await js(`document.querySelector('#lookd [data-pt="theme"]').click()`);await sleep(200);
    ok(await js(`document.getElementById('bgS').textContent==='None'&&document.getElementById('bgBlurRow').hidden&&document.getElementById('bgOff').disabled`),'Theme › Background starts as Gray (no blur slider yet)');
    await click('#bgFind');await until(`!document.getElementById('bgd').hidden`);
    await click('#bgIdeas button');await sleep(1200);
    const ask1=openverseAsked.find(u=>/\/v1\/images\/\?/.test(u))||'';
    ok(/[?&]q=Forest/.test(ask1)&&/license=cc0/.test(ask1)&&/aspect_ratio=wide/.test(ask1)&&await js(`document.querySelectorAll('#bgGrid .bgt').length===2`),
      'Find a CC0 Picture asks Openverse for wide CC0 pictures only, and shows only the CC0 ones it gets back ('+ask1.replace(/^.*\?/,'')+')');
    await click('#bgGrid .bgt');await sleep(2000);
    const kept=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('.config')).then(d=>d.getDirectoryHandle('backgrounds')).then(async d=>[(await (await d.getFileHandle('background.jpg')).getFile()).size,JSON.parse(await (await (await d.getFileHandle('background.json')).getFile()).text()).source]).catch(e=>String(e))`);
    ok(await js(`document.documentElement.classList.contains('bgpic')&&document.getElementById('bgpic').style.backgroundImage.indexOf('blob:')>-1`)&&Array.isArray(kept)&&kept[0]>100&&kept[1]==='openverse'&&openverseAsked.some(u=>/\/thumb\/\?full_size=true/.test(u)),
      'choosing one puts it behind the page, kept on this device (.config/backgrounds), fetched full size through Openverse '+JSON.stringify(kept));
    await click('#bgX');await sleep(400);
    ok(await js(`document.getElementById('bgd').hidden&&!document.getElementById('lookd').hidden&&document.getElementById('bgS').textContent==='Picture'&&/“Misty forest” by Jo Example, CC0, from Openverse/.test(document.getElementById('bgCredit').textContent)`),
      'Settings says where it came from (title, who shared it, CC0, Openverse)');
    await js(`(()=>{const r=document.getElementById('bgBlur');r.value=12;r.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(200);
    ok(await js(`document.getElementById('bgpic').style.filter==='blur(12px)'&&localStorage.getItem('fountain:bgblur')==='12'&&document.getElementById('bgBlurV').textContent==='12 px'`),'Blur softens it, and is remembered');
    await click('#bgOff');await sleep(300);
    ok(await js(`!document.documentElement.classList.contains('bgpic')&&document.getElementById('bgS').textContent==='None'&&localStorage.getItem('fountain:bg')==='off'`),'No Picture goes back to the plain backdrop');
    await send('Fetch.disable');
  }
  await js(`document.querySelector('#lookd [data-pt=\"updates\"]').click()`);await sleep(200);
  ok(await js(`!document.getElementById('updWeb').hidden&&document.getElementById('updApp').hidden`),'Updates in the web app says it updates itself');
  // (the installed app's schedule, here in the page all the same: three choices, Scan for updates picked)
  ok(await js(`[...document.querySelectorAll('#updMode [data-um]')].map(b=>b.textContent+(b.classList.contains('on')?'*':'')).join('|')==='Update Manually|Scan for Updates*|Automatic Updates'`),'Update schedule: Update manually, Scan for updates (picked by default), Automatic updates');
  await js(`document.querySelector('#updMode [data-um="auto"]').click()`);await sleep(200);
  ok(await js(`localStorage.getItem('fountain:updmode')==='auto'&&document.querySelector('#updMode [data-um="auto"]').classList.contains('on')&&/your permission/.test(document.getElementById('updModeT').textContent)`),'choosing Automatic updates keeps it, and says it is your permission');
  await js(`document.querySelector('#updMode [data-um="scan"]').click();localStorage.removeItem('fountain:updmode')`);await sleep(100);
  {const ev=()=>js(`[document.getElementById('updEarlyS').textContent,document.getElementById('updEarly').getAttribute('aria-checked'),localStorage.getItem('fountain:updearly')||''].join()`),a=await ev();
   await js(`document.getElementById('updEarly').click()`);const b=await ev();await js(`document.getElementById('updEarly').click()`);const c=await ev();await js(`localStorage.removeItem('fountain:updearly')`);
   ok(a==='Off,false,'&&b==='On,true,1'&&c==='Off,false,','Early Versions is off until turned on, and turns off again '+JSON.stringify([a,b,c]));}
  ok(await js(`document.getElementById('imgOptS').textContent==='On'`),'Settings › Saving: Optimize pictures as they\'re added is on by default');
  await js(`document.getElementById('imgOptB').click()`);
  ok(await js(`localStorage.getItem('fountain:imgopt')==='off'&&document.getElementById('imgOptS').textContent==='Off'`),'and can be turned off');
  await js(`document.getElementById('imgOptB').click();localStorage.removeItem('fountain:imgopt')`);
  await click('#lookX');await sleep(200);
  await click('#bMenu');await click('#menu [data-m="export"]');await sleep(300);await click('#expd [data-m="pdf"]');await until(`!document.getElementById('pdfd').hidden`);await sleep(1500);
  ok(await js(`document.getElementById('oNums').checked`),'Export to PDF starts from the defaults');
  await click('#oNums');await sleep(300);await click('#pdfX');await sleep(300);
  ok(await js(`JSON.parse(localStorage.getItem('fountain:pdf')).sceneNums===true`),'and a change there is for that PDF only (the default stays)');
  await js(`localStorage.removeItem('fountain:pdf')`);
  await infobar('f');
  // Motion: everything moves on the same three durations and easing; Reduce motion stops it all
  ok(await js(`(()=>{const m=getComputedStyle(document.getElementById('menu')),d=getComputedStyle(document.querySelector('.dlg')),p=getComputedStyle(document.getElementById('panel'));return m.transitionDuration.startsWith('0.18s')&&d.transitionDuration==='0.18s'&&p.transitionDuration==='0.26s'&&m.transitionTimingFunction.startsWith('cubic-bezier(0.2, 0.7, 0.2, 1)')})()`),'menus and panels move on the shared timings (0.18 s, the Infodrawer 0.26 s; one easing)');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await sleep(100);
  ok(await js(`getComputedStyle(document.getElementById('menu')).transitionDuration.split(', ').every(x=>x==='0s')&&getComputedStyle(document.getElementById('panel')).transitionDuration==='0s'`),'with Reduce motion, nothing slides or fades');
  await send('Emulation.setEmulatedMedia',{features:[]});await sleep(100);
  // Settings › Saving: how often a backup copy is kept, 30 minutes unless chosen
  await js(`document.querySelector('#menu [data-m="look"]').click()`);await sleep(300);
  await js(`document.querySelector('#lookd [data-pt="saving"]').click()`);await sleep(200);
  const sv0=await js(`document.querySelector('#bkEvery .on').dataset.min`);
  await js(`document.querySelector('#bkEvery [data-min="10"]').click()`);await sleep(150);
  ok(sv0==='30'&&await js(`localStorage.getItem('fountain:backupmin')==='10'&&document.querySelector('#bkEvery .on').dataset.min==='10'`),'Saving: a backup copy every 30 minutes by default; 5, 10, 15, 45 minutes or an hour can be chosen');
  await js(`localStorage.removeItem('fountain:backupmin');document.getElementById('lookX').click()`);await sleep(200);
  // Alt+arrows: back and forward through the screens opened, reload from disk, and On Your Shelf
  const altKey=async(k,code)=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code:k,windowsVirtualKeyCode:code,modifiers:1});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:code,modifiers:1});await sleep(900)};
  const tops=(await files()).filter(r=>/^[^/]+\.fountain$/.test(r));
  const cur=()=>js(`(document.querySelector('#list .fr.cur')||{dataset:{}}).dataset.rel`);
  await js(`document.querySelector('#list .fr[data-rel="${tops[0]}"]').click()`);await sleep(1200);
  await js(`document.getElementById('bScenes').click()`);await sleep(200);if(!(await js(`document.body.classList.contains('open')`)))await js(`document.getElementById('bScenes').click()`);await sleep(300);
  await js(`document.querySelector('.tabs [data-t="f"]').click()`);await sleep(300);
  await js(`document.querySelector('#list .fr[data-rel="${tops[1]}"]').click()`);await sleep(1200);
  await js(`document.querySelector('.cm-content').focus()`);
  await altKey('ArrowLeft',37);
  const back=await cur();
  await altKey('ArrowRight',39);
  const fwd=await cur();
  ok(back===tops[0]&&fwd===tops[1],'Alt+← goes back to the screen before, Alt+→ forward again ('+back+' / '+fwd+')');
  // in a text box (Find, the title page, a comment) the keys stay the text box's: nothing changes screen
  await js(`(()=>{const i=document.createElement('input');i.id='altT';i.value='some words';document.body.append(i);i.focus()})()`);
  await altKey('ArrowLeft',37);const inBox=await cur();await js(`document.getElementById('altT').remove()`);
  ok(inBox===tops[1],'Alt+← typed in a text box doesn\'t go back ('+inBox+')');
  await js(`(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot');const h=await d.getFileHandle(${JSON.stringify(tops[1])}),t=await (await h.getFile()).text(),w=await h.createWritable();await w.write(t+'\\nINT. CHANGED OUTSIDE - DAY\\n\\nRain on the glass.\\n');await w.close()})()`);
  await js(`window.dispatchEvent(new Event('focus'))`);await sleep(800);
  ok(/CHANGED OUTSIDE/.test(await js(`document.querySelector('.cm-content').innerText`)),'a change made outside InText is picked up when the window gets focus back');
  // Alt+↑ collapses every scene to its heading, Alt+↓ opens them all again (in place of the editor's "move line")
  await js(`document.querySelector('.cm-content').focus()`);await altKey('ArrowUp',38);await sleep(200);
  const folded=await js(`document.querySelectorAll('.sfoldph').length`);
  await js(`document.querySelector('.cm-content').focus()`);await altKey('ArrowDown',40);await sleep(200);
  const unfolded=await js(`document.querySelectorAll('.sfoldph').length`);
  ok(folded>0&&unfolded===0,'Alt+↑ collapses all scenes ('+folded+' folded), Alt+↓ expands them again');
  // put it back as it was (later tests use this screenplay)
  await js(`(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot');const h=await d.getFileHandle(${JSON.stringify(tops[1])}),t=await (await h.getFile()).text(),w=await h.createWritable();await w.write(t.replace('\\nINT. CHANGED OUTSIDE - DAY\\n\\nRain on the glass.\\n',''));await w.close()})()`);
  await js(`window.dispatchEvent(new Event('focus'))`);await sleep(800);
  await infobar('f');
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='all').click()`);await sleep(400);
  ok(await js(`(document.querySelector('.bh[data-bh="/web/Pilot"] .bkind')||{}).textContent==='Series'`),'(where the Binder still says what it is for)');
  // right-click the label: choose what the Binder is for; Undefined is tinted red
  await js(`(()=>{const e=document.querySelector('.bh[data-bh="/web/Pilot"] .bkind'),r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+3,clientY:r.top+3}))})()`);await sleep(200);
  const km=await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent).join('|')`);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Undefined/.test(b.textContent)).click()`);await sleep(500);
  const undef=await js(`(()=>{const e=document.querySelector('.bh[data-bh="/web/Pilot"] .bkind');return e.textContent+'|'+e.classList.contains('undef')+'|'+getComputedStyle(e).color})()`);
  const kj=JSON.parse(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getFileHandle('binder.json')).then(f=>f.getFile()).then(f=>f.text())`));
  ok(/Feature\|Series✓\|Short\|Undefined/.test(km)&&/^Undefined\|true\|/.test(undef)&&kj.kind==='undefined','right-clicking the label under On Your Shelf changes what the Binder is for ('+km+'); Undefined is tinted ('+undef.split('|')[2]+')');
  // a screenplay made above has an episode title: leaving Series asks about it (here from the Shelf); Remove them takes it out
  ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Keep the episode titles?'`),'leaving Series from the Shelf asks about the episode titles too');
  await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Remove them').click()`);await sleep(2000);
  ok(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(async d=>{let n=0,bad=0;for await(const [k,h] of d.entries())if(/\\.fountain$/.test(k)){n++;if(/^Episode/m.test(await (await h.getFile()).text()))bad++}return n>0&&!bad})`),
    'Remove them takes the episode fields out of the screenplays');
  await js(`(()=>{const e=document.querySelector('.bh[data-bh="/web/Pilot"] .bkind'),r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+3,clientY:r.top+3}))})()`);await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Series/.test(b.textContent)).click()`);await sleep(500);
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='this').click()`);await sleep(300);
  // alignment: file and folder names at the top level start at the same place; the Binder's name isn't squeezed by its buttons
  ok(await js(`(()=>{const ls=[...document.querySelectorAll('#list > .fr .fn')].map(e=>Math.round(e.getBoundingClientRect().left));return ls.length>1&&new Set(ls).size===1})()`),'file and folder names line up in the Binder tab');
  ok(await js(`(()=>{const b=document.querySelector('#list .hint[data-bin] b');return b&&b.scrollWidth<=b.clientWidth})()`),'the Binder\'s name has a line of its own, not cut short by its buttons');
  // what the Binder is for shows beside its name under On Your Shelf
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='all').click()`);await sleep(600);
  ok(await js(`(document.querySelector('.bh[data-bh="/web/Pilot"] .bkind')||{}).textContent==='Series'`),'On Your Shelf labels the Binder with what it\'s for (Series)');
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='this').click()`);await sleep(300);
  ok(bar.shown&&bar.below&&bar.left&&bar.right,'This Binder has Backups at the bottom left and the settings gear at the bottom right');
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='all').click()`);await sleep(300);
  ok(await js(`document.getElementById('bbar').hidden`),'(not under On Your Shelf)');
  await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='this').click()`);await sleep(300);
  await js(`(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot');const w=await (await d.getFileHandle('Gone soon.md',{create:true})).createWritable();await w.write('bye');await w.close()})()`);await click('#bbRef');await sleep(800);   // (the Infodrawer is open: Refresh shows the new file, as a person would do)
  await click('#list .fr[data-rel="Gone soon.md"] .mo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Delete/.test(b.textContent)).click()`);await answer();await sleep(1200);
  await infobar('f');
  await click('#bbSet');await until(`!document.getElementById('bsetd').hidden&&/in the InText Trash/.test(document.getElementById('bsTrash').textContent)`);
  ok(await js(`/^1 item removed from this Binder is in the InText Trash\./.test(document.getElementById('bsTrash').textContent)&&!document.getElementById('bsRestore').hidden`),'Binder Settings shows what of this Binder is in the Trash, with Restore…');
  await click('#bsetX');await sleep(200);
  await seen(`!document.getElementById('bbTrash').classList.contains('empty')`,3000);
  ok(await js(`(()=>{const b=document.getElementById('bbTrash'),s=getComputedStyle(b);return !b.classList.contains('empty')&&s.color==='rgb(192, 57, 43)'&&s.borderTopColor==='rgb(192, 57, 43)'&&s.backgroundColor!=='rgb(192, 57, 43)'})()`),'Empty Trash, in the middle of the bottom bar, is outlined in red (filled only under the pointer) while there\'s something to empty');
  await click('#bbTrash');await until(`!document.getElementById('ask').hidden`);
  ok(await js(`/can’t be undone/.test(document.getElementById('askM').textContent)&&document.getElementById('askOk').textContent==='Delete for good'`),'Empty Trash says it can\'t be undone and asks');
  await click('#askOk');await sleep(1500);
  ok(!(await stored()).some(p=>/^\.intext-trash\/[^/]+\/Gone soon\.md$/.test(p)),'yes deletes it from the Trash for good');

  // Character Cards and Scene Cards, from the Binder's ⋯ in the Infodrawer's Binder tab
  await js(`document.getElementById('sh').click()`);await sleep(300);
  await click('.cm-content');await js(`(()=>{const v=document.querySelector('.cm-content');v.focus()})()`);
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'End',code:'End',windowsVirtualKeyCode:35,modifiers:2});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35,modifiers:2});
  await send('Input.insertText',{text:'\n\nINT. DINER - NIGHT\n\nMAYA\nWe close at two.\n\nWAITRESS\nMore coffee?\n\nEXT. ROOF - DAWN\n\nMAYA (CONT\'D)\nAgain?\n'});await sleep(2500);
  await infobar('f');
  const scriptRel=await js(`(document.querySelector('#list .fr.cur')||{dataset:{}}).dataset.rel`);   // the screenplay just written in
  await click('#list .hint .bmo');await sleep(200);
  ok(await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent).join('|')==='Rename…|Create Character Cards…|Create Scene Cards…|Make a Bible…'`),'a Binder\'s ⋯ in the Infodrawer offers Rename…, Create Character Cards…, Create Scene Cards… and (not in a Bible) Make a Bible… and Create Scene Cards…');
  // The backup schedule, in Binder Settings (the gear): by age or by number, kept in the Binder's .binder/binder.json
  await js(`document.body.click()`);await sleep(200);await click('#bbSet');await until(`!document.getElementById('bsetd').hidden`);await sleep(300);
  ok(await js(`getComputedStyle(document.getElementById('bsBible')).display==='none'&&!document.getElementById('bsKinds').hidden`),'Binder Settings for a Binder that isn’t in a Bible shows no season number (hidden means hidden)');
  // on a touch screen, a settings panel opens without the caret in a text field (that would bring up the keyboard)
  {
    const typedFirst=await js(`document.activeElement.tagName`);
    await js(`document.getElementById('bsetX').click()`);await sleep(400);
    await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});   // (a touch screen: hover none, pointer coarse)
    const coarse=await js(`matchMedia('(hover: none) and (pointer: coarse)').matches`);
    await js(`document.getElementById('bbSet').click()`);await until(`!document.getElementById('bsetd').hidden`);await sleep(400);
    const touchFirst=await js(`document.activeElement.tagName+' '+(document.getElementById('bsetd').contains(document.activeElement))`);
    await send('Emulation.setTouchEmulationEnabled',{enabled:false});
    ok(coarse&&typedFirst==='INPUT'&&touchFirst==='BUTTON true','with a mouse Binder Settings starts in its first box; on a touch screen on a button instead ('+typedFirst+' / '+touchFirst+')');
  }
  const bk0=await js(`document.getElementById('bsAge').checked&&document.getElementById('bsDays').value==='30'&&document.getElementById('bsKeep').value==='50'`);
  await js(`(()=>{const k=document.getElementById('bsKeep');k.value='25';k.dispatchEvent(new Event('input'))})()`);
  const bk1=await js(`document.getElementById('bsCount').checked`);
  await js(`document.getElementById('bsRuleGo').click()`);await sleep(800);
  const bj=await js(`(async()=>{const f=await (await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getFileHandle('binder.json')).getFile();return JSON.parse(await f.text())})()`);
  ok(bk0&&bk1&&bj.backups&&bj.backups.mode==='count'&&bj.backups.keep===25&&bj.app==='InText','Binder Settings has the backup schedule; typing a number picks its option, and Save schedule keeps it in .binder/binder.json');
  await click('#bsetX');await sleep(200);
  // Backups: the list of backups; one opens in Compare, and ‹ All backups goes back
  await js(`(async()=>{const d=await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getDirectoryHandle('backups',{create:true});const w=await (await d.getFileHandle(${JSON.stringify(scriptRel.replace(/\.fountain$/,'')+' 2026-11-01 10-00-00.fountain')},{create:true})).createWritable();await w.write('INT. OLD - DAY\\n');await w.close()})()`);
  await click('#bbBk');await until(`!document.getElementById('bkld').hidden`);await sleep(400);
  const nbk=await js(`document.querySelectorAll('#bklList .bkr').length`);
  ok(nbk>=1&&await js(`/Backups of Pilot/.test(document.getElementById('bklH').textContent)`),'Backups lists the Binder\'s backups ('+nbk+')');
  await js(`document.querySelector('#bklList .bkr[data-rel="${scriptRel}"]').click()`);await until(`!document.getElementById('cmpd').hidden`);
  ok(await js(`document.getElementById('bkld').hidden&&!document.getElementById('cmpAll').hidden&&!!document.getElementById('cmpRestore')`),'choosing one opens it in Compare With a Backup, with Restore and ‹ All backups');
  await click('#cmpAll');await until(`!document.getElementById('bkld').hidden`);
  ok(await js(`document.getElementById('cmpd').hidden`),'‹ All backups goes back to the list');
  await click('#bklX');await sleep(200);
  if(await js(`!document.getElementById('auditd').hidden`)){await js(`document.getElementById('auditX').click()`);await sleep(300)}   // (nothing to thin here, but the audit may have other findings)
  await click('#list .hint .bmo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Character/.test(b.textContent)).click()`);
  await until(`!document.getElementById('cardd').hidden`);await sleep(400);
  const pick=await js(`[...document.querySelectorAll('#cardList label')].map(l=>l.querySelector('span').firstChild.textContent+':'+l.querySelector('input').checked).join(',')`);
  ok(/Maya:true/.test(pick)&&/Waitress:false/.test(pick),'it lists the characters, with only proper names ticked (Maya yes, Waitress no): '+pick);
  await click('#cardGo');await sleep(2000);
  let st=await stored();
  ok(st.includes('Pilot/.binder/cards/Pilot-charcards.md')&&!st.some(p=>/^Pilot\/Characters\/.*charcards/.test(p)),'it also makes the list of cards, named after the Binder, in .binder/cards (out of the Binder tab): Pilot-charcards.md');
  ok(await js(`!document.getElementById('board').hidden&&document.getElementById('sc').hidden&&!document.body.classList.contains('open')&&[...document.querySelectorAll('#boardGrid .fc h3 .nm')].some(h=>h.textContent==='Maya')`),'the list opens in the main window as a grid of cards, the Infodrawer out of the way (Maya\'s is there)');
  await click('#boardEdit');await sleep(400);
  ok(await js(`document.getElementById('board').hidden&&!document.getElementById('sc').hidden&&!document.getElementById('boardShow').hidden&&/cards/.test(document.querySelector('.cm-content').textContent)&&/•.Maya/.test(document.querySelector('.cm-content').textContent)`),'Edit list shows it as text, a line per card (the link\'s address hidden, as Markdown is)');
  await click('#boardShow');await sleep(500);
  ok(await js(`(()=>{const t=[...document.querySelectorAll('#boardGrid .fc')].find(c=>c.querySelector('h3 .nm').textContent==='Maya');return t&&[...t.querySelectorAll('.qa .q')].map(q=>q.textContent).join('|')==='Who are they?|What do they want?|What’s keeping them from getting it?|What must they do to get what they want (or do they)?'&&t.querySelectorAll('.qa .na').length===4&&[...t.querySelectorAll('h3 .crole')].map(r=>r.textContent).join()==='Lead'&&![...t.querySelectorAll('dt')].some(d=>d.textContent==='Role')})()`),'a Character Card\'s tile shows the role beside the name, and its four questions, not answered yet');
  // one column (a phone): tapping a card's header folds it; tapping it again unfolds it
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:true});await sleep(700);
  ok(await js(`document.getElementById('boardGrid').classList.contains('one')`),'on a phone the cards stand in one column');
  await click('#boardGrid [data-card="Characters/Maya.md"] h3');await sleep(300);
  ok(await js(`(()=>{const c=document.querySelector('#boardGrid [data-card="Characters/Maya.md"]');return c.classList.contains('fold')&&getComputedStyle(c.querySelector('.qa')).display==='none'&&!document.getElementById('board').hidden})()`),'tapping a card\'s header folds it to the header (and doesn\'t open it)');
  await click('#boardGrid [data-card="Characters/Maya.md"] h3');await sleep(300);
  ok(await js(`!document.querySelector('#boardGrid [data-card="Characters/Maya.md"]').classList.contains('fold')`),'tapping it again unfolds it');
  // (waits for what's on screen rather than a fixed time: after the window goes back to full size, and after the card opens,
  // the layout takes a moment to settle, and a click during it can land on the header instead)
  await send('Emulation.clearDeviceMetricsOverride');
  ok(await seen(`!document.getElementById('boardGrid').classList.contains('one')`,4000),'side by side again on a wide screen, where headers don\'t fold');
  await sleep(500);
  // Card color: right-click a card › Card color › Blue; it's drawn at once and written on the card's line of the list
  const rmaya=`(()=>{const e=document.querySelector('#boardGrid [data-card="Characters/Maya.md"]'),r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}))})()`;
  await js(rmaya);await sleep(250);
  const cmenu=await js(`[...document.querySelectorAll('#ctx .ch, #ctx button')].map(b=>b.textContent).join('|')`);
  ok(cmenu==='Card color|Red|Yellow|Blue|Green|Orange|Purple|Gray|Brown|No color'&&await js(`document.querySelectorAll('#ctx .csw').length===8&&[...document.querySelectorAll('#ctx button')].pop().disabled`),'right-clicking a card offers Card color: the eight colors with swatches, and No color (off while it has none): '+cmenu);
  ok(await js(`document.querySelector('#boardGrid [data-card="Characters/Maya.md"]').classList.contains('picking')`),'the card the menu is for is ringed while it\'s open');
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Blue').click()`);await sleep(500);
  ok(await js(`!document.querySelector('#boardGrid .picking')`),'…and the ring goes when the menu closes');
  ok(await js(`(()=>{const c=document.querySelector('#boardGrid [data-card="Characters/Maya.md"]');return c.dataset.color==='blue'&&getComputedStyle(c).backgroundColor==='rgb(218, 230, 247)'})()`),'the card turns blue: the pastel blue in the light theme');
  await sleep(1800);
  const clist=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('cards')).then(d=>d.getFileHandle('Pilot-charcards.md')).then(f=>f.getFile()).then(f=>f.text())`);
  ok(/Maya\.md>\) <!-- color: blue -->/.test(clist),'the color is saved on Maya\'s line of the list note');
  await js(rmaya);await sleep(250);
  ok(await js(`/✓/.test([...document.querySelectorAll('#ctx button')].find(b=>b.textContent.startsWith('Blue')).textContent)`),'the menu marks the card\'s color');
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='No color').click()`);await sleep(500);
  ok(await js(`!document.querySelector('#boardGrid [data-card="Characters/Maya.md"]').dataset.color`),'No color takes it off');
  // a card whose note is gone: choosing it offers Remove from list, which takes its line out of the list
  await click('#boardEdit');await sleep(400);await js(`document.querySelector('.cm-content').focus()`);
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'End',code:'End',windowsVirtualKeyCode:35,modifiers:2});   // Ctrl+End
  await send('Input.insertText',{text:'\n- [Ghost](<../../Characters/Ghost.md>)'});await sleep(300);
  await click('#boardShow');await sleep(900);
  ok(await js(`(()=>{const g=document.querySelector('#boardGrid button.fc.gone[data-gone]');return !!g&&/take it off this list/.test(g.textContent)})()`),'a missing card says so, and that choosing it takes it off the list');
  await js(`document.querySelector('#boardGrid button.fc.gone').click()`);await until(`!document.getElementById('ask').hidden`);
  const gq=await js(`document.getElementById('ask').innerText`);await js(`document.getElementById('askOk').click()`);await sleep(900);
  ok(/Ghost/.test(gq)&&/Remove from list/.test(gq)&&await js(`!document.querySelector('#boardGrid .fc.gone')`),'Remove from list takes the missing card\'s line out (the other cards stay)');
  await sleep(300);
  await click('#boardGrid [data-card="Characters/Maya.md"]');
  ok(await seen(`document.getElementById('board').hidden&&/Maya/.test(document.querySelector('.cm-content').innerText)&&!document.getElementById('cardMore').hidden`,6000),'clicking a card opens it, with More questions');
  await js(`document.getElementById('cardMore').scrollIntoView({block:'center',behavior:'instant'})`);await sleep(400);
  await click('#cardMore');await sleep(1800);
  const maya=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Characters')).then(d=>d.getFileHandle('Maya.md')).then(f=>f.getFile()).then(f=>f.text())`);
  ok(/## How do they see themselves\?[\s\S]*## What is their biggest fear\?\n\n\n## Notes/.test(maya)&&await js(`document.getElementById('cardMore').hidden`),'More questions adds the other nine to the card (and goes once it has them all)');
  await infobar('f');
  ok(st.includes('Pilot/Characters/Maya.md')&&!st.some(p=>/Waitress/.test(p)),'Create makes Pilot › Characters › Maya.md, and nothing for the unticked Waitress');
  ok(/^# Maya\n[\s\S]*Scenes:\*\* 1ˢ, 2ˢ  \(ˢ speaks\)\n[\s\S]*#character/.test(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Characters')).then(d=>d.getFileHandle('Maya.md')).then(f=>f.getFile()).then(f=>f.text())`)),'the card holds what the screenplay says about Maya (two speeches), tagged #character');
  await click('#list .hint .bmo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Scene/.test(b.textContent)).click()`);
  await until(`!document.getElementById('cardd').hidden`);await sleep(400);
  ok(await js(`document.getElementById('cardH').textContent==='Create Scene Cards'&&document.querySelectorAll('#cardList input:checked').length>=2&&document.getElementById('cardProperL').hidden`),'Create Scene Cards lists every scene, all ticked');
  await click('#cardGo');await sleep(2000);
  st=await stored();
  ok(st.some(p=>/^Pilot\/\.binder\/cards\/.+-scncards\.md$/.test(p))&&await js(`document.querySelectorAll('#boardGrid .fc').length>=2`),'Scene Cards get their list too (<title>-scncards.md), shown as a grid');
  await infobar('f');
  ok(st.some(p=>/^Pilot\/Scenes\/.+ Scn 1\.md$/.test(p))&&st.some(p=>/^Pilot\/Scenes\/.+ Scn 2\.md$/.test(p)),'and makes Pilot › Scenes › <title> Scene 1.md, <title> Scene 2.md …');
  await click('#list .hint .bmo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Character/.test(b.textContent)).click()`);
  await until(`!document.getElementById('cardd').hidden`);await sleep(400);
  ok(await js(`(()=>{const l=[...document.querySelectorAll('#cardList label')].find(l=>/Maya/.test(l.textContent));return l&&l.querySelector('input').disabled&&/already has a card/.test(l.textContent)})()`),'opened again, Maya shows "already has a card": an existing card is never written over');
  // a list made under the old name (Character Cards.md) is renamed, with the writer's changes, the next time cards are made
  // (as earlier versions made it: in the Characters folder, its links beside it)
  await js(`(async()=>{const p=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot'),cd=await (await p.getDirectoryHandle('.binder')).getDirectoryHandle('cards'),d=await p.getDirectoryHandle('Characters');const t=await (await (await cd.getFileHandle('Pilot-charcards.md')).getFile()).text();await cd.removeEntry('Pilot-charcards.md');const w=await (await d.getFileHandle('Character Cards.md',{create:true})).createWritable();await w.write(t.split('../../Characters/').join('').replace('#cards','my own line\\n\\n#cards'));await w.close();await d.removeEntry('Maya.md')})()`);
  await click('#cardX');await sleep(200);
  await click('#list .hint .bmo');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Character/.test(b.textContent)).click()`);
  await until(`!document.getElementById('cardd').hidden`);await sleep(400);
  await click('#cardGo');await sleep(2000);
  {const st2=await stored(),lt=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('cards')).then(d=>d.getFileHandle('Pilot-charcards.md')).then(f=>f.getFile()).then(f=>f.text())`);
   ok(st2.includes('Pilot/.binder/cards/Pilot-charcards.md')&&!st2.includes('Pilot/Characters/Character Cards.md')&&/my own line/.test(lt)&&/\]\(<\.\.\/\.\.\/Characters\/Maya\.md>\)/.test(lt),'a list from before (Characters › Character Cards.md) moves to .binder/cards as Pilot-charcards.md, its links rewritten, keeping what was added to it');}
  // the Binder tab: Characters and Scenes are card folders, one row each with its own icon and no files under it
  await infobar('f');
  ok(await js(`(()=>{const c=document.querySelector('#list .fr[data-rel="Characters"]'),s=document.querySelector('#list .fr[data-rel="Scenes"]');return c&&s&&c.dataset.cards==='characters'&&s.dataset.cards==='scenes'&&c.querySelector('.ficon.cards svg')&&s.querySelector('.ficon.cards svg')&&c.querySelector('.ficon').innerHTML!==s.querySelector('.ficon').innerHTML&&!document.querySelector('#list .kids.open .fr[data-rel^="Characters/"]')&&!document.querySelector('#list .fr[data-rel^=".binder"]')&&!c.classList.contains('open')})()`),'Characters and Scenes show as card folders, each with its own icon, folded (their cards not showing; the lists never listed)');
  await click('#list .fr[data-rel$=".fountain"]');await sleep(1200);                    // a screenplay open (Create left the grid open)
  await infobar('f');
  // a real double-click: two presses, the second with clickCount 2 (as a mouse sends them)
  const dbl=async sel=>{const b=await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=e.getBoundingClientRect();return {x:r.left+Math.min(r.width/2,60),y:r.top+r.height/2}})()`);
    for(const n of [1,2])for(const t of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type:t,x:b.x,y:b.y,button:'left',clickCount:n});};
  await dbl('#list .fr[data-rel="Characters"]');await sleep(900);
  ok(await js(`(()=>{const r=document.querySelector('#list .fr[data-rel="Characters"]'),k=r.nextElementSibling;const rows=[...k.querySelectorAll('.fr.card')].map(x=>x.dataset.rel+'='+x.querySelector('.fn').textContent);return r.classList.contains('open')&&k.classList.contains('open')&&rows.join()==='Characters/Maya.md=Maya'&&document.getElementById('board').hidden})()`),'a double-click unfolds the cards its list links to, under it (and doesn\'t open the grid)');
  await click('#list .fr.card[data-rel="Characters/Maya.md"]');await sleep(1200);
  ok(await js(`/Maya/.test(document.querySelector('.cm-content').textContent)&&document.getElementById('board').hidden`),'a card there opens like any note');
  await infobar('f');
  ok(await js(`document.querySelector('#list .fr[data-rel="Characters"]').classList.contains('open')&&document.querySelector('#list .fr.card.cur[data-rel="Characters/Maya.md"]')`),'it stays unfolded, the open card marked');
  await dbl('#list .fr[data-rel="Characters"]');await sleep(900);
  ok(await js(`!document.querySelector('#list .fr[data-rel="Characters"]').classList.contains('open')&&!document.querySelector('#list .fr[data-rel="Characters"]').nextElementSibling.classList.contains('open')`),'a second double-click folds it again');
  await click('#list .fr[data-rel="Characters"] .tg');await sleep(500);
  ok(await js(`document.querySelector('#list .fr[data-rel="Characters"]').classList.contains('open')&&document.getElementById('board').hidden`),'a click on its arrow unfolds it at once (and doesn\'t open the grid)');
  await dbl('#list .fr[data-rel="Characters"] .tg');await sleep(700);
  ok(await js(`!document.querySelector('#list .fr[data-rel="Characters"]').classList.contains('open')&&document.getElementById('board').hidden`),'a double-click on the arrow counts once (folds it), with no flicker back');
  await click('#list .fr[data-rel="Characters"]');await sleep(1600);
  ok(await js(`!document.getElementById('board').hidden&&document.getElementById('boardH').textContent==='Character Cards'&&!!document.querySelector('#boardGrid [data-card="Characters/Maya.md"]')`),'a single click opens the Character Cards grid, its cards found through the rewritten links');
  await infobar('f');
  ok(await js(`document.querySelector('#list .fr[data-rel="Characters"]').classList.contains('cur')`),'while its grid is open, the folder is marked as the open one');
  await click('#list .fr[data-rel="Scenes"]');await sleep(1600);
  ok(await js(`!document.getElementById('board').hidden&&/Scene Cards/.test(document.getElementById('boardH').textContent)`),'and a click on Scenes opens the Scene Cards');
  await js(`document.getElementById('sh').click()`);await sleep(300);
  // a character's role is kept with the screenplay, in the Binder's .binder/styles (back to the screenplay first)
  await infobar('f');
  await click('#list .fr[data-rel="'+scriptRel+'"]');await sleep(1200);
  await infobar('c');await until(`!!document.querySelector('#list .role[data-role="MAYA"]')`,5000);   // (drawn once the screenplay is read)
  await click('#list .role[data-role="MAYA"]');await sleep(200);
  await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Main').click()`);await sleep(800);
  ok(await js(`(async()=>{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder');const st=await d.getDirectoryHandle('styles');for await(const [n,h] of st.entries()){const j=JSON.parse(await (await h.getFile()).text());if(j.roles&&j.roles.MAYA==='main')return true}return false})()`),'a role (Maya: Main) is kept in the Binder, in .binder/styles beside the screenplay\'s fonts and sizes');
  await sleep(600);
  ok(/\n- \*\*Role:\*\* Lead, Main\n/.test(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Characters')).then(d=>d.getFileHandle('Maya.md')).then(f=>f.getFile()).then(f=>f.text())`)),'and Maya\'s card follows: Role: Lead, Main');
  // A card beside the screenplay: right-click a cue or a scene heading › Open Character Card (Maya has one by now) or
  // Create and Open (the Waitress, a description, gets no card from Create Character Cards by default)
  {
    await js(`document.getElementById('sh').click()`);await sleep(300);
    const menuAt=async t=>{await js(`[...document.querySelectorAll('.cm-line')].find(x=>x.textContent.replace(/^[▾▸]/,'')===${JSON.stringify(t)}).scrollIntoView({block:'center',behavior:'instant'})`);await sleep(600);await js(`(()=>{const l=[...document.querySelectorAll('.cm-line')].find(x=>x.textContent.replace(/^[▾▸]/,'')===${JSON.stringify(t)});const g=document.createRange();g.selectNodeContents(l);const r=g.getClientRects()[0];l.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()`);await sleep(500);return js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`)};
    const fileIn=(dir,name)=>js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle(${JSON.stringify(dir)})).then(d=>d.getFileHandle(${JSON.stringify(name)})).then(f=>f.getFile()).then(f=>f.text()).catch(()=>null)`);
    const m1=await menuAt('MAYA');
    ok(m1.includes('Open Character Card'),'a character’s cue offers Open Character Card when there is one ('+m1.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Open Character Card').click()`);await until(`!document.getElementById('cardp').hidden`);await sleep(300);
    ok(await js(`document.getElementById('cardpT').textContent==='Character Card'&&document.getElementById('cardpT').title==='Maya'&&/Maya/.test(document.querySelector('#cardpEd .cm-content').innerText)`),'it opens in a panel beside the screenplay, which stays as it was underneath');
    await js(`(()=>{const c=document.querySelector('#cardpEd .cm-content');c.focus()})()`);
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'End',code:'End',windowsVirtualKeyCode:35,modifiers:2});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35,modifiers:2});
    await send('Input.insertText',{text:'\nAllergic to cats.'});await sleep(1500);
    ok(/Allergic to cats\./.test(await fileIn('Characters','Maya.md')),'what’s typed in the card is saved to its file, a moment after typing stops');
    const m2=await menuAt('WAITRESS');const had=!!(await fileIn('Characters','Waitress.md'));
    ok(had?m2.includes('Open Character Card'):m2.includes('Create and open Character Card'),'a character with no card yet: Create and open Character Card ('+m2.join('|')+')');
    if(!had){
      await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Create and open Character Card').click()`);await sleep(1500);
      const w=await fileIn('Characters','Waitress.md'),list=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('cards')).then(async d=>{let t='';for await(const [n,h] of d.entries())if(/charcards/.test(n))t+=await (await h.getFile()).text();return t})`);
      ok(w&&/#character/.test(w)&&/Waitress\.md/.test(list)&&await js(`document.getElementById('cardpT').title==='Waitress'`),'Create and Open makes the card as Create Character Cards would, adds it to the card list, and shows it (the panel switches to it)');
    }
    // (the panel now shows the Waitress's card) Keys typed in the card stay in the card: Alt+↑ moves its line, the screenplay
    // keeps its scenes open, and Alt+← doesn't take the screenplay away
    {
      const press=async(key,code,vk,mod)=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,windowsVirtualKeyCode:vk,modifiers:mod||0});await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,modifiers:mod||0});await sleep(250)};
      await js(`document.querySelector('#cardpEd .cm-content').focus()`);
      await press('End','End',35,2);await send('Input.insertText',{text:'\nline one\nline two'});await sleep(200);
      const shut0=await js(`document.querySelectorAll('.sfold.shut').length`);await press('ArrowUp','ArrowUp',38,1);
      const card=await js(`document.querySelector('#cardpEd .cm-content').innerText`),shut=await js(`document.querySelectorAll('.sfold.shut').length`);
      await press('ArrowLeft','ArrowLeft',37,1);
      ok(/line two\s*\n\s*line one/.test(card)&&shut===shut0&&await js(`!document.getElementById('cardp').hidden&&document.getElementById('splash').classList.contains('closed')`),
        'Alt+↑ in the card moves the card’s line, not the screenplay’s scenes; Alt+← leaves the screenplay where it is ('+JSON.stringify([shut0,shut,card.slice(-40)])+')');
      // right-click in the card: InText's menu, with the card's own items (no Force element; a picture can go in a card as in any note)
      await js(`(()=>{const l=[...document.querySelectorAll('#cardpEd .cm-line')].find(x=>x.textContent==='line one');const g=document.createRange();g.selectNodeContents(l);const r=g.getClientRects()[0];l.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))})()`);await sleep(500);
      const cm=await js(`document.getElementById('ctx').hidden?[]:[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`);
      ok(cm.some(x=>/^Undo/.test(x))&&cm.some(x=>/^Insert picture here/.test(x))&&!cm.some(x=>/Force element|Add comment/.test(x)),'right-click in the card opens InText’s menu for a note ('+cm.join('|')+')');
      await js(`document.body.click()`);await sleep(200);await js(`window.intextBack&&!document.getElementById('ctx').hidden&&window.intextBack()`);await sleep(200);
      // the card changes on disk while it's open: one question, however much is typed meanwhile, and nothing else waits for it
      await sleep(1200);
      await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Characters')).then(d=>d.getFileHandle('Waitress.md')).then(async f=>{const t=(await (await f.getFile()).text()).trimEnd();const w=await f.createWritable();await w.write(t+' (changed on another device)\\n');await w.close()})`);
      await js(`document.querySelector('#cardpEd .cm-content').focus()`);await press('End','End',35,2);
      await send('Input.insertText',{text:' mine A'});await sleep(1500);
      const asked1=await js(`!document.getElementById('mgd').hidden&&document.getElementById('mgH').textContent==='This card changed outside InText'`);
      await js(`document.querySelector('#cardpEd .cm-content').focus()`);await press('End','End',35,2);await send('Input.insertText',{text:' and B'});await sleep(1500);
      // (what was typed since changed the place asked about: it's asked anew, once)
      await js(`document.querySelector('#mgList input[value="mine"]').click();document.getElementById('mgOk').click()`);await sleep(1200);
      await js(`(()=>{const i=document.querySelector('#mgList input[value="mine"]');if(i){i.click();document.getElementById('mgOk').click()}})()`);await sleep(1800);
      const again=await js(`!document.getElementById('mgd').hidden`);
      const disk=await fileIn('Characters','Waitress.md');
      ok(asked1&&!again&&/mine A and B/.test(disk)&&!/another device/.test(disk),'a card changed elsewhere asks about the place both changed; Mine saves everything typed meanwhile ('+JSON.stringify([asked1,again])+')');
      // the window gets smaller: the panel moves back inside it
      await js(`(()=>{const p=document.getElementById('cardp');p.style.right='auto';p.style.left=(innerWidth-p.offsetWidth-10)+'px'})()`);
      const W=await js('innerWidth'),H=await js('innerHeight');
      await send('Emulation.setDeviceMetricsOverride',{width:W-300,height:H,deviceScaleFactor:1,mobile:false});await sleep(400);
      const inside=await js(`(()=>{const r=document.getElementById('cardp').getBoundingClientRect();return r.right<=innerWidth+1&&r.left>=0})()`);
      await send('Emulation.clearDeviceMetricsOverride');await sleep(300);
      ok(inside,'when the window gets smaller, the card panel moves back inside it');
    }
    const m3=await menuAt('EXT. ROOF - DAWN');
    ok(m3.some(x=>/^(Open|Create and open) Scene Card$/.test(x)),'a scene heading offers its Scene Card ('+m3.join('|')+')');
    await js(`document.body.click()`);await sleep(200);
    await js(`document.querySelector('#cardpEd .cm-content').focus()`);await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(400);
    ok(await js(`document.getElementById('cardp').hidden`),'Escape closes the card');
    const esc=async()=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(300)};
    const shut=async()=>{if(!(await js(`document.getElementById('cardp').hidden`))){await js(`document.querySelector('#cardpEd .cm-content').focus()`);await esc()}};
    // The Characters tab: clicking a name opens that character's card (a name with no card yet offers to make one first)
    await infobar('c');await sleep(300);
    await js(`[...document.querySelectorAll('#list .ch .chh .rn')].find(b=>b.dataset.rn==='MAYA').click()`);
    ok(await seen(`!document.getElementById('cardp').hidden&&document.getElementById('cardpT').title==='Maya'`),'clicking Maya in the Characters tab opens her Character Card beside the screenplay');
    await shut();
    // a character with no card yet (the Waitress's card taken away): a click offers to make it, and never makes it on its own
    await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Characters')).then(d=>d.removeEntry('Waitress.md'))`);
    await js(`[...document.querySelectorAll('#list .ch .chh .rn')].find(b=>b.dataset.rn==='WAITRESS').click()`);await sleep(500);
    ok(await js(`document.getElementById('cardp').hidden&&!document.getElementById('ctx').hidden&&[...document.querySelectorAll('#ctx button')].map(b=>b.textContent).join('|')==='Create and open Character Card'`)&&!(await fileIn('Characters','Waitress.md')),
      'clicking a character with no card offers Create and open Character Card (nothing is made yet)');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Create and open Character Card').click()`);
    ok(await seen(`!document.getElementById('cardp').hidden&&document.getElementById('cardpT').title==='Waitress'`)&&!!(await fileIn('Characters','Waitress.md')),'and Create and open makes the card and shows it');
    await shut();
    // (opening a card stepped the drawer aside where it covers the page: a writer tabbing to a name has it open)
    await js(`document.body.classList.add('open')`);await sleep(400);
    await js(`(()=>{const n=document.querySelector('#list .ch .chh .rn[data-rn="MAYA"]');n.focus()})()`);
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    ok(await js(`(()=>{const n=document.querySelector('#list .ch .chh .rn');return n.tabIndex===0&&n.getAttribute('role')==='button'})()`)&&await seen(`!document.getElementById('cardp').hidden&&document.getElementById('cardpT').title==='Maya'`),
      'the names are tab stops, and Enter on one opens its card');
    await shut();
  }
  await js(`document.getElementById('sh').click()`);await sleep(300);
  // renaming a character (Find and replace from the Characters tab, Replace all) offers to rename their card too
  const renameChar=async(from,to)=>{
    await infobar('c');
    await js(`(()=>{const e=document.querySelector('#list [data-rn="${from}"]'),r=e.getBoundingClientRect();e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+5,clientY:r.top+5}))})()`);await sleep(200);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Find and replace/.test(b.textContent)).click()`);await sleep(300);
    await js(`(()=>{const i=document.querySelector('.cm-search input[name=replace]');i.value=${JSON.stringify(to)};i.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.cm-search button[name=replaceAll]').click()})()`);
    await until(`!document.getElementById('ask').hidden`);const t=await js(`document.getElementById('askT').textContent`);
    await js(`[...document.querySelectorAll('#ask button')].find(b=>b.textContent==='Rename the card').click()`);await sleep(1500);
    await js(`(document.querySelector('.cm-search button[name=close]')||{click(){}}).click()`);return t;};
  const charDir=()=>js(`(async()=>{const d=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('Characters');const o={};for await(const [n,h] of d.entries())if(h.kind==='file')o[n]=await (await h.getFile()).text();return JSON.stringify(o)})()`).then(JSON.parse);
  const charList=()=>js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('cards')).then(d=>d.getFileHandle('Pilot-charcards.md')).then(f=>f.getFile()).then(f=>f.text())`);
  {const q=await renameChar('MAYA','ROSA');const cd=await charDir(),cl=await charList();
   ok(q==='Rename Maya’s card too?'&&cd['Rosa.md']&&/^# Rosa\n/.test(cd['Rosa.md'])&&!cd['Maya.md']&&/\[Rosa\]\(<\.\.\/\.\.\/Characters\/Rosa\.md>\)/.test(cl)&&!/Maya\.md/.test(cl),'renaming MAYA to ROSA with Replace all offers to rename her card: Rosa.md, titled Rosa, and the card list follows ('+q+')');
   await renameChar('ROSA','MAYA');const cd2=await charDir();
   ok(cd2['Maya.md']&&/^# Maya\n/.test(cd2['Maya.md'])&&!cd2['Rosa.md']&&/Characters\/Maya\.md/.test(await charList()),'and back again');}

  // Title pages: a malformed one gets the repair panel; a lone "Title:" and text above a title page get ⚠ flags
  const put=(name,text)=>js(`(async()=>{const d=await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot');const w=await (await d.getFileHandle(${JSON.stringify(name)},{create:true})).createWritable();await w.write(${JSON.stringify(text)});await w.close();return true})()`);
  const read=name=>js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle(${JSON.stringify(name)})).then(f=>f.getFile()).then(f=>f.text())`);
  const choose=label=>js(`(()=>{const b=[...document.querySelectorAll('#ask button')].find(b=>b.textContent===${JSON.stringify(label)});if(!b)return false;b.click();return true})()`);
  // (a file in a folder: the folder is unfolded first, as a writer would)
  // two screenplays at the top of Pilot: opening it offers Old Drafts; these tests keep them where they are
  let draftsAsked=0;
  // the structure audit's panel comes first (main.js runAudit): the first time, check its button, then "Leave it"
  let auditSeen=0,auditUi=null;
  const leaveAudit=async()=>{
    if(!(await js(`!document.getElementById('auditd').hidden`)))return;
    if(!auditSeen++)auditUi=await js(`(()=>{const b=[...document.querySelectorAll('#auditList input[type=checkbox]')],go=document.getElementById('auditGo');const first=go.textContent;if(b.length<2)return {first,n:b.length};b[0].click();const after=go.textContent;b[0].click();return {first,after,n:b.length,groups:[...document.querySelectorAll('#auditList h3')].map(h=>h.textContent),texts:[...document.querySelectorAll('#auditList span')].map(x=>x.textContent)}})()`);
    await js(`document.getElementById('auditX').click()`);await sleep(400);
  };
  const keepDrafts=async()=>{await leaveAudit();if(await js(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Move older drafts?'`)){await js(`[...document.querySelectorAll('#ask button')].find(b=>b.textContent==='Keep them here').click()`);draftsAsked++;await sleep(300)}};
  const openFile=async name=>{await load();await click('#spRecent .rc');await sleep(1500);await keepDrafts();await infobar('f');
    if(name.includes('/')){const d=name.split('/')[0];if(!(await js(`document.querySelector('#list .fr[data-rel="${d}"]').classList.contains('open')`))){await click('#list .fr[data-rel="'+d+'"]');await sleep(500)}}
    await click('#list .fr[data-rel="'+name+'"]');await sleep(1500)};
  // Notes hide their Markdown like force flags: hidden on other lines, gray on the line being edited
  await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Empty folder',{create:true}))`);await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('Empty folder 2',{create:true}))`);   // for the audit to find
  await put('Hide.md','# Heading\n\nSome **bold** and _italic_ and `code`, a [link](https://example.com).\n\n> A quote\n\n- one\n- two\n\n1. first\n\nhttps://bare.example.com\n');
  await openFile('Hide.md');
  ok((await stored()).includes('Pilot/Hide.md')&&!(await stored()).includes('Pilot/Notes/Hide.md')&&auditUi.texts.some(t=>/^A note sits outside the Notes folder: Hide\.md\. Move it into Notes\.$/.test(t)),'opening the Binder moves no note on its own: the audit offers to move it into Notes ("Leave it" left it)');
  ok(auditSeen===1&&auditUi.n>=2&&auditUi.first==='Fix all'&&auditUi.after==='Fix '+(auditUi.n-1)&&auditUi.groups.includes('Folders and names'),'opening the Binder ran the structure audit: its panel lists what it found by group, all ticked ("Fix all"; unticking one makes it "Fix '+(auditUi.n-1)+'")');
  ok((await stored()).some(p=>p.startsWith('Pilot/Empty folder')),'"Leave it" changes nothing');
  ok(draftsAsked===0&&(await stored()).includes('Pilot/Untitled.fountain')&&(await stored()).includes('Pilot/Untitled 2.fountain'),'two Untitled screenplays at the top of a Series Binder: Old Drafts isn\'t offered, and both stay');
  const vis=()=>js(`[...document.querySelectorAll('#ed .cm-line')].map(l=>l.innerText.replace(/\\u00a0/g,' ').replace(/\\n/g,'')).join('|')`);
  await js(`document.activeElement&&document.activeElement.blur()`);await sleep(400);
  {const t=await vis();ok(t.startsWith('Heading||Some bold and italic and code, a link.||A quote||• one|• two||1. first||https://bare.example.com'),'a note shows no Markdown symbols on lines not being edited (a list\'s - is a bullet; numbers and bare URLs stay): '+t.slice(0,140));}
  await js(`(()=>{const v=document.querySelector('.cm-content');v.focus();const l=document.querySelectorAll('#ed .cm-line')[2];const r=document.createRange();r.setStart(l.firstChild||l,0);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`);await sleep(400);
  {const t=await vis();ok(/Some \*\*bold\*\* and _italic_ and `code`, a \[link\]\(https:\/\/example\.com\)\./.test(t)&&/^Heading\|/.test(t)&&await js(`[...document.querySelectorAll('#ed .cm-line')[2].querySelectorAll('.md-m')].length>=8`),'the line being edited shows them, in gray; the others stay hidden');}

  {const before=draftsAsked;await openFile('Hide.md');ok(draftsAsked===before,'and opening it again doesn\'t ask (same screenplays)');}
  // renames in the browser's storage: backups go along, a taken name is refused (nothing removed), capitals alone can change
  {
    const bks=()=>js(`(async()=>{const d=await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getDirectoryHandle('backups',{create:true});const o=[];for await(const [n] of d.entries())o.push(n);return o})()`);
    await js(`(async()=>{const d=await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getDirectoryHandle('.binder')).getDirectoryHandle('backups',{create:true});const w=await (await d.getFileHandle('Hide 2026-12-01 10-00-00.md',{create:true})).createWritable();await w.write('old');await w.close()})()`);
    const ren=async(rel,to)=>{await infobar('f');await click('#list .fr[data-rel="'+rel+'"] .mo');await sleep(200);await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Rename/.test(b.textContent)).click()`);await answer(to);await sleep(1200)};
    await ren('Hide.md','Seen');
    const b=await bks();
    ok((await stored()).includes('Pilot/Seen.md')&&b.includes('Seen 2026-12-01 10-00-00.md')&&!b.includes('Hide 2026-12-01 10-00-00.md'),'renaming a note in the browser takes its backups along');
    await put('Taken.md','mine');
    await ren('Seen.md','Taken');
    ok((await stored()).includes('Pilot/Seen.md')&&(await js(`(async()=>{const f=await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Pilot')).getFileHandle('Taken.md')).getFile();return f.text()})()`))==='mine','renaming onto a taken name is refused and the other file is untouched');
    await ren('Seen.md','seen');
    ok((await stored()).includes('Pilot/seen.md')&&!(await stored()).includes('Pilot/Seen.md'),'a change of capitals only goes through');
    await ren('seen.md','Hide');
  }
  await put('Broken.fountain','  title: Night Shift\nWritten by\nPaul Moore\n\nINT. DINER - NIGHT\n\nRain.\n\nTitle: The Long Night\n\nMAYA\nHi.\n');
  await openFile('Broken.fountain');
  ok(await js(`(()=>{const r=[...document.querySelectorAll('#list .fr')].map(e=>e.dataset.rel).filter(x=>!x.includes('/'));const k=r.findIndex(x=>!/\.fountain$/.test(x));return k>0&&r.slice(k).every(x=>!/\.fountain$/.test(x))&&r[0]==='Broken.fountain'})()`),'in the Binder tab, the screenplays come first, above the folders');
  ok(await seen(`!document.getElementById('tpfixd').hidden`)&&await js(`document.getElementById('tpfixRaw').textContent.startsWith('  title: Night Shift')&&document.getElementById('tpfixNew').textContent===${JSON.stringify('title: Night Shift\nCredit: Written by\nAuthor: Paul Moore')}&&document.querySelectorAll('#tpfixNotes li').length>=2`),'a title page that can\'t be sorted out opens the repair panel: as it is, and fixed, with what\'s wrong');
  await click('#tpfixGo');await sleep(1800);
  ok(/^title: Night Shift\nCredit: Written by\nAuthor: Paul Moore\n[\s\S]*\n\nINT\. DINER - NIGHT/.test(await read('Broken.fountain'))&&await js(`document.getElementById('tTitle').textContent==='Night Shift'`),'"Fix the title page" saves it fixed, and the header shows it');
  ok(await js(`document.querySelectorAll('#ed .tflag').length===1`),'the "Title:" on its own further down has a ⚠ flag');
  await js(`document.querySelector('#ed .tflag').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
  await until(`!document.getElementById('ask').hidden`);await choose('No: it belongs in the script');await sleep(900);
  ok(await js(`document.querySelectorAll('#ed .tflag').length===0`),'answered "No", the flag goes');
  await openFile('Broken.fountain');
  ok(await js(`document.getElementById('tpfixd').hidden&&document.querySelectorAll('#ed .tflag').length===0`),'and it stays gone: opened again, no flag and no panel');
  await put('Above.fountain','fix act 2 by Friday\ncall Sam\n\nTitle: Above It All\nAuthor: Paul\n\nINT. ROOF - DAY\n\nWind.\n\nTitle: Episode Two\nCredit: Written by\nAuthor: Sam\n\nEXT. STREET - NIGHT\n\nRain.\n');
  await openFile('Above.fountain');
  ok(await js(`document.querySelectorAll('#ed .tflag').length===1&&document.querySelectorAll('#ed .tp-mark').length===2&&/Episode Two/.test(document.querySelectorAll('#ed .tp-mark')[1].textContent)`),'text above the title page gets a ⚠ flag; a title page further down is one small marker');
  await js(`document.querySelector('#ed .tflag').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
  await until(`!document.getElementById('ask').hidden`);await choose('Collapse it');await sleep(1500);
  ok(await js(`!!document.querySelector('#ed .pre-fold')&&/2 lines above/.test(document.querySelector('#ed .pre-fold').textContent)&&document.getElementById('tTitle').textContent==='Above It All'&&document.querySelectorAll('#ed .tflag').length===0`),'"Collapse it" folds it to one line; the title page goes into the header');
  await js(`(()=>{const c=document.querySelector('.cm-content');c.focus()})()`);await send('Input.insertText',{text:''});
  await js(`window.dispatchEvent(new Event('blur'))`);await sleep(1500);
  await openFile('Above.fountain');
  ok(/^fix act 2 by Friday\ncall Sam\n\nTitle: Above It All\nAuthor: Paul\n\n/.test(await read('Above.fountain'))&&await js(`!!document.querySelector('#ed .pre-fold')`),'the file keeps the text at the top, above the title page; opened again it\'s still folded');
  await click('#bScenes');await sleep(200);await js(`document.getElementById('sh').click()`);await sleep(300);

  // Offline: the service worker has stored the whole app
  ok(await seen(`navigator.serviceWorker.controller!==null||navigator.serviceWorker.ready.then(r=>!!r.active)`),'the offline service worker is running');
  ok(await js(`caches.keys().then(async k=>k.length===1&&/^intext-/.test(k[0])&&(await (await caches.open(k[0])).keys()).length>5)`),'it has stored this version\'s files');
  online=false;
  await load();
  ok(await js(`(document.querySelectorAll('#spRecent .rc').length>0)`),'with no connection at all InText still opens, with the Shelf');
  await click('#spRecent .rc');await sleep(2000);
  // the Binder reopens on the screenplay used last (the new, empty one): open the diner scene from the Binder tab
  await infobar('f');await click('#list .fr[data-rel="Untitled.fountain"]');await sleep(1500);
  ok(/INT\. DINER - NIGHT/.test(await js(`document.querySelector('.cm-content').innerText`)),'and the Binder and its screenplays open, offline');
  online=true;

  // Android's Back button (the app calls window.intextBack, and leaves InText only when it answers false): one thing per press,
  // the top one first, then back through the screenplays you've been on, then the start page
  {
    const back=()=>js(`window.intextBack()`);
    await infobar('f');await click('#list .fr[data-rel="Untitled 2.fountain"]');await sleep(1500);
    await click('#bMenu');await sleep(300);
    const m1=await js(`!document.getElementById('menu').hidden`);const r1=await back();await sleep(300);
    ok(m1&&r1===true&&await js(`document.getElementById('menu').hidden`),'Back closes the ⋯ menu');
    await infobar('f');const r2=await back();await sleep(400);
    ok(r2===true&&!(await js(`document.body.classList.contains('open')`)),'then the Infodrawer');
    await click('#bMenu');await sleep(300);await click('#menu [data-m="help"]');await until(`!document.getElementById('helpd').hidden`);await sleep(300);
    const r3=await back();await sleep(600);ok(r3===true&&await js(`document.getElementById('helpd').hidden`),'then a panel (Help)');
    const r4=await back();await sleep(1800);
    ok(r4===true&&/INT\. DINER - NIGHT/.test(await js(`document.querySelector('.cm-content').innerText`)),'then the screenplay you were on before');
    let r5=true,n=0;while(r5&&n<6&&await js(`document.getElementById('splash').classList.contains('closed')`)){r5=await back();await sleep(1500);n++}
    ok(await js(`!document.getElementById('splash').classList.contains('closed')`),'and back to the start page');
    let r6=true;n=0;while(r6===true&&n<6){r6=await back();await sleep(1200);n++}
    ok(r6===false&&await js(`!document.getElementById('splash').classList.contains('closed')`),'only on the start page, with nothing further back, does Back go to Android (which puts InText in the background)');
    await click('#spRecent .rc');await sleep(2000);await keepDrafts();
  }

  // On Your Shelf: Create Binder, the same folder chooser as the start page's
  await infobar('f');
  await click('#list [data-tv="all"]');await sleep(500);
  ok(await js(`!!document.querySelector('#list [data-newbinder]')`),'On Your Shelf ends with Create Binder');
  await click('#list [data-newbinder]');
  ok(await seen(`!document.getElementById('fbd').hidden`),'which opens the folder chooser');
  await js(`document.getElementById('fbd').querySelector('.dlg,[role=dialog]')&&document.getElementById('fbd').querySelector('.dlg,[role=dialog]').focus()`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(400);
  ok(await js(`document.getElementById('fbd').hidden`),'Escape closes the folder chooser, as it does every other dialog');
  await infobar('f');await click('#list [data-tv="all"]');await sleep(500);   // (Escape also closed the Infodrawer)
  await click('#list [data-newbinder]');await until(`!document.getElementById('fbd').hidden`);
  await js(`(async()=>{while(!document.getElementById('fbUp').disabled){document.getElementById('fbUp').click();await new Promise(r=>setTimeout(r,300))}})()`);await sleep(400);
  await click('#fbNew');await answer('Second');await sleep(400);
  await click('#fbUse');await sleep(2000);
  await until(`!document.getElementById('bkd').hidden`);await click('#bkX');await sleep(400);   // a new Binder's setup comes first: Later
  // then its first screenplay's title page: filled in, it goes on that Untitled screenplay, which is named from it
  await until(`!document.getElementById('nsd').hidden`);await sleep(200);
  await js(`(()=>{const i=document.getElementById('nsTitle');i.value='Second Start';i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await click('#nsOk');await sleep(2500);
  {
    const st=await stored(),f=st.find(x=>/^Second\/[^/]+\.fountain$/.test(x))||'';
    const tx=f?await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Second')).then(d=>d.getFileHandle(${JSON.stringify(f.replace(/^Second\//,''))})).then(f=>f.getFile()).then(f=>f.text())`):'';
    ok(f==='Second/Second Start.fountain'&&/^Title: Second Start\n/.test(tx)&&await js(`document.getElementById('tTitle').textContent==='Second Start'`),'a new Binder\'s first screenplay takes the title page it was given, and its name '+JSON.stringify([f,tx.slice(0,40)]));
  }
  await infobar('f');await click('#list [data-tv="all"]');await sleep(600);
  ok((await stored()).includes('Second/.binder/')&&await js(`!!document.querySelector('#list [data-bh="/web/Second"].here')&&!!document.querySelector('#list [data-bh="/web/Pilot"]')`),'a new folder made there becomes a Binder, opened, and on the Shelf beside the others');

  // -- Profiles (Settings › Profile): name and initials sign comments; a second profile keeps its own settings; switching
  // reloads with them, back where the writer was; a profile not in use goes to the Trash
  {
    await js(`window.EV=()=>{const c=document.querySelector('#ed .cm-content')||document.querySelector('.cm-content');return (c.cmView&&c.cmView.view)||(c.cmTile&&c.cmTile.view)}`);
    const docText=()=>js(`EV().state.doc.toString()`);
    const typeKey=async(ch,code,vk)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:ch,code,windowsVirtualKeyCode:vk,text:ch,unmodifiedText:ch});await send('Input.dispatchKeyEvent',{type:'keyUp',key:ch,code,windowsVirtualKeyCode:vk});await sleep(80)};
    const profsNow=()=>js(`JSON.parse(localStorage.getItem('fountain:profiles'))`);
    const p0=await profsNow();
    if(await js(`document.body.classList.contains('open')`)){await js(`document.getElementById('sh').click()`);await sleep(400)}   // (the Infodrawer from the step before: a tap on the shade beside it closes it)
    ok(p0&&p0.list.length===1&&p0.list[0].id===p0.active&&await js(`document.getElementById('spProfN').textContent`)===p0.list[0].name,'there is always a profile: the first one made by itself, named on the start page '+JSON.stringify(p0));
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-profile');await sleep(300);
    await js(`(()=>{const i=document.getElementById('profName');i.value='Paul Moore';i.dispatchEvent(new Event('input'))})()`);await sleep(200);
    ok(await js(`document.getElementById('profIni').value==='PM'&&document.getElementById('profSig').textContent==='[[PM: like this]]'&&JSON.parse(localStorage.getItem('fountain:profiles')).list[0].name==='Paul Moore'`),'the name sets the initials, which sign comments: [[PM: like this]]');
    await click('#lookX');await sleep(300);
    // Add Comment's shortcut (Ctrl+Alt+M) signs it; typing [[ signs a note; [[ then image: is a picture line, unsigned
    await js(`(()=>{const v=EV();v.focus();v.dispatch({selection:{anchor:v.state.doc.length}})})()`);
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'m',code:'KeyM',windowsVirtualKeyCode:77,modifiers:3});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'m',code:'KeyM',windowsVirtualKeyCode:77,modifiers:3});await sleep(500);
    const c1=await docText();
    await js(`(()=>{const v=EV();v.focus();v.dispatch({changes:{from:v.state.doc.length,insert:'\\n\\nAction. '},selection:{anchor:v.state.doc.length+10}})})()`);
    await typeKey('[','BracketLeft',219);await typeKey('[','BracketLeft',219);await sleep(500);
    const inCard=await js(`!!document.activeElement&&(document.activeElement.classList.contains('mnote')||document.activeElement.classList.contains('cpop')||document.activeElement.isContentEditable)&&!document.activeElement.classList.contains('cm-content')`);
    await send('Input.insertText',{text:'Check this'});await sleep(300);
    const c2=await docText();
    await js(`(()=>{const v=EV();v.dispatch({changes:{from:v.state.doc.length,insert:'\\n\\n'},selection:{anchor:v.state.doc.length+2}})})()`);
    await js(`EV().focus()`);await typeKey('[','BracketLeft',219);await typeKey('[','BracketLeft',219);await sleep(500);await send('Input.insertText',{text:'image: pic.png'});await sleep(300);
    const c3=await docText();
    ok(/\[\[PM: Comment\]\]/.test(c1),'Add Comment (Ctrl+Alt+M) signs the comment: [[PM: Comment]] '+JSON.stringify(c1.slice(-40)));
    ok(inCard&&/Action\. \[\[PM: Check this\]\]$/.test(c2),'typing [[ starts a signed comment, as Add Comment does: its card open, the placeholder selected to type over '+JSON.stringify(c2.slice(-40)));
    ok(/\[\[image: pic\.png\]\]$/.test(c3),'[[ then image: … is a picture line, the signature taken out '+JSON.stringify(c3.slice(-30)));
    await js(`(()=>{const v=EV();v.dispatch({changes:{from:0,to:v.state.doc.length,insert:'INT. DINER - NIGHT\\n'}})})()`);await sleep(1500);
    // a second profile: New Profile… switches to it (a reload), back in this Binder
    const theme0=await js(`localStorage.getItem('fountain:theme')`);
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-profile');await sleep(300);
    await click('#profNew');await answer('Pen Name');
    await until(`document.documentElement.classList.contains('booted')&&JSON.parse(localStorage.getItem('fountain:profiles')).list.length===2`,15000);await sleep(2500);
    const p1=await profsNow(),pen=p1.list.find(x=>x.name==='Pen Name');
    ok(pen&&p1.active===pen.id&&pen.initials==='PN'&&await js(`document.getElementById('spProfN').textContent==='Pen Name'&&document.getElementById('splash').classList.contains('closed')&&document.getElementById('tTitle').textContent==='Second Start'`),
      'New Profile switches to it, and InText opens again where it was '+JSON.stringify(p1));
    const other=theme0==='dark'?'light':'dark';
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#themes [data-th="'+other+'"]');await sleep(200);
    await click('#ptb-profile');await sleep(300);
    const filePM=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('.config')).then(d=>d.getDirectoryHandle('profiles')).then(d=>d.getFileHandle(${JSON.stringify(p0.list[0].id+'.intextprofile')})).then(f=>f.getFile()).then(f=>f.text())`).catch(()=>'');
    ok(/"format": "intext-profile"/.test(filePM)&&/"name": "Paul Moore"/.test(filePM),'the profile switched away from is kept as its own file, profiles/<id>.intextprofile');
    await click('#profList [data-id="'+p0.list[0].id+'"] [data-pa="switch"]');
    await until(`document.documentElement.classList.contains('booted')&&JSON.parse(localStorage.getItem('fountain:profiles')).active===${JSON.stringify(p0.list[0].id)}`,15000);await sleep(2500);
    ok(await js(`localStorage.getItem('fountain:theme')`)===theme0&&await js(`document.getElementById('spProfN').textContent==='Paul Moore'`),'switching back brings back that profile\'s theme ('+theme0+'), not the other\'s ('+other+')');
    const fileP=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('.config')).then(d=>d.getDirectoryHandle('profiles')).then(d=>d.getFileHandle(${JSON.stringify(pen.id+'.intextprofile')})).then(f=>f.getFile()).then(f=>f.text())`).catch(()=>'');
    ok(new RegExp('"fountain:theme": "'+other+'"').test(fileP),'and Pen Name kept its own theme in its file');
    // Delete… a profile not in use: asked first, then to the Trash
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-profile');await sleep(300);
    ok(await js(`!document.querySelector('#profList [data-id="${p0.list[0].id}"] [data-pa="delete"]')`),'the profile in use can\'t be deleted');
    await click('#profList [data-id="'+pen.id+'"] [data-pa="delete"]');
    const q=await js(`document.getElementById('askM').textContent`);await click('#askOk');await sleep(800);
    const gone=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('.config')).then(d=>d.getDirectoryHandle('profiles')).then(d=>d.getFileHandle(${JSON.stringify(pen.id+'.intextprofile')})).then(()=>false,()=>true)`);
    ok(/Trash/.test(q)&&gone&&(await profsNow()).list.length===1,'Delete asks first, then moves the profile\'s file to the Trash '+JSON.stringify(q));
    // Pen Names: added in the list, one made the default; New Screenplay starts its Author from it. They're only for the Author
    // line: comments stay signed with the Writing As name's initials
    const sig0=await js(`document.getElementById('profSig').textContent`);
    await click('#penAdd');await send('Input.insertText',{text:'Alan Smithee'});await sleep(200);
    await click('#penAdd');await send('Input.insertText',{text:'Jane Roe'});await sleep(200);
    await js(`(()=>{const r=[...document.querySelectorAll('#penList .penrow')].pop().querySelector('input[type=radio]');r.click()})()`);await sleep(200);
    const pl=await js(`localStorage.getItem('fountain:pennames')`),sig=await js(`document.getElementById('profSig').textContent`);
    ok(/"name":"Alan Smithee","initials":"AS","def":false\},\{"name":"Jane Roe","initials":"JR","def":true/.test(pl)&&sig===sig0&&/^\[\[[A-Z]+: like this\]\]$/.test(sig)&&!(await js(`!!document.querySelector('#penList .pi')`))&&!(await js(`document.getElementById('profIniL').hidden`)),'Pen Names: added and made the default, with no initials of their own; comments are still signed with the Writing As initials '+JSON.stringify([pl,sig0,sig]));
    await click('#lookX');await sleep(300);
    await click('#bMenu');await sleep(300);await js(`document.getElementById('mNew').click()`);await until(`!document.getElementById('nsd').hidden`);await sleep(300);
    const au=await js(`[document.getElementById('nsAuthor').value,document.getElementById('nsCopyright').value]`);
    await click('#nsAuthor');await sleep(200);const offered=await js(`[...document.querySelectorAll('#penSug>div')].map(d=>d.textContent)`);
    ok(au[0]==='Jane Roe'&&au[1]==='© '+new Date().getFullYear()+' Jane Roe'&&JSON.stringify(offered)==='["Alan Smithee","Jane Roe"]','New Screenplay\'s Author starts as the default pen name, its Copyright follows, and the others are offered '+JSON.stringify([au,offered]));
    // a name that isn't a pen name gets "Add … to my pen names" under the box; ticked, Create adds it
    const pa0=await js(`document.querySelector('#nsF .penadd').hidden`);
    await js(`(()=>{const a=document.getElementById('nsAuthor');a.value='Kit Marlowe';a.dispatchEvent(new Event('input',{bubbles:true}));const t=document.getElementById('nsTitle');t.value='Pen Check';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(200);
    const pa1=await js(`[document.querySelector('#nsF .penadd').hidden,document.querySelector('#nsF .penadd').textContent.trim(),document.getElementById('nsCopyright').value]`);
    // Co-authors: + beside Author adds a line under it; each line has its own & or "and", a + and a ×. Never offered as pen names
    const co0=await js(`[document.querySelectorAll('#nsF .corow').length,!!document.querySelector('#nsF .coline #nsAuthor+.coadd')]`);
    const typeCo=(i,v)=>js(`(()=>{const c=document.querySelectorAll('#nsF .coin')[${i}];c.value=${JSON.stringify(v)};c.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await click('#nsF .coline .coadd');await sleep(100);await typeCo(0,'Jane Roe');
    await click('#nsF .corow .coadd');await sleep(100);await typeCo(1,'Rosencrantz and Guildenstern');
    await click('#nsF .corow:last-child .coadd');await sleep(100);await typeCo(2,'Spare');
    await js(`(()=>{const s=document.querySelectorAll('#nsF .cojw')[1];s.value='and';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(100);
    const co1=await js(`[document.activeElement===document.querySelectorAll('#nsF .coin')[2],document.querySelectorAll('#nsF .cojw')[2].value]`);
    await click('#nsF .corow:last-child .codel');await sleep(150);
    const co2=await js(`[document.querySelectorAll('#nsF .corow').length,document.getElementById('nsCopyright').value,document.querySelector('#nsF .penadd').textContent.trim(),localStorage.getItem('fountain:cojoin')]`);
    ok(co0[0]===0&&co0[1]&&co1[0]&&co1[1]==='&'&&co2[0]===2&&co2[1]==='© '+new Date().getFullYear()+' Kit Marlowe & Jane Roe and Rosencrantz and Guildenstern'&&co2[2]==='Add “Kit Marlowe” to my pen names'&&co2[3]==='and',
      'co-author lines: + adds one below (focused), × removes it, each has its own & or "and"; the Author line and Copyright name everyone, and only the writer\'s own name is offered as a pen name '+JSON.stringify([co0,co1,co2]));
    await click('#nsF .penadd input');await click('#nsOk');await sleep(1500);
    {
      const f=(await stored()).find(x=>/(^|\/)Pen Check\.fountain$/.test(x))||'';
      const tx=f?await js(`(async()=>{let d=await navigator.storage.getDirectory();const parts=${JSON.stringify(f)}.split('/');for(const q of parts.slice(0,-1))d=await d.getDirectoryHandle(q);return (await (await d.getFileHandle(parts.pop())).getFile()).text()})()`):'';
      ok(/\nAuthor: Kit Marlowe & Jane Roe and Rosencrantz and Guildenstern\n/.test(tx),'the screenplay\'s Author line is everyone, each after the word chosen on their line '+JSON.stringify(tx.slice(0,90)));
      // the title page panel reads it back as the same three names (the list was remembered: "Tom and Jerry" isn't split)
      await click('#ttlBox');await sleep(400);
      const back=await js(`[document.querySelector('#tpF [data-k="Author"]').value,...[...document.querySelectorAll('#tpF .corow')].map(r=>r.querySelector('.cojw').value+' '+r.querySelector('.coin').value)]`);
      ok(JSON.stringify(back)==='["Kit Marlowe","& Jane Roe","and Rosencrantz and Guildenstern"]','the title page panel shows the same names on their own lines, a name with "and" in it kept whole '+JSON.stringify(back));
      await js(`document.getElementById('ttlBox').click()`);await sleep(300);
    }
    const pl2=await js(`localStorage.getItem('fountain:pennames')`);
    ok(pa0&&!pa1[0]&&pa1[1]==='Add “Kit Marlowe” to my pen names'&&/© \d{4} Kit Marlowe/.test(pa1[2])&&/"name":"Kit Marlowe","initials":"KM","def":false/.test(pl2),'a new Author offers "Add … to my pen names"; ticked, Create adds it (not as the default) '+JSON.stringify([pa0,pa1,pl2]));
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-profile');await sleep(300);
    await click('#lookX');await sleep(300);
  }

  // Scene colors and comment colors: a screenplay with colored scenes and signed comments, written to storage and opened
  {
    const play=['INT. DINER - NIGHT [[color: blue]]','','Maya wipes the counter. [[PM: Is this too quiet an opening?]]','','MAYA','We\'re closed.','',
      'EXT. PARKING LOT - NIGHT [[color: orange]]','','Roy waits by the truck. [[JR: Maybe start here instead?]]','','INT. TRUCK - CONTINUOUS','','They drive. [[A note nobody signed]]','',
      'EXT. HIGHWAY - DAWN [[color: blue]]','','The sun comes up.',''].join('\n');
    await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle('Colors.fountain',{create:true})).then(f=>f.createWritable()).then(async w=>{await w.write(${JSON.stringify(play)});await w.close()})`);
    await load();
    const asking=async()=>{if(await js(`!document.getElementById('ask').hidden`)){console.log('   (dialog: '+await js(`document.getElementById('ask').innerText.slice(0,160)`)+')');await js(`(document.querySelector('#ask .dbtns button:not(.pri)')||document.querySelector('#ask button')).click()`);await sleep(400)}};
    await asking();await click('#spRecent .rc[data-p="/web/Pilot"]');await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1200);await asking();
    await infobar('f');await click('#list .fr[data-rel="Colors.fountain"]');await sleep(1500);await asking();
    await js(`document.body.classList.remove('open')`);await sleep(800);
    const bars=()=>js(`[...document.querySelectorAll('.cm-scstripes .scs')].map(b=>b.className.replace('scs ','')).join()`);
    ok(await bars()==='scs-blue,scs-orange,scs-blue','a colored scene has a bar beside it in its color (uncolored scenes none): '+await bars());
    ok(await js(`!/color/.test(document.querySelector('.cm-content').innerText)&&/INT\. DINER - NIGHT/.test(document.querySelector('.cm-content').innerText)`),'the color note on the heading is hidden on the page');
    await infobar('s');
    ok(await js(`[...document.querySelectorAll('#list .sb[data-sc]')].map(b=>b.dataset.color||'-').join()`)==='blue,orange,-,blue','the Scenes tab marks each colored scene in its color');
    await infobar('c');
    const maya=await js(`(()=>{const c=[...document.querySelectorAll('#list .ch')].find(x=>/MAYA/.test(x.querySelector('.rn').textContent));const b=c&&c.querySelector('.chips button');return b?[b.textContent,b.dataset.color||'-',getComputedStyle(b).backgroundColor!=='rgba(0, 0, 0, 0)']:null})()`);
    ok(maya&&maya[0]==='1'&&maya[1]==='blue'&&maya[2],'in the Characters tab, the sticky note for a colored scene is tinted in its color '+JSON.stringify(maya));
    // right-click the third scene's heading › Scene color › Green
    await js(`document.body.classList.remove('open')`);await sleep(400);
    await js(`(()=>{const l=[...document.querySelectorAll('.cm-line')].find(x=>/INT\. TRUCK/.test(x.textContent));const r=l.getBoundingClientRect();l.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+30,clientY:r.top+r.height/2}))})()`);await sleep(500);
    const hasSc=await js(`[...document.querySelectorAll('#ctx button')].some(b=>b.textContent.startsWith('Scene color'))`);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent.startsWith('Scene color')).click()`);await sleep(200);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Green').click()`);await sleep(2200);
    const saved=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle('Colors.fountain')).then(f=>f.getFile()).then(f=>f.text())`);
    ok(hasSc&&/^INT\. TRUCK - CONTINUOUS \[\[color: green\]\]$/m.test(saved)&&await bars()==='scs-blue,scs-orange,scs-green,scs-blue','right-click in a scene › Scene color › Green: saved on its heading as [[color: green]], and its bar appears');
    // comments: each card in its signer's color; an unsigned one keeps the plain card
    const cardC=await js(`[...document.querySelectorAll('.mnote:not(.pop)')].map(c=>(c.textContent.match(/^([A-Z]+):/)||['','-'])[1]+'='+(c.dataset.color||'none')).join()`);
    const want='PM='+colorsMod.initialsColor('PM')+',JR='+colorsMod.initialsColor('JR')+',-=none';
    ok(cardC===want&&await js(`document.querySelectorAll('.mlines circle[data-color]').length===2&&!document.querySelector('.mnote:not(.pop) .cm-line')`),'comment cards take their signer\'s color from the initials (unsigned ones stay plain), and so do their lines: '+cardC);
    // Text color: select a word, right-click › Text color › Blue; it's drawn in blue and saved in the styles file, not the screenplay
    await js(`(()=>{const l=[...document.querySelectorAll('.cm-line')].find(x=>/Maya wipes/.test(x.textContent));const w=document.createTreeWalker(l,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))if(n.data.includes('counter')){const r=document.createRange(),i=n.data.indexOf('counter');r.setStart(n,i);r.setEnd(n,i+7);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);return}})()`);await sleep(300);
    await js(`(()=>{const r=getSelection().getRangeAt(0).getBoundingClientRect();document.querySelector('.cm-content').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+5,clientY:r.top+r.height/2}))})()`);await sleep(500);
    const hasTc=await js(`[...document.querySelectorAll('#ctx button')].some(b=>b.textContent.startsWith('Text color'))`);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent.startsWith('Text color')).click()`);await sleep(200);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Blue').click()`);await sleep(2000);
    const tcSaved=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getDirectoryHandle('styles')).then(d=>d.getFileHandle('Colors.fountain.json')).then(f=>f.getFile()).then(f=>f.text())`).catch(()=>'');
    const tcFile=await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Pilot')).then(d=>d.getFileHandle('Colors.fountain')).then(f=>f.getFile()).then(f=>f.text())`);
    ok(hasTc&&await js(`!!document.querySelector('.cm-content .tc-blue')&&document.querySelector('.cm-content .tc-blue').textContent==='counter'`)&&/"color":\s*"blue"/.test(tcSaved)&&/"text":\s*"counter"/.test(tcSaved)&&!/tc-|"color"/.test(tcFile),
      'right-click › Text color › Blue colors the word, saved in the Binder\'s styles file (the screenplay stays plain Fountain) '+JSON.stringify([hasTc,await js(`(document.querySelector('.cm-content .tc-blue')||{}).textContent`),tcSaved.slice(0,200)]));
    // light and dark, and color-blind mode and Colors off, for a look
    const snap=async n=>{try{const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('/tmp/imgt/colors-'+n+'.png',Buffer.from(shot.data,'base64'))}catch(e){}};
    for(const th of ['light','dark']){await js(`document.documentElement.setAttribute('data-theme','${th}')`);await sleep(500);await snap(th)}
    await js(`document.documentElement.classList.add('cb')`);for(const th of ['light','dark']){await js(`document.documentElement.setAttribute('data-theme','${th}')`);await sleep(500);await snap('cb-'+th)}
    await infobar('s');await sleep(300);await snap('cb-scenes');await infobar('c');await sleep(300);await snap('cb-chars');await js(`document.body.classList.remove('open')`);
    await js(`document.documentElement.classList.remove('cb');document.documentElement.classList.add('nocolors');document.documentElement.setAttribute('data-theme','light')`);await sleep(500);await snap('nocolors');
    ok(await js(`getComputedStyle(document.querySelector('.cm-scstripes')).display==='none'&&getComputedStyle(document.querySelector('.cm-content .tc-blue')).color===getComputedStyle(document.querySelector('.cm-line')).color`),'Colors off hides the scene bars and draws colored text in the ordinary text color');
    await js(`document.documentElement.classList.remove('nocolors');document.documentElement.removeAttribute('data-theme')`);
    // the switches themselves: Settings › Theme › Colors, and Settings stays open while they're flipped
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-theme');await sleep(200);
    await js(`document.querySelector('#lookd [data-m="cbmode"]').click()`);await sleep(200);
    const cbOn=await js(`document.documentElement.classList.contains('cb')&&localStorage.getItem('fountain:cbmode')==='on'&&!document.getElementById('lookd').hidden&&document.querySelector('#lookd [data-m="cbmode"]').getAttribute('aria-checked')==='true'`);
    await js(`document.querySelector('#lookd [data-m="colors"]').click()`);await sleep(200);
    const offOn=await js(`document.documentElement.classList.contains('nocolors')&&localStorage.getItem('fountain:colors')==='off'&&!document.getElementById('lookd').hidden`);
    await js(`document.querySelector('#lookd [data-m="cbmode"]').click();document.querySelector('#lookd [data-m="colors"]').click()`);await sleep(200);
    ok(cbOn&&offOn&&await js(`!document.documentElement.classList.contains('cb')&&!document.documentElement.classList.contains('nocolors')`),'Settings › Theme: Color-Blind Mode and Show Colors switch on and off, are kept, and leave Settings open');
    await click('#lookX');await sleep(300);
    // Settings › Profile › Comment Colors: JR gets purple; the card follows at once
    await click('#bMenu');await sleep(300);await click('#menu [data-m="look"]');await sleep(400);await click('#ptb-profile');await sleep(300);
    const rows=await js(`[...document.querySelectorAll('#ccList [data-ini]')].map(r=>r.dataset.ini).join()`);
    await js(`document.querySelector('#ccList [data-ini="JR"] [data-cc="purple"]').click()`);await sleep(600);
    try{const sh=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('/tmp/imgt/colors-settings.png',Buffer.from(sh.data,'base64'))}catch(e){}
    ok(/PM/.test(rows)&&/JR/.test(rows)&&await js(`document.querySelector('#ccList [data-ini="JR"] [data-cc="purple"]').getAttribute('aria-checked')==='true'&&JSON.parse(localStorage.getItem('fountain:commentcolors')).JR==='purple'`),'Settings › Profile › Comment Colors lists who signs comments; choosing a color for JR is kept on this device: '+rows);
    await click('#lookX');await sleep(600);
    ok(await js(`[...document.querySelectorAll('.mnote:not(.pop)')].find(c=>/^JR:/.test(c.textContent)).dataset.color==='purple'`),'…and JR\'s comment turns purple at once');
    await js(`localStorage.removeItem('fountain:commentcolors')`);
  }

  // Navigation audit: the closed Infodrawer is out of the Tab order; the browser's Back is InText's own Back
  await js(`document.body.classList.remove('open')`);await sleep(200);
  ok(await js(`document.getElementById('panel').inert===true`),'the closed Infodrawer is inert: out of the Tab order and away from screen readers');
  await js(`document.body.classList.add('open')`);await sleep(100);const openInert=await js(`document.getElementById('panel').inert`);await js(`document.body.classList.remove('open')`);
  ok(openInert===false,'opened, the Infodrawer is reachable again');
  ok(await js(`!!(history.state&&/^(page|back)$/.test(history.state.intext))`),'the web app marks its place in the browser history (armed for Back after a click or key), so the browser\'s Back can be InText\'s Back');
  // -- Bibles (bible.js): two Binders on the Shelf made into a Bible, its view, its settings, a Bible note, its stack on the Shelf
  {
    await js(`(async()=>{const r=await navigator.storage.getDirectory();
      for(const [n,kind,t] of [['Alpha','series','Title: Night Owl\\nEpisode Title: Pilot\\n\\nINT. DINER - NIGHT\\n\\nShe waits.\\n\\nMAYA\\nWe are open.\\n'],['Beta','feature','Title: Night Owl\\n\\nEXT. ROAD - DAY\\n\\nHe drives.\\n']]){
        const d=await r.getDirectoryHandle(n,{create:true}),bd=await d.getDirectoryHandle('.binder',{create:true});
        let w=await (await bd.getFileHandle('binder.json',{create:true})).createWritable();await w.write(JSON.stringify({app:'InText',version:1,kind}));await w.close();
        w=await (await d.getFileHandle('Episode.fountain',{create:true})).createWritable();await w.write(t);await w.close();}})()`);
    await load();
    if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(800)}
    await until(`!!document.querySelector('#spRecent .rc[data-p="/web/Alpha"]')`,8000).catch(()=>{});
    const ctxAt=async sel=>{await js(`(()=>{const c=document.querySelector('${sel}'),r=c.getBoundingClientRect();c.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}))})()`);await sleep(250);return js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`)};
    const m=await ctxAt('#spRecent .rc[data-p="/web/Alpha"]');
    ok(m.includes('Make a Bible…')&&m.includes('Select'),'a Binder on the Shelf offers Make a Bible… and Select ('+m.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Select').click()`);await sleep(200);
    await js(`document.querySelector('#spRecent .rc[data-p="/web/Beta"]').click()`);await sleep(200);
    ok(await js(`!document.getElementById('spSel').hidden&&document.getElementById('spSelN').textContent==='2 Binders picked'&&document.querySelectorAll('#spRecent .rc.picked').length===2`),'in Select, a click picks Binders, counted under the Shelf');
    await js(`document.getElementById('spSelGo').click()`);await until(`!document.getElementById('mkbd').hidden`);await sleep(500);
    ok(await js(`document.getElementById('mkbName').value==='Night Owl'&&document.querySelector('#mkbKinds .on').dataset.kind==='mixed'&&[...document.querySelectorAll('#mkbList input:checked')].length===2`),
      'Make a Bible suggests the screenplay\'s title, ticks the picked Binders, and is Mixed for a Series and a Feature');
    await js(`(()=>{const i=document.querySelector('#mkbList input[data-mp="/web/Beta"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(150);
    const lab1=await js(`document.querySelector('#mkbKinds .on').dataset.kind`);
    await js(`(()=>{const i=document.querySelector('#mkbList input[data-mp="/web/Beta"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(150);
    ok(lab1==='series'&&await js(`document.querySelector('#mkbKinds .on').dataset.kind`)==='mixed','the suggested label follows the ticked Binders (just the Series Binder: Series; with the Feature too: Mixed)');
    await js(`document.getElementById('mkbGo').click()`);
    ok(await seen(`document.getElementById('splash').classList.contains('closed')&&!!document.querySelector('.crumb')`,10000),'it opens the new Bible, with the breadcrumb at the top of the Binder tab');
    const tree=await js(`(async()=>{const r=await navigator.storage.getDirectory(),b=await r.getDirectoryHandle('Night Owl'),out=[];for await(const k of b.keys())out.push(k);let gone=true;try{await r.getDirectoryHandle('Alpha');gone=false}catch(e){}return [out.sort().join('|'),gone]})()`);
    ok(tree[0]==='.bible|Alpha|Beta|Bible Notes'&&tree[1],'the Binders moved into the Bible\'s folder, beside .bible and Bible Notes ('+tree[0]+')');
    ok(await js(`[...document.querySelectorAll('#list .bbin')].map(r=>r.innerText.replace(/\\n/g,' ')).join('|')==='Alpha Season ⋯|Beta Feature ⋯'`),'the Bible view lists its Binders with their own labels, the Series one as a Season (Mixed)');
    // Series: Binders are seasons; the season number is typed in Binder Settings
    await js(`document.querySelector('#list [data-bset]').click()`);await sleep(400);
    await js(`document.querySelector('#biKinds [data-kind="series"]').click()`);await sleep(1200);
    ok(await js(`[...document.querySelectorAll('#list .bbin .blab')].map(e=>e.textContent).join('|')==='Season|Season'&&!document.getElementById('biNumW').hidden`),'as a Series, its Binders are seasons, and Bible Settings asks how episodes are numbered');
    await js(`document.getElementById('biX').click()`);await sleep(500);
    await js(`document.querySelector('.tv [data-tv="this"]').click()`);await sleep(300);
    await js(`document.getElementById('bbSet').click()`);await until(`!document.getElementById('bsetd').hidden`);await sleep(300);
    ok(await js(`!document.getElementById('bsBible').hidden&&document.getElementById('bsKinds').hidden&&getComputedStyle(document.getElementById('bsKinds')).display==='none'`),'in a Series Bible, Binder Settings asks for the season number instead of what the Binder is for');
    await js(`(()=>{const i=document.getElementById('bsSeason');i.value='2';i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(800);
    await js(`document.getElementById('bsetX').click()`);await sleep(300);
    ok(await js(`/Night Owl\\s*›\\s*Season 2/.test(document.querySelector('.crumb').innerText)`),'the breadcrumb then says "Night Owl › Season 2"');
    // Phase 2: Bible Settings › Title Page and Color Key; New Screenplay in a season fills them in, with the next episode number
    await js(`document.querySelector('.tv [data-tv="bible"]').click()`);await sleep(400);
    await js(`document.querySelector('#list [data-bset]').click()`);await sleep(400);
    await js(`(()=>{const t=document.getElementById('biTitle');t.value='Night Owl';t.dispatchEvent(new Event('change',{bubbles:true}));const k=document.querySelector('#biKey [data-ck="red"]');k.value='Maya’s storyline';k.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(600);
    ok(await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Night Owl')).then(d=>d.getDirectoryHandle('.bible')).then(d=>d.getFileHandle('bible.json')).then(f=>f.getFile()).then(f=>f.text()).then(t=>{const o=JSON.parse(t);return o.titlePage.Title==='Night Owl'&&o.colorKey.red==='Maya’s storyline'})`),
      'Bible Settings keeps the title page defaults and the color key in bible.json');
    // Export: a watermark for every PDF from the Bible's Binders
    await js(`(()=>{const w=document.getElementById('biWm');w.value='NIGHT OWL';w.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(500);
    await js(`document.getElementById('biX').click()`);await sleep(300);
    await js(`document.querySelector('.tv [data-tv="this"]').click()`);await sleep(300);
    await js(`document.getElementById('bMenu').click()`);await sleep(150);await js(`document.querySelector('#menu [data-m="export"]').click()`);await sleep(300);
    await js(`document.querySelector('#expd [data-m="pdf"]').click()`);
    ok(await seen(`!document.getElementById('pdfd').hidden&&document.getElementById('oWm').checked&&document.getElementById('oWmText').value==='NIGHT OWL'`,6000),'a PDF from a Binder in the Bible starts with the Bible’s watermark');
    await js(`document.getElementById('pdfX').click()`);await sleep(400);
    await js(`document.getElementById('bMenu').click()`);await sleep(150);await js(`document.querySelector('#menu [data-m="new"]').click()`);
    ok(await seen(`!document.getElementById('nsd').hidden&&document.getElementById('nsEpisode').value==='201'&&document.getElementById('nsTitle').value==='Night Owl'`,5000),
      'New Screenplay in Season 2 suggests Episode 201 and fills in the Bible’s title');
    await js(`document.getElementById('nsX').click()`);await sleep(400);
    // A character's card in a season, promoted to the Bible: the Bible card holds it, the season keeps a short card linking to it
    await js(`document.querySelector('.tabs [data-t="c"]').click()`);await sleep(300);
    await js(`[...document.querySelectorAll('#list .ch .chh .rn')].find(b=>b.dataset.rn==='MAYA').click()`);await sleep(500);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Create and open Character Card').click()`);
    ok(await seen(`!document.getElementById('cardp').hidden&&!document.getElementById('cardpSw').hidden&&document.getElementById('cardpSw').textContent==='Promote to Bible…'`,6000)
      &&await js(`(()=>{const b=document.getElementById('cardpSw').getBoundingClientRect(),e=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return e===document.getElementById('cardpSw')})()`),
      'in a Bible, a character\'s card offers Promote to Bible… when the Bible has no card for them');
    await js(`document.getElementById('cardpSw').click()`);await until(`!document.getElementById('ask').hidden`);
    await js(`document.getElementById('askOk').click()`);
    ok(await seen(`!document.getElementById('cardp').hidden&&document.getElementById('cardpT').textContent==='Character Card · Bible'&&/Shared by 2 seasons/.test(document.getElementById('cardpS').textContent)&&document.getElementById('cardpSw').textContent==='This Season'`,6000),
      'Promote shows the Bible card, "Shared by 2 seasons", with This Season one tap away');
    const cards=await js(`(async()=>{const r=await navigator.storage.getDirectory(),b=await r.getDirectoryHandle('Night Owl');const t=async (d,n)=>(await (await d.getFileHandle(n)).getFile()).text();
      return [await t(await b.getDirectoryHandle('Characters'),'Maya.md'),await t(await (await b.getDirectoryHandle('Alpha')).getDirectoryHandle('Characters'),'Maya.md')]})()`);
    ok(/#character/.test(cards[0])&&/\]\(<\.\.\/\.\.\/Characters\/Maya\.md>\)/.test(cards[1])&&/## This season/.test(cards[1])&&!/#character/.test(cards[1]),
      'the card\'s text moved to Night Owl/Characters/Maya.md; the season\'s card is a short one linking to it');
    await js(`document.getElementById('cardpSw').click()`);
    ok(await seen(`document.getElementById('cardpT').textContent==='Character Card'&&document.getElementById('cardpSw').textContent==='Bible Card'`,5000),'This Season switches to the season\'s card, with Bible Card one tap away');
    await js(`document.querySelector('#cardpEd .cm-content').focus()`);await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(300);
    // A picture kept in the Bible (.bible/images) shows in a screenplay of any of its Binders, and Insert picture offers it
    await js(`(async()=>{const b=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Night Owl')).getDirectoryHandle('.bible');const d=await b.getDirectoryHandle('images',{create:true});
      const c=document.createElement('canvas');c.width=40;c.height=30;c.getContext('2d').fillRect(0,0,40,30);const blob=await new Promise(r=>c.toBlob(r,'image/png'));
      const w=await (await d.getFileHandle('Diner.png',{create:true})).createWritable();await w.write(blob);await w.close()})()`);
    await js(`document.querySelector('.tabs [data-t="f"]').click()`);await sleep(200);await js(`document.querySelector('.tv [data-tv="bible"]').click()`);await sleep(800);
    await js(`(()=>{const v=document.querySelector('#ed .cm-content'),l=v.querySelector('.cm-line'),b=l.getBoundingClientRect();l.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+5,clientY:b.top+5}));})()`);
    await sleep(400);
    const sub=await js(`(()=>{const b=[...document.querySelectorAll('#ctx button')].find(x=>/^Insert picture here/.test(x.textContent));if(!b)return [];b.click();return [...document.querySelectorAll('#ctx button')].map(x=>x.textContent)})()`);
    ok(sub.includes('From a file…')&&sub.includes('From a file, kept in the Bible…')&&sub.includes('Diner.png'),'in a Bible, Insert picture offers a file (kept here or in the Bible) or the Bible\'s pictures ('+sub.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(x=>x.textContent==='Diner.png').click()`);
    ok(await seen(`/\\[\\[image: Diner\\.png\\]\\]/.test(document.querySelector('#ed .cm-content').innerText)||!!document.querySelector('#ed img[src^="blob:"]')`,5000),'choosing one inserts it, and it shows from the Bible\'s pictures');
    await js(`document.body.click()`);await sleep(200);
    // the color key in a color menu (right-click a scene in the Scenes tab)
    await js(`document.querySelector('.tabs [data-t="s"]').click()`);await sleep(300);
    const cm=await js(`(()=>{const r=document.querySelector('#list .sb[data-sc]'),b=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+20,clientY:b.top+5}));return [...document.querySelectorAll('#ctx button')].map(x=>x.textContent)})()`);
    ok(cm.some(x=>/Red — Maya’s storyline/.test(x)),'color menus show the color key ('+cm.slice(0,3).join('|')+')');
    await js(`document.body.click()`);await sleep(200);
    // spelling words in the Bible's dictionary count in every Binder in it
    await js(`(async()=>{const b=await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Night Owl')).getDirectoryHandle('.bible');const w=await (await b.getFileHandle('dictionary.json',{create:true})).createWritable();await w.write('["Zorbly"]');await w.close()})()`);
    await js(`document.querySelector('.tabs [data-t="f"]').click()`);await sleep(300);
    await js(`document.querySelector('.tv [data-tv="bible"]').click()`);
    await until(`[...document.querySelectorAll('#list .bbin')].some(r=>/Beta/.test(r.innerText))`,6000);
    await js(`[...document.querySelectorAll('#list .bbin')].find(r=>/Beta/.test(r.innerText)).click()`);await sleep(2500);
    await js(`document.getElementById('bMenu').click()`);await sleep(150);await js(`document.querySelector('#menu [data-m="look"]').click()`);await sleep(300);
    await js(`document.querySelector('#lookd [data-pt="spell"]').click()`);await sleep(400);
    ok(await js(`/zorbly/i.test(document.getElementById('dictBinder').textContent)&&/Night Owl/.test(document.getElementById('dictBinderN').textContent)`),
      'a word in the Bible’s dictionary counts in another of its Binders');
    await js(`document.getElementById('lookX')&&document.getElementById('lookX').click()`);await sleep(300);
    await js(`document.querySelector('.tabs [data-t="f"]').click()`);await sleep(300);
    await js(`[...document.querySelectorAll('.tv button')].find(b=>b.dataset.tv==='bible').click()`);await sleep(400);
    await js(`[...document.querySelectorAll('#list .bbin')].find(r=>/Alpha/.test(r.innerText)).click()`);await sleep(2500);
    await js(`document.querySelector('.tv [data-tv="this"]').click()`);await sleep(300);
    // back to Mixed: own labels again, and the episode titles asked about once
    await js(`document.querySelector('.tv [data-tv="bible"]').click()`);await sleep(500);
    await js(`document.querySelector('#list [data-bset]').click()`);await sleep(400);
    await js(`document.querySelector('#biKinds [data-kind="mixed"]').click()`);await sleep(1000);
    await js(`document.getElementById('biX').click()`);
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Keep the episode titles?'`),'a Series Bible becoming Mixed asks once about the episode titles');
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Keep as subtitles').click()`);await sleep(1500);
    ok(await js(`[...document.querySelectorAll('#list .bbin')].map(r=>r.innerText.replace(/\\n/g,' ')).join('|')==='Alpha Season 2 ⋯|Beta Feature ⋯'`),'back to Mixed, the Binders have their own labels again, a Series Binder as the season it is');
    // a Season in a Mixed Bible: its number stays in Binder Settings; marked anything else, there's none
    await js(`document.querySelector('.tv [data-tv="this"]').click()`);await sleep(300);await js(`document.getElementById('bbSet').click()`);await until(`!document.getElementById('bsetd').hidden`);await sleep(300);
    const bsSee=()=>js(`[!document.getElementById('bsKinds').hidden,document.querySelector('#bsKinds [data-kind="series"]').textContent,document.querySelector('#bsKinds .on').textContent,getComputedStyle(document.getElementById('bsBible')).display!=='none'&&!document.getElementById('bsSeasonL').hidden,document.getElementById('bsSeason').value].join()`);
    const bs1=await bsSee();await js(`document.querySelector('#bsKinds [data-kind="short"]').click()`);await sleep(700);const bs2=await bsSee();await js(`(()=>{const x=document.getElementById('askX');if(x.getClientRects().length)x.click()})()`);
    await js(`document.querySelector('#bsKinds [data-kind="series"]').click()`);await sleep(700);await js(`(()=>{const x=document.getElementById('askX');if(x.getClientRects().length)x.click()})()`);const bs3=await bsSee();
    ok(bs1==='true,Season,Season,true,2'&&/^true,Season,Short,false/.test(bs2)&&bs3===bs1,'its Binder Settings offers Season in place of Series, with the season’s number ('+[bs1,bs2].join(' / ')+')');
    await js(`document.getElementById('bsetX').click()`);await sleep(200);await js(`document.querySelector('.tv [data-tv="bible"]').click()`);await sleep(300);
    // a Bible note
    await js(`document.querySelector('#list [data-newbnote]').click()`);await until(`!document.getElementById('ask').hidden`);
    await js(`document.getElementById('askI').value='Show Rules';document.getElementById('askOk').click()`);
    ok(await seen(`/Night Owl\\s*›\\s*Bible Notes/.test((document.querySelector('.crumb')||{}).innerText||'')&&[...document.querySelectorAll('#list .bnote')].some(r=>r.classList.contains('cur')&&/Show Rules/.test(r.innerText))`,6000),
      'a Bible note is made in Bible Notes and opened, under the breadcrumb "Night Owl › Bible Notes"');
    await send('Input.insertText',{text:'Maya never leaves before dawn.'});await sleep(800);
    ok(await js(`/Maya never leaves before dawn\./.test(document.querySelector('#ed .cm-content').innerText)`),'the new Bible note takes typing at once');
    // the Shelf: one stack for the Bible; it opens on the Bible view
    await js(`document.getElementById('bHome').click()`);await sleep(1200);
    ok(await js(`!!document.querySelector('#spRecent .rc.bible[data-p="/web/Night Owl"]')&&!document.querySelector('#spRecent .rc[data-p="/web/Night Owl/Alpha"]')&&!document.querySelector('#spRecent .rc[data-p*="Bible Notes"]')`),'the Shelf shows the Bible as one stack, not its Binders, and not the Bible notes opened');
    await js(`document.querySelector('#spRecent .rc.bible').click()`);
    ok(await seen(`document.getElementById('splash').classList.contains('closed')&&(document.querySelector('.tv .on')||{}).textContent==='This Bible'`,8000),'opening the stack opens the Bible, on its Bible view');
    // The season switcher (▾ in the breadcrumb): another Binder in the Bible, in one click
    // (once the screenplay behind has scrolled to where it was: a scroll closes any open menu, and on a slow machine it came just after)
    await sleep(1200);
    await js(`document.querySelector('.crumb [data-seasons]').click()`);await sleep(250);
    const swi=await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`);
    ok(swi.some(x=>/Beta/.test(x))&&swi.some(x=>/Alpha.*✓|✓.*Alpha/.test(x)),'the breadcrumb\'s ▾ lists the Bible\'s Binders, the open one ticked ('+swi.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Beta/.test(b.textContent)).click()`);
    ok(await seen(`/Night Owl\\s*›\\s*Beta/.test((document.querySelector('.crumb')||{}).innerText||'')`,6000),'choosing one opens it');
    await js(`document.querySelector('.crumb [data-seasons]').click()`);await sleep(250);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Alpha/.test(b.textContent)).click()`);await until(`/›\\s*Alpha/.test((document.querySelector('.crumb')||{}).innerText||'')`,6000);
    // Characters › Whole Bible: every character in every Binder, with where they speak; a name opens their Bible card
    await js(`document.querySelector('.tabs [data-t="c"]').click()`);await sleep(300);
    await js(`document.querySelector('#list [data-cv="show"]').click()`);
    ok(await seen(`[...document.querySelectorAll('#list .ch.whole')].some(r=>/MAYA/.test(r.innerText)&&/Alpha · 1/.test(r.innerText))`,6000),'Characters › Whole Bible lists each character with the Binders they speak in');
    await js(`document.querySelector('#list [data-cast="MAYA"]').click()`);
    ok(await seen(`!document.getElementById('cardp').hidden&&document.getElementById('cardpT').textContent==='Character Card · Bible'`,5000),'a name there opens their Bible card');
    await js(`document.querySelector('#cardpEd .cm-content').focus()`);await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await sleep(300);
    await js(`document.querySelector('#list [data-cv="season"]').click()`);await sleep(200);
    await js(`document.querySelector('.tabs [data-t="f"]').click()`);await sleep(200);await js(`document.querySelector('.tv [data-tv="bible"]').click()`);await sleep(600);
    // Yeet Bible: the whole Bible in one file (kept for opening again below)
    await js(`window.__dl=null;window.__blobs=[];URL.__c=URL.__c||URL.createObjectURL;URL.createObjectURL=function(b){window.__blobs.push(b);return URL.__c(b)};HTMLAnchorElement.prototype.__c=HTMLAnchorElement.prototype.__c||HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(/\\.yeetbible$/.test(this.download)){window.__dl={name:this.download,blob:window.__blobs[window.__blobs.length-1]};return}return this.__c()}`);
    await js(`document.querySelector('#list [data-bset]').click()`);await sleep(400);await js(`document.getElementById('biYeet').click()`);
    ok(await seen(`!!window.__dl&&window.__dl.name==='Night Owl.yeetbible'`,8000),'Yeet Bible saves the whole Bible as “Night Owl.yeetbible”');
    await js(`window.__dl.blob.arrayBuffer().then(b=>{window.__yb=b})`);await until(`!!window.__yb`);
    // Take out of Bible (right-click a Binder in the Bible view): it moves back beside the Bible
    await js(`(()=>{const r=[...document.querySelectorAll('#list .bbin')].find(x=>/Beta/.test(x.innerText)),b=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+20,clientY:b.top+5}))})()`);await sleep(250);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Take out of Bible').click()`);
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Take copies from the Bible?'`,6000),'leaving the Bible offers copies of the shared things the Binder uses');
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Take copies').click()`);await sleep(2000);
    const out=await js(`(async()=>{const r=await navigator.storage.getDirectory();let a=false,b=true;try{await (await r.getDirectoryHandle('Beta')).getDirectoryHandle('.binder');a=true}catch(e){}try{await (await r.getDirectoryHandle('Night Owl')).getDirectoryHandle('Beta')}catch(e){b=false}return [a,b]})()`);
    ok(out[0]&&!out[1]&&await js(`[...document.querySelectorAll('#list .bbin')].length===1`),'Take out of Bible moves the Binder back beside the Bible, a Binder on its own again');
    ok(await js(`navigator.storage.getDirectory().then(r=>r.getDirectoryHandle('Beta')).then(d=>d.getDirectoryHandle('.binder')).then(d=>d.getFileHandle('dictionary.json')).then(f=>f.getFile()).then(f=>f.text()).then(t=>/Zorbly/.test(t)).catch(()=>false)`),'with copies, it takes the Bible\'s spelling words along');
    // Delete Bible, keeping its Binders: they move out first; the Bible (with its notes) goes to InText's Trash
    await js(`document.querySelector('#list [data-bset]').click()`);await sleep(400);
    await js(`document.getElementById('biDel').click()`);await until(`!document.getElementById('ask').hidden`);
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Keep its Binders').click()`);
    if(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Take copies from the Bible?'`,5000)){
      await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Take copies').click()`)}
    await sleep(2500);
    const del=await js(`(async()=>{const r=await navigator.storage.getDirectory();let bible=true,alpha=false;try{await r.getDirectoryHandle('Night Owl')}catch(e){bible=false}try{await (await r.getDirectoryHandle('Alpha')).getDirectoryHandle('.binder');alpha=true}catch(e){}return [bible,alpha]})()`);
    ok(!del[0]&&del[1]&&await js(`!document.querySelector('.crumb')`),'Delete Bible › Keep its Binders moves them back out, and the Bible goes to the Trash (not deleted)');
    const alpha=await js(`(async()=>{const a=await (await navigator.storage.getDirectory()).getDirectoryHandle('Alpha');const t=await (await (await a.getDirectoryHandle('Characters')).getFileHandle('Maya.md')).getFile().then(f=>f.text());let pic=false;try{await (await (await a.getDirectoryHandle('.binder')).getDirectoryHandle('images')).getFileHandle('Diner.png');pic=true}catch(e){}return [/#character/.test(t)&&!/\\]\\(<\\.\\.\\//.test(t),pic]})()`);
    ok(alpha[0]&&alpha[1],'and with copies, a Binder gets its characters\' Bible cards back in full, and the Bible pictures it shows');
    // Opening the Yeet Bible makes a new Bible from it
    await js(`(()=>{const f=new File([window.__yb],'Night Owl.yeetbible'),dt=new DataTransfer();dt.items.add(f);const i=document.getElementById('file');i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    ok(await seen(`!document.getElementById('ask').hidden&&/Add the Bible “Night Owl”/.test(document.getElementById('askT').textContent)`,6000),'opening a .yeetbible asks to add the Bible');
    await js(`document.getElementById('askOk').click()`);
    ok(await seen(`/Night Owl/.test((document.querySelector('.crumb')||{}).innerText||'')`,10000)&&await js(`(async()=>{const b=await (await navigator.storage.getDirectory()).getDirectoryHandle('Night Owl'),o=[];for await(const k of b.keys())o.push(k);return o.sort().join('|')})()`)==='.bible|Alpha|Beta|Bible Notes|Characters',
      'and makes it, with its Binders, notes and cards, then opens it');
    // Move to Bible: a Binder joins it, and its cards and words can move up
    await js(`(async()=>{const r=await navigator.storage.getDirectory(),d=await r.getDirectoryHandle('Gamma',{create:true}),bd=await d.getDirectoryHandle('.binder',{create:true});
      let w=await (await bd.getFileHandle('binder.json',{create:true})).createWritable();await w.write('{"app":"InText","version":1,"kind":"feature"}');await w.close();
      w=await (await bd.getFileHandle('dictionary.json',{create:true})).createWritable();await w.write('["Glorp"]');await w.close();
      w=await (await d.getFileHandle('Movie.fountain',{create:true})).createWritable();await w.write('Title: Gamma\\n\\nINT. ROOM\\n\\nSAM\\nHi.\\n');await w.close();
      const c=await d.getDirectoryHandle('Characters',{create:true});w=await (await c.getFileHandle('Sam.md',{create:true})).createWritable();await w.write('# Sam\\n\\nSam runs the room.\\n');await w.close()})()`);
    await load();
    if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(800)}
    await until(`!!document.querySelector('#spRecent .rc[data-p="/web/Gamma"]')`,8000).catch(()=>{});
    const gm=await ctxAt('#spRecent .rc[data-p="/web/Gamma"]');
    ok(gm.some(x=>/^Move to Bible/.test(x))&&gm.some(x=>/^Copy to Bible/.test(x)),'a Binder on the Shelf offers Move to Bible and Copy to Bible ('+gm.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Move to Bible/.test(b.textContent)).click()`);await sleep(250);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Night Owl').click()`);
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Share them with the Bible?'`,8000),'joining a Bible offers to move its cards and spelling words up');
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Move them up').click()`);await sleep(2500);
    const g=await js(`(async()=>{const r=await navigator.storage.getDirectory(),b=await r.getDirectoryHandle('Night Owl');const t=async(d,n)=>(await (await d.getFileHandle(n)).getFile()).text();
      let gone=true;try{await r.getDirectoryHandle('Gamma');gone=false}catch(e){}
      return [gone,/Sam runs the room/.test(await t(await b.getDirectoryHandle('Characters'),'Sam.md')),/\\]\\(<\\.\\.\\/\\.\\.\\/Characters\\/Sam\\.md>\\)/.test(await t(await (await b.getDirectoryHandle('Gamma')).getDirectoryHandle('Characters'),'Sam.md')),/Glorp/.test(await t(await b.getDirectoryHandle('.bible'),'dictionary.json'))]})()`);
    ok(g.every(Boolean),'Move them up: the Binder is in the Bible, its card is the Bible\'s (with a short card left behind), and its words are the Bible\'s ('+g.join(',')+')');
  }
  // -- The Shelf's right-click menu in a browser (OPFS): Rename…, Duplicate, Remove from Shelf, Move to Trash…
  {
    await js(`(async()=>{const r=await navigator.storage.getDirectory(),d=await r.getDirectoryHandle('Delta',{create:true});const bd=await d.getDirectoryHandle('.binder',{create:true}),bw=await (await bd.getFileHandle('binder.json',{create:true})).createWritable();await bw.write(JSON.stringify({app:'InText',version:1,kind:'feature'}));await bw.close();
      const w=await (await d.getFileHandle('Draft.fountain',{create:true})).createWritable();await w.write('Title: Delta\\n\\nINT. HALL - DAY\\n\\nQuiet.\\n');await w.close()})()`);
    await load();
    if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(800)}
    await until(`!!document.querySelector('#spRecent .rc[data-p="/web/Delta"]')`,8000).catch(()=>{});
    const ctxAt=async sel=>{await js(`(()=>{const c=document.querySelector('${sel}'),r=c.getBoundingClientRect();c.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}))})()`);await sleep(250);return js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`)};
    const dir=n=>js(`(async()=>{const r=await navigator.storage.getDirectory();try{await r.getDirectoryHandle(${JSON.stringify(n)});return true}catch(e){return false}})()`);
    const pick=t=>js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent===${JSON.stringify(t)}).click()`);
    const dm=await ctxAt('#spRecent .rc[data-p="/web/Delta"]');
    ok(['Open','Rename…','Duplicate','Remove from Shelf','Move to InText Trash…'].every(x=>dm.includes(x))&&!dm.some(x=>/^Show in/.test(x)),'a Binder\'s menu on the Shelf: Open, Rename…, Duplicate, Remove from Shelf, Move to InText Trash… ('+dm.join('|')+')');
    try{const shot=await send('Page.captureScreenshot',{format:'png'});fs.mkdirSync('/tmp/imgt',{recursive:true});fs.writeFileSync('/tmp/imgt/shelf-menu.png',Buffer.from(shot.data,'base64'))}catch(e){}
    await pick('Rename…');await answer('Echo');await sleep(800);
    ok(!(await dir('Delta'))&&await dir('Echo')&&await seen(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo"]')&&!document.querySelector('#spRecent .rc[data-p="/web/Delta"]')`,4000),'Rename… renames the Binder and its cover');
    await ctxAt('#spRecent .rc[data-p="/web/Echo"]');await pick('Duplicate');await sleep(1200);
    ok(await dir('Echo copy')&&await seen(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo copy"]')`,4000),'Duplicate makes "Echo copy" beside it, on the Shelf');
    await ctxAt('#spRecent .rc[data-p="/web/Echo copy"]');await pick('Remove from Shelf');await sleep(400);
    ok(await dir('Echo copy')&&!(await js(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo copy"]')`)),'Remove from Shelf takes the cover away and leaves the Binder');
    await load();if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(800)}
    ok(!(await js(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo copy"]')`))&&await js(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo"]')`),'…and it stays off after a reload, even though the launch finds it');
    await ctxAt('#spRecent .rc[data-p="/web/Echo"]');await pick('Move to InText Trash…');
    ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askT').textContent==='Move “Echo” to the InText Trash?'`,4000),'Move to Trash… asks first');
    await click('#askOk');await sleep(1500);
    ok(!(await dir('Echo'))&&!(await js(`!!document.querySelector('#spRecent .rc[data-p="/web/Echo"]')`)),'…then the Binder goes to InText\'s Trash and off the Shelf');
    // what's open behind the start page: saved, let go, renamed
    await js(`(async()=>{const r=await navigator.storage.getDirectory(),d=await r.getDirectoryHandle('Foxtrot',{create:true});const bd=await d.getDirectoryHandle('.binder',{create:true}),bw=await (await bd.getFileHandle('binder.json',{create:true})).createWritable();await bw.write(JSON.stringify({app:'InText',version:1,kind:'feature'}));await bw.close();const w=await (await d.getFileHandle('F.fountain',{create:true})).createWritable();await w.write('INT. F\\n\\nOne.\\n');await w.close()})()`);
    await load();if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(800)}
    await until(`!!document.querySelector('#spRecent .rc[data-p="/web/Foxtrot"]')`,8000);
    await js(`document.querySelector('#spRecent .rc[data-p="/web/Foxtrot"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1200);
    await js(`document.getElementById('bHome').click()`);await sleep(600);
    await ctxAt('#spRecent .rc[data-p="/web/Foxtrot"]');await pick('Rename…');await answer('Golf');await sleep(1200);
    ok(await dir('Golf')&&!(await dir('Foxtrot'))&&!problems.length,'renaming the Binder that\'s open behind the start page lets it go cleanly');
    await js(`document.querySelector('#spRecent .rc[data-p="/web/Golf"]').click()`);
    ok(await seen(`document.getElementById('splash').classList.contains('closed')&&/One\\./.test(document.querySelector('.cm-content').textContent)`,8000),'…and it opens again at its new name');
  }
  // -- Importing other screenplay formats through Open Screenplay: Word (.docx) by styles and by layout, Trelby, an old .doc
  {
    // a stored (uncompressed) zip, enough for a .docx
    const zlib=await import('node:zlib');
    const zip=files=>{const parts=[],dir=[];let off=0;
      for(const [name,text] of Object.entries(files)){const n=Buffer.from(name),d=Buffer.from(text),crc=zlib.crc32(d);
        const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt32LE(crc,14);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);
        const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(off,42);
        parts.push(h,n,d);dir.push(c,n);off+=30+n.length+d.length}
      const cd=Buffer.concat(dir),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(dir.length/2,8);e.writeUInt16LE(dir.length/2,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
      return Buffer.concat([...parts,cd,e])};
    const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"',esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const para=(t,o={})=>`<w:p><w:pPr>${o.style?`<w:pStyle w:val="${o.style}"/>`:''}${o.ind?`<w:ind w:left="${o.ind}"/>`:''}${o.jc?`<w:jc w:val="${o.jc}"/>`:''}</w:pPr><w:r>${o.b?'<w:rPr><w:b/></w:rPr>':''}<w:t xml:space="preserve">${esc(t)}</w:t>${o.page?'<w:br w:type="page"/>':''}</w:r></w:p>`;
    const docx=(ps,styles='')=>zip({'[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      'word/document.xml':`<?xml version="1.0"?><w:document ${W}><w:body>${ps.join('')}</w:body></w:document>`,
      ...(styles?{'word/styles.xml':`<?xml version="1.0"?><w:styles ${W}>${styles}</w:styles>`}:{})});
    const sty=(id,name,ind,caps)=>`<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr>${ind?`<w:ind w:left="${ind}"/>`:''}</w:pPr>${caps?'<w:rPr><w:caps/></w:rPr>':''}</w:style>`;
    const styled=docx([para('Night Owl',{jc:'center'}),para('Written by'),para('Paul Moore',{page:1}),
      para('int. kitchen - night',{style:'SH'}),para('Mara pours coffee.',{style:'AC'}),para('mara',{style:'CH'}),para('(to herself)',{style:'PA'}),para('I never sleep.',{style:'DI'}),para('cut to:',{style:'TR'})],
      sty('SH','Scene Heading',0,1)+sty('AC','Action',0,0)+sty('CH','Character',3168,1)+sty('PA','Parenthetical',2304,0)+sty('DI','Dialogue',1440,0)+sty('TR','Transition',5760,1));
    const indented=docx([para('INT. OFFICE - DAY'),para(''),para('Lena types.'),para(''),para('LENA',{ind:3168}),para('Who took my stapler?',{ind:1440}),para(''),para('A beat.',{b:1}),para(''),para('FADE OUT.',{jc:'right'})]);
    const flat=docx([para('EXT. BEACH - DAY'),para('Waves.'),para('SAM'),para('Where did everyone go?'),para('TESS (V.O.)'),para('(far off)'),para('Home.'),para('The tide comes in.')]);
    const trelby='\uFEFF#Version 3\n#Begin-Config \nElement/Character/Export/AllCaps:True\n#End-Config \n#Title-String 0.0,80.0,32,cb,Times,,DARK WATER\n#Title-String 0.0,100.0,12,c,Courier,,Written by\\n\\nAnn Lee\n#Start-Script \n.@ACT ONE\n.\\int. kitchen - night\n>.Ann fills a glass. The tap\n..sputters.\n.%Too much?\n._ann\n.(quietly)\n&:I asked them to fix the tap-\n>:less sink\n|:again.\n.:Twice.\n./SMASH CUT TO:\n';
    const oldDoc=Buffer.concat([Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1]),Buffer.alloc(504)]);
    // Open Screenplay with a file chosen for it: the file chooser is answered by the page itself
    const open=async(name,bytes)=>{
      await load();if(await js(`document.getElementById('splash').classList.contains('closed')`)){await js(`document.getElementById('bHome').click()`);await sleep(600)}
      await js(`(()=>{const b=Uint8Array.from(atob(${JSON.stringify(Buffer.from(bytes).toString('base64'))}),c=>c.charCodeAt(0)),f=new File([b],${JSON.stringify(name)});
        HTMLInputElement.prototype.click=function(){if(this.type!=='file')return;const d=new DataTransfer();d.items.add(f);this.files=d.files;this.dispatchEvent(new Event('change'))};
        document.getElementById('spOpenS').click()})()`);
      await sleep(1800);
    };
    // what the import wrote: the newest .fountain of that name, read back from the browser's storage
    const written=stem=>js(`(async()=>{const walk=async(d,out)=>{for await(const [n,h] of d.entries()){if(h.kind==='directory'&&n[0]!=='.')await walk(h,out);else if(h.kind==='file'&&n.startsWith(${JSON.stringify(stem)})&&n.endsWith('.fountain'))out.push(await (await h.getFile()).text())}return out};return (await walk(await navigator.storage.getDirectory(),[])).pop()||''})()`);
    await open('Styled.docx',styled);let f=await written('Styled');
    ok(/^Title: Night Owl\nCredit: Written by\nAuthor: Paul Moore/.test(f)&&/INT\. KITCHEN - NIGHT\n\nMara pours coffee\.\n\nMARA\n\(to herself\)\nI never sleep\.\n\nCUT TO:/.test(f)&&!/Night Owl\n\n.*Night Owl/s.test(f.slice(20)),'a Word screenplay made with element styles opens with its title page, scene, character, parenthetical, dialogue and transition');
    await open('Indented.docx',indented);f=await written('Indented');
    ok(/INT\. OFFICE - DAY\n\nLena types\.\n\nLENA\nWho took my stapler\?\n\n\*\*A beat\.\*\*\n\n> FADE OUT\./.test(f),'one typed with indents reads the indents (and keeps bold)');
    await open('Flat.docx',flat);f=await written('Flat');
    ok(/EXT\. BEACH - DAY\n\nWaves\.\n\nSAM\nWhere did everyone go\?\n\nTESS \(V\.O\.\)\n\(far off\)\nHome\.\n\nThe tide comes in\./.test(f),'one typed flat, with no blank lines or indents, is read from what each line looks like');
    ok(!/Unsupported/.test(await js(`document.getElementById('toast').textContent`)),'a Word file is no longer read as Fade In (it used to open blank)');
    await open('Dark Water.trelby',Buffer.from(trelby));f=await written('Dark Water');
    ok(/^Title: DARK WATER\nCredit: Written by\nAuthor: Ann Lee/.test(f)&&/# ACT ONE\n\nINT\. KITCHEN - NIGHT\n\nAnn fills a glass\. The tap sputters\.\n\n\[\[Too much\?\]\]\n\nANN\n\(quietly\)\nI asked them to fix the tap-less sink again\.\n  \nTwice\.|# ACT ONE\n\nINT\. KITCHEN - NIGHT\n\nAnn fills a glass\. The tap sputters\.\n\n\[\[Too much\?\]\]\n\nANN\n\(quietly\)\nI asked them to fix the tap-less sink again\.\nTwice\./.test(f)&&/SMASH CUT TO:/.test(f),'a Trelby screenplay opens with its title page, act, note, capitals and joined lines ('+JSON.stringify(f.slice(60,200))+')');
    await open('Old.doc',oldDoc);
    ok(/older kind of file/.test(await js(`document.getElementById('toast').textContent`)),'an old binary .doc says what to do instead of opening its bytes');
  // -- PDFs: InText's own reader, then PDF.js (Settings › Saving › Open PDFs with PDF.js) for what it can't open
  {
    const fx=n=>fs.readFileSync(new URL('./fixtures/'+n,import.meta.url));
    const toast=()=>js(`document.getElementById('toast').textContent`);
    await js(`localStorage.removeItem('fountain:pdfjs')`);
    await open('The Long Night.pdf',fx('intext-export.pdf'));let f=await written('The Long Night');
    ok(/^Title: THE LONG NIGHT\nCredit: Written by\nAuthor: Paul Moore\nContact:\n    paul@example\.com\n    555 0100\nDraft date: December 2026/.test(f)&&/INT\. DINER - NIGHT #1#\n\nMaya wipes the \*\*counter\*\* slowly\. The neon sign outside \*buzzes\* and flickers, casting a pink glow across the empty booths and the chrome stools by the window\.\n\nMAYA\n\(without looking up\)\nWe're closed\./.test(f),'a PDF InText exported opens again: title page, scene numbers, bold and italic, paragraphs joined, parenthetical');
    ok(/BRAD\nLeft\.\n\nCARL\^\nRight\./.test(f)&&/> FADE OUT\./.test(f)&&/> THE END </.test(f)&&/\nCUT TO:\n/.test(f)&&!/\(MORE\)|CONT'D/.test(f),'…with dual dialogue, transitions and centered text, and no (MORE) or (CONT\'D) left from the page breaks');
    await open('Garage.pdf',fx('chrome-print.pdf'));f=await written('Garage');
    ok(/^INT\. GARAGE - NIGHT\n\nRay tinkers with an engine that refuses to start no matter what he tries, and he's tried everything\.\n\nRAY\n\(muttering\)\nCome on, come on\. Just once, for me\. I'm begging you here\.\n\nCUT TO:\n\nEXT\. DRIVEWAY - DAY\n\nThe car \*\*roars\*\* to life\./.test(f),'one printed by a browser (fonts with a ToUnicode map) opens with its layout read');
    await open('Night Owl.pdf',fx('libreoffice.pdf'));f=await written('Night Owl');
    ok(/^Title: Night Owl\nCredit: Written by\nAuthor: Paul Moore\nContact: paul@example\.com/.test(f)&&/INT\. KITCHEN - NIGHT\n\nMara pours coffee\. The pot is \*\*empty\*\*\n\nMARA\n\(to herself\)\nI never sleep\.\n\nJOE \(O\.S\.\)\nNobody does\.\n\nCUT TO:/.test(f),'one from a word processor (words in kerned pieces) too');
    await open('Cut short.pdf',fx('intext-export.pdf').subarray(0,300));
    ok(/damaged/.test(await toast()),'a PDF cut short says so plainly ('+(await toast()).slice(0,60)+'…)');
    // hostile PDFs: each is refused or read quickly, with a plain word, never a frozen or crashed app
    {
      const zl=await import('node:zlib'),E=t=>Buffer.from(t,'latin1');
      const pdfOf=(objs,trailer='trailer<</Root 1 0 R>>')=>Buffer.concat([E('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n'),...objs.map(o=>typeof o==='string'?E(o):o),E('\n'+trailer)]);
      const page=(res,contents='4 0 R')=>`2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]${res?'/Resources'+res:''}/Contents ${contents}>>endobj\n`;
      const stream=(n,dict,data)=>Buffer.concat([E(`${n} 0 obj<<${dict}/Length ${data.length}>>stream\n`),Buffer.isBuffer(data)?data:E(data),E('\nendstream endobj\n')]);
      // a compression bomb: 150 KB that unpacks to 150 MB
      const bomb=pdfOf([page(''),stream(4,'/Filter/FlateDecode',zl.deflateSync(Buffer.alloc(150*1024*1024,32),{level:9}))]);
      let t0=Date.now();await open('Bomb.pdf',bomb);
      ok(/unpacks to more than InText opens at once/.test(await toast())&&Date.now()-t0<15000,'a PDF that unpacks to far more than any screenplay (a compression bomb) is refused, quickly ('+(bomb.length>>10)+' KB, '+((Date.now()-t0)/1000).toFixed(1)+' s)');
      // a drawing that draws itself seven times over
      const self=pdfOf([page('<</XObject<</X 5 0 R>>>>'),stream(4,'','/X Do'),stream(5,'/Type/XObject/Subtype/Form/Resources<</XObject<</X 5 0 R>>>>','/X Do /X Do /X Do /X Do /X Do /X Do /X Do')]);
      t0=Date.now();await open('Self.pdf',self);
      ok(Date.now()-t0<8000&&/no text|damaged/.test(await toast()),'a drawing that draws itself over and over isn\'t followed round (an answer in '+((Date.now()-t0)/1000).toFixed(1)+' s)');
      // a font whose character table claims thousands of ranges of 65,536 codes
      const cmap='begincodespacerange <0000> <FFFF> endcodespacerange '+Array.from({length:3000},()=>'1 beginbfrange <0000> <FFFF> <0041> endbfrange').join(' ');
      const fat=pdfOf([page('<</Font<</F1 6 0 R>>>>'),stream(4,'','BT /F1 12 Tf 72 700 Td <00410042> Tj ET'),'6 0 obj<</Type/Font/Subtype/Type0/BaseFont/X/Encoding/Identity-H/DescendantFonts[7 0 R]/ToUnicode 8 0 R>>endobj\n7 0 obj<</Type/Font/Subtype/CIDFontType2/W[0 2000000000 500]>>endobj\n',stream(8,'',cmap)]);
      t0=Date.now();await open('Fat.pdf',fat);
      ok(Date.now()-t0<8000,'a font with an enormous character table is read in a moment ('+((Date.now()-t0)/1000).toFixed(1)+' s)');
      // an object stream that claims a billion objects
      const liar=pdfOf(['2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\n',stream(5,'/Type/ObjStm/N 1000000000/First 4','1 0 ')]);
      t0=Date.now();await open('Liar.pdf',liar);
      ok(Date.now()-t0<8000&&/damaged|no text/.test(await toast()),'a PDF that claims a billion objects is answered plainly, not by running out of memory');
    }
    await open('Locked.pdf',fx('locked-empty.pdf'));
    ok(/locked with a password[\s\S]*Open PDFs with PDF\.js/.test(await toast()),'a locked PDF says InText’s own reader can’t open it, and which setting can');
    // PDF.js: the official package from npm (its integrity checked against the registry's), served for the CDN's address
    let tgz=null;
    try{
      if(process.env.PDFJS_TGZ)tgz=fs.readFileSync(process.env.PDFJS_TGZ);
      else{const meta=await (await fetch('https://registry.npmjs.org/pdfjs-dist/6.5.438')).json(),b=Buffer.from(await (await fetch(meta.dist.tarball)).arrayBuffer());
        const c=await import('node:crypto');if('sha512-'+c.createHash('sha512').update(b).digest('base64')===meta.dist.integrity)tgz=b}
    }catch(e){}
    if(!tgz)console.log('  skip PDF.js: the pdfjs-dist package couldn’t be fetched from npm here (set PDFJS_TGZ to a copy of pdfjs-dist-6.5.438.tgz)');
    else{
      const zl=await import('node:zlib'),tar=zl.gunzipSync(tgz),files={};
      for(let o=0;o+512<=tar.length;){const name=tar.toString('utf8',o,o+100).replace(/\0.*$/s,''),size=parseInt(tar.toString('utf8',o+124,o+136).replace(/\0.*$/s,'').trim()||'0',8);if(!name)break;files[name.replace(/^package\//,'')]=tar.subarray(o+512,o+512+size);o+=512+Math.ceil(size/512)*512}
      const real=n=>files[n]||null;
      await send('Fetch.enable',{patterns:[{urlPattern:'https://api.openverse.org/*'},{urlPattern:'https://cdn.jsdelivr.net/npm/pdfjs-dist@*'}]});
      await js(`localStorage.setItem('fountain:pdfjs','on')`);
      // a changed copy is refused: nothing kept, and InText's own reader opens what it can
      pdfjsServe=n=>{const b=real(n);if(!b)return null;if(/worker/.test(n)){const c=Buffer.from(b);c[100]^=1;return c}return b};
      await open('Tampered.pdf',fx('intext-export.pdf'));f=await written('Tampered');
      ok(/INT\. DINER - NIGHT #1#/.test(f)&&!(await js(`caches.open('pdfjs-6.5.438').then(c=>c.keys()).then(k=>k.some(r=>/worker/.test(r.url)))`)),'a PDF.js download that isn’t the pinned file is thrown away, never kept, and InText’s own reader opens the PDF');
      await open('Locked again.pdf',fx('locked-empty.pdf'));
      ok(/wasn’t the expected file/.test(await toast()),'…and what only PDF.js could open says the download wasn’t the expected file');
      pdfjsServe=real;pdfjsAsked.length=0;
      await open('Unlocked.pdf',fx('locked-empty.pdf'));await sleep(1500);f=await written('Unlocked');
      ok(/INT\. DINER - NIGHT #1#\n\nMaya wipes the \*\*counter\*\* slowly/.test(f)&&/BRAD\nLeft\.\n\nCARL\^\nRight\./.test(f)&&pdfjsAsked.includes('legacy/build/pdf.worker.min.mjs'),'the real PDF.js is downloaded, checked and used: a PDF locked with an empty password opens, bold and dual dialogue included');
      ok(await js(`caches.open('pdfjs-6.5.438').then(c=>c.keys()).then(k=>k.length===2)`),'…and it’s kept for next time');
      pdfjsAsked.length=0;
      await open('Password.pdf',fx('locked-night.pdf'));
      ok(await seen(`!document.getElementById('ask').hidden&&document.getElementById('askI').type==='password'`,6000),'a PDF with a real password asks for it, typed as dots');
      await answer('wrong');
      ok(await seen(`!document.getElementById('ask').hidden&&/didn’t open it/.test(document.getElementById('askM').textContent)`,6000),'a wrong password asks again');
      await answer('night');await sleep(1500);f=await written('Password');
      ok(/INT\. DINER - NIGHT #1#/.test(f)&&pdfjsAsked.length===0&&await js(`document.getElementById('askI').type==='text'&&document.getElementById('askI').value===''`),'the right one opens it, with the kept PDF.js (nothing downloaded again), and the box forgets it');
    }
    await js(`localStorage.removeItem('fountain:pdfjs')`);
    // a screenplay laid out with spaces, as Celtx's text export does (only the names pushed in), is converted, not a note
    const celtx=['INT. LOBBY - DAY','','Rain drums on the glass doors. A clerk waits behind the desk, watching the','clock.','','                    CLERK','(without looking up)','We close at six.','','                    DANA','Then I have four minutes.','','EXT. STREET - NIGHT','','Empty.','','                    CLERK','Goodnight.'].join('\n');
    await open('Lobby.txt',Buffer.from(celtx));f=await written('Lobby');
    ok(/^INT\. LOBBY - DAY\n\nRain drums on the glass doors\. A clerk waits behind the desk, watching the clock\.\n\nCLERK\n\(without looking up\)\nWe close at six\.\n\nDANA\nThen I have four minutes\.\n\nEXT\. STREET - NIGHT\n\nEmpty\.\n\nCLERK\nGoodnight\./.test(f),'a .txt screenplay laid out with spaces (Celtx’s text export) opens as a screenplay, wrapped lines joined ('+JSON.stringify(f.slice(0,80))+')');
    // -- Export to Word, Export as Text and Sides, from the Export panel; each read back by Open Screenplay
    {
      // (with a stray vertical tab, as a paste from Word can bring: XML can't hold one, so the Word file must leave it out)
      const src=fx('the-long-night.fountain').toString('utf8').replace('Maya puts the rag down.','Maya puts the rag\u000b down.');
      await open('The Long Night Script.fountain',Buffer.from(src));
      await until(`document.getElementById('splash').classList.contains('closed')`,8000);await sleep(800);
      // downloads caught as they're made (a browser downloads exports)
      const catchDownloads=()=>js(`window.__dls=[];URL.__c2=URL.__c2||URL.createObjectURL;URL.createObjectURL=function(b){window.__lastBlob=b;return URL.__c2(b)};HTMLAnchorElement.prototype.__c2=HTMLAnchorElement.prototype.__c2||HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(/\.(docx|txt|pdf)$/.test(this.download||'')){window.__dls.push({name:this.download,blob:window.__lastBlob});return}return HTMLAnchorElement.prototype.__c2.call(this)}`);
      await catchDownloads();
      const exportAs=async(m,before)=>{await catchDownloads();await js(`window.__dls=[]`);await js(`document.querySelector('#expd [data-m="${m}"]').click()`);await until(`!document.getElementById('pdfd').hidden`,6000);await sleep(400);if(before)await before();await js(`document.getElementById('pdfGo').click()`);await until(`window.__dls.length>0`,8000);
        return js(`window.__dls[0].blob.arrayBuffer().then(b=>{let s='';const u=new Uint8Array(b);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return {name:window.__dls[0].name,b64:btoa(s)}})`)};
      const opened=()=>js(`!document.getElementById('pdfd').hidden`);
      ok(await js(`['docx','txt','sides'].every(m=>!!document.querySelector('#expd [data-m="'+m+'"]'))`),'the Export panel offers Word, Text and Sides');
      // Word
      let r=await exportAs('docx',async()=>{
        ok(await js(`document.getElementById('pdfH').textContent==='Export to Word'&&document.getElementById('oWm').closest('label').hidden&&document.getElementById('oSplit').closest('label').hidden&&!document.getElementById('oNums').closest('label').hidden&&/Word sets its own page breaks/.test(document.getElementById('pdfFmtNote').textContent)`),'Export to Word shows the options Word can carry, and says Word sets its own page breaks');
      });
      const docx=Buffer.from(r.b64,'base64');
      ok(/^The Long Night Script( \d+)?\.docx$/.test(r.name)&&docx[0]===0x50&&docx[1]===0x4b,'it saves “The Long Night Script.docx”, a zip as Word files are');
      await open('Word Copy.docx',docx);let f=await written('Word Copy');
      ok(/Maya puts the rag down\./.test(f),'a character XML can\'t hold (a stray vertical tab) is left out, so the Word file still opens');
      ok(/^Title: THE LONG NIGHT\nCredit: Written by\nAuthor: Paul Moore\nContact:\n    paul@example\.com\n    555 0100\nDraft date: \w+ \d+, \d{4}/.test(f)&&/INT\. DINER - NIGHT\n\nMaya wipes the \*\*counter\*\* slowly\. The neon sign outside \*buzzes\* and flickers/.test(f)&&/MAYA\n\(without looking up\)\nWe're closed\./.test(f)&&/BRAD\nLeft\.\n\nCARL\^\nRight\./.test(f)&&/> THE END </.test(f)&&/> FADE OUT\./.test(f),'the Word file opens back as the same screenplay: title page, styles, emphasis, dual dialogue, centered text, transitions');
      // Text
      await open('The Long Night Script.fountain',Buffer.from(src));await until(`document.getElementById('splash').classList.contains('closed')`,8000);await sleep(600);
      
      r=await exportAs('txt',async()=>{ok(await js(`document.getElementById('pdfH').textContent==='Export as Text'&&document.getElementById('oColors').closest('label').hidden&&document.getElementById('oWm').closest('label').hidden`),'Export as Text hides what plain text can’t carry (colors, a watermark)')});
      const txt=Buffer.from(r.b64,'base64').toString('utf8');
      ok(/^The Long Night Script( \d+)?\.txt$/.test(r.name)&&/\n {23}THE LONG NIGHT\n/.test(txt)&&/\fINT\. DINER - NIGHT\n\nMaya wipes the counter slowly\./.test(txt)&&/\n {22}MAYA\n {16}\(without looking up\)\n {10}We're closed\./.test(txt)&&/\n {51}FADE OUT\./.test(txt),'the text is laid out like the PDF: names 22 spaces in, parentheticals 16, dialogue 10, transitions flush right, pages split by form feeds');
      await open('Text Copy.txt',Buffer.from(txt));f=await written('Text Copy');
      ok(/^Title: THE LONG NIGHT/.test(f)&&/MAYA\n\(without looking up\)\nWe're closed\./.test(f)&&/BRAD\nLeft\.\n\nCARL\^\nRight\./.test(f)&&/> THE END </.test(f),'…and opens back as a screenplay, title page and dual dialogue included');
      // Sides
      await open('The Long Night Script.fountain',Buffer.from(src));await until(`document.getElementById('splash').classList.contains('closed')`,8000);await sleep(600);
      await catchDownloads();await js(`document.querySelector('#expd [data-m="sides"]').click()`);await until(`!document.getElementById('pdfd').hidden`,6000);await sleep(400);
      ok(await js(`document.getElementById('pdfH').textContent==='Sides'&&!document.getElementById('sidesBox').hidden&&document.getElementById('oNums').checked&&document.querySelectorAll('#sidesList input').length===3&&[...document.querySelectorAll('#sidesList label')].map(l=>l.querySelector('b').textContent+' '+l.querySelector('span').textContent).join('|')==='1 INT. DINER - NIGHT|2 EXT. PARKING LOT - CONTINUOUS|3 INT. CAR - LATER'`),'Sides lists the scenes with their numbers, scene numbers on');
      await js(`document.getElementById('sidesNone').click()`);
      await js(`(()=>{const c=document.querySelector('#sidesList input[data-i]:not([data-i="'+document.querySelector('#sidesList input').dataset.i+'"])');[...document.querySelectorAll('#sidesList input')].slice(1).forEach(x=>{x.checked=true;x.dispatchEvent(new Event('change',{bubbles:true}))})})()`);await sleep(300);
      const prevText=await js(`document.getElementById('pdfPrev').innerText`);
      ok(!/DINER|Maya wipes/.test(prevText)&&/PARKING LOT/.test(prevText)&&/INT\. CAR - LATER/.test(prevText)&&!/THE LONG NIGHT/.test(prevText),'the preview shows only the scenes ticked (2 and 3), with no title page');
      await js(`window.__dls=[];document.getElementById('pdfGo').click()`);await until(`window.__dls.length>0`,8000);
      r=await js(`window.__dls[0].blob.arrayBuffer().then(b=>{let s='';const u=new Uint8Array(b);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return {name:window.__dls[0].name,b64:btoa(s)}})`);
      ok(/^The Long Night Script( \d+)? - Sides\.pdf$/.test(r.name),'Sides saves “The Long Night Script - Sides.pdf”');
      await open('Sides Copy.pdf',Buffer.from(r.b64,'base64'));f=await written('Sides Copy');
      ok(/^EXT\. PARKING LOT - CONTINUOUS #2#/.test(f)&&/INT\. CAR - LATER #3#\n\nSilence\./.test(f)&&!/DINER|Maya/.test(f),'…and holds just those scenes, numbered 2 and 3 as in the full script');
      void opened;
    }
    await open('Shopping.txt',Buffer.from('eggs\nmilk\n   bread\n'));
    ok(await js(`!document.getElementById('splash').classList.contains('closed')||!!document.querySelector('.cm-content')`),'an ordinary .txt still opens as it is');
  }
  }
  // ---- Pictures in notes, character facts and Today, in a Binder of their own ----
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x,{create:true});
      let v=${JSON.stringify(text??null)};if(v===null){const c=document.createElement('canvas');c.width=40;c.height=30;c.getContext('2d').fillRect(0,0,40,30);v=await new Promise(r=>c.toBlob(r,'image/png'))}
      const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close()})()`);
    const get=p=>js(`(async()=>{try{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(n)).getFile()).text()}catch(e){return null}})()`);
    const openRow=async rel=>{await js(`[...document.querySelectorAll('#list .fr')].find(r=>r.dataset.rel===${JSON.stringify(rel)}).click()`);await sleep(700)};
    const key=async(k,vk,mod=0)=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod});await sleep(150)};
    const pics=sel=>js(`[...document.querySelectorAll('${sel||'#ed'} .img-wrap')].map(w=>[w.dataset.name.split('/').pop(),!!w.querySelector('img[src^="blob:"]'),(w.querySelector('img')||{}).alt||w.textContent].join())`);
    await put('Album/The Album.fountain','INT. DINER - DAY\n\nMaya wipes the counter.\n\nMAYA\nCome on, come on.\n\nBOB\nHey.\n\nEXT. LOT - DAY\n\nBob waits.\n\nMAYA\nThere you are.\n');
    await put('Album/.binder/images/maya (1).png');await put('Album/.binder/images/spare.png');await put('Album/Notes/img/map.png');
    await put('Album/.binder/images.json',JSON.stringify({'maya (1).png':{width:3,px:[40,30]},'spare.png':{width:2,px:[40,30]}}));
    await put('Album/Characters/Maya.md','# Maya\n\n#character\n');
    const note='# Look\n\n![Maya at the counter](../.binder/images/maya%20%281%29.png)\n\nbelow\n\n![](img/map.png)\n\n![web](https://example.org/x.png)\n\n![out](../../../x.png)\n\nlast\n';
    await put('Album/Notes/Look.md',note);
    await load();await js(`document.querySelector('#spRecent .rc[data-p$="/Album"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(900);
    if(await seen(`!document.getElementById('bkd').hidden`,3000)){await js(`document.getElementById('bkX').click()`);await sleep(300)}
    await until(`!document.getElementById('auditd').hidden`,6000);const au=await js(`document.getElementById('auditList').innerText`);
    ok(/spare\.png/.test(au)&&/any screenplay or note/.test(au)&&!/maya \(1\)\.png/.test(au),'the Binder check calls a picture unused only when no note shows it either ('+au.replace(/\s+/g,' ').slice(0,160)+')');
    await js(`document.getElementById('auditX').click()`);await sleep(400);
    // Character facts
    await infobar('c');
    await js(`document.querySelector('#list [data-facts="MAYA"]').click()`);await sleep(200);
    const facts=await js(`(document.querySelector('.cfacts')||{}).innerText`);
    ok(/2 lines, 7 words \(88% of the dialogue\)/.test(facts)&&/First in/.test(facts)&&/BOB/.test(facts)&&await js(`document.activeElement.dataset.facts==='MAYA'&&document.activeElement.getAttribute('aria-expanded')==='true'&&[...document.querySelectorAll('.cfw .chips button')].map(b=>b.textContent).join()==='1,2'`),'a character’s scene count opens their facts: what they say, where they first appear, who they’re with ('+String(facts).replace(/\s+/g,' ')+')');
    await js(`document.querySelector('#list [data-facts="MAYA"]').click()`);ok(await js(`!document.querySelector('.cfacts')`),'and closes them');
    // Today
    await js(`localStorage.removeItem('fountain:today');document.querySelector('.tabs [data-t="s"]').click()`);await sleep(300);
    await js(`document.querySelector('#ed .cm-content').focus()`);await key('End',35,2);
    for(const ch of '\n\nThree more words')await send('Input.insertText',{text:ch});await sleep(700);
    ok(await js(`document.getElementById('tdW').textContent==='3 words'&&!document.getElementById('today').hidden`),'Today counts the words typed ('+await js(`document.getElementById('today').innerText`)+')');
    await key('a',65,2);await key('Backspace',8);await sleep(600);const cut=await js(`document.getElementById('tdW').textContent`);await key('z',90,2);await sleep(600);
    ok(cut==='0 words'&&await js(`document.getElementById('tdW').textContent==='3 words'`),'deleting everything takes it to 0, not below, and Undo brings today’s words back');
    if(!(await js(`document.body.classList.contains('open')`)))await infobar('s');
    await js(`document.getElementById('today').click()`);await sleep(200);await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Set a target/.test(b.textContent)).click()`);await answer('300');
    ok(await js(`document.getElementById('tdW').textContent==='3 words of 300'&&document.querySelector('#tdBar s').style.width==='1%'&&!document.getElementById('tdBar').hidden`),'a target shows beside it, with a thin bar');
    await js(`document.querySelector('#lookd [data-m="today"]').click()`);const off=await js(`document.getElementById('today').hidden&&document.getElementById('tdS').textContent==='Off'`);await js(`document.querySelector('#lookd [data-m="today"]').click()`);
    ok(off&&await js(`!document.getElementById('today').hidden`),'Settings › View › Today hides it, and shows it again');
    // Pictures in notes
    await infobar('f');await js(`(()=>{const r=[...document.querySelectorAll('#list .fr')].find(x=>x.dataset.rel==='Notes');if(!r.classList.contains('open'))r.click()})()`);await sleep(400);
    await openRow('Notes/Look.md');await sleep(600);
    let p=await pics();
    ok(p.length===2&&p[0]==='maya (1).png,true,Maya at the counter'&&p[1]==='map.png,true,map.png','a note shows its pictures: one the Binder keeps and one beside the note ('+p.join(' | ')+')');
    ok(await js(`/\\nweb\\n[\\s\\S]*\\nout\\n/.test(document.querySelector('#ed .cm-content').innerText)`)&&!openverseAsked.some(u=>/example\.org\/x/.test(u)),'a web address or a path out of the Binder stays text, and nothing is fetched');
    ok(await js(`document.getElementById('today').hidden||getComputedStyle(document.getElementById('today')).display==='none'`),'Today is about screenplays: not in a note');
    // the keyboard goes into a picture's line and out again
    await js(`document.querySelector('#ed .cm-content').focus()`);await key('Home',36,2);await key('ArrowDown',40);await key('ArrowDown',40);
    ok(await js(`/!\\[Maya at the counter\\]\\(\\.\\.\\/\\.binder/.test(document.querySelector('#ed .cm-content').innerText)`)&&(await pics()).length===1,'the arrow keys step into a picture: its line shows as written, to edit');
    await key('ArrowDown',40);ok((await pics()).length===2,'and stepping off draws it again');
    // insert the picture-menu way
    const right=(sel)=>js(`(()=>{const l=document.querySelector(${JSON.stringify(sel)}),b=l.getBoundingClientRect();l.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:b.left+6,clientY:b.top+6}))})()`);
    await right('#ed .img-wrap');await sleep(400);const im=await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`);
    ok(im.some(x=>/✓ Medium/.test(x))&&im.includes('Replace picture…')&&im.includes('Remove from note'),'right-click a picture: its width, Replace picture and Remove from note ('+im.join('|')+')');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Large/.test(b.textContent)).click()`);await sleep(500);
    ok(/"maya \(1\)\.png":\{[^}]*"width":4/.test((await get('Album/.binder/images.json')).replace(/\s/g,'').replace('maya(1)','maya (1)')),'a width is kept with the Binder’s pictures');
    await right('#ed .cm-line');await sleep(500);ok((await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`)).includes('Insert picture here…'),'a note’s menu offers Insert picture here…');
    // choosing a file: the file box answered by the test
    await js(`window.__click=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type!=='file')return window.__click.call(this);const i=this,c=document.createElement('canvas');c.width=50;c.height=20;c.getContext('2d').fillRect(0,0,50,20);
      c.toBlob(b=>{const t=new DataTransfer();t.items.add(new File([b],'New One.png',{type:'image/png'}));i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}))},'image/png')};[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Insert picture here…').click()`);
    ok(await seen(`[...document.querySelectorAll('#ed .img-wrap img')].some(i=>i.alt==='New One')`,6000),'Insert picture puts it in the note and shows it');
    await js(`HTMLInputElement.prototype.click=window.__click`);await sleep(1500);
    const saved=await get('Album/Notes/Look.md');ok(/!\[New One\]\(\.\.\/\.binder\/images\/New%20One\.(png|jpg)\)/.test(saved),'as ordinary Markdown, with the path to the file, so other apps show it too');
    // moved a folder deeper: every path follows
    await js(`document.querySelectorAll('.modal:not([hidden])').forEach(m=>m.hidden=true)`);await put('Album/Notes/Deep/x.md','x');
    await js(`document.getElementById('bbRef').click()`);await sleep(700);
    await js(`(()=>{const r=[...document.querySelectorAll('#list .fr')].find(x=>x.dataset.rel==='Notes/Look.md');(r.querySelector('.mo')||r.parentNode.querySelector('.mo')).click()})()`);await sleep(300);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Move to/.test(b.textContent)&&!/Binder/.test(b.textContent)).click()`);await until(`!document.getElementById('ask').hidden`);
    await js(`[...document.querySelectorAll('#askL button')].find(b=>b.textContent==='Notes/Deep').click()`);await sleep(1500);
    const mv=await get('Album/Notes/Deep/Look.md')||'';
    ok(/\(\.\.\/\.\.\/\.binder\/images\/maya%20%281%29\.png\)/.test(mv)&&/\(\.\.\/img\/map\.png\)/.test(mv)&&(await pics()).length===3,'a note moved to another folder keeps its pictures, kept and beside it ('+JSON.stringify([mv,await pics(),await js(`document.getElementById('toast').textContent`)])+')');
    // the health check: what a note shows isn't unused
    await infobar('f');await js(`document.querySelector('#bbar button[id="bbSet"],#bbSet')?.click()`);await sleep(900);
    const st=await js(`(document.getElementById('bsImgs')||{}).innerText`);ok(/maya \(1\)\.png\s*in 1 note/.test(st)&&/spare\.png\s*not used/.test(st),'Binder Settings counts the notes that show a picture ('+String(st).replace(/\s+/g,' ')+')');
    await js(`document.querySelectorAll('.modal:not([hidden])').forEach(m=>m.hidden=true)`);
  }
  // ---- Two versions of one file: a conflict, and a sync service's copy ----
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x,{create:true});const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const get=p=>js(`(async()=>{try{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(n)).getFile()).text()}catch(e){return null}})()`);
    const backups=()=>js(`(async()=>{let d=await navigator.storage.getDirectory();for(const x of ['Clash','.binder','backups'])d=await d.getDirectoryHandle(x);const o=[];for await(const [n,h] of d.entries())if(h.kind==='file')o.push(await (await h.getFile()).text());return o})()`);
    const press=t=>js(`(()=>{const b=[...document.querySelectorAll('.modal:not([hidden]) button,#ctx button')].find(b=>b.textContent.startsWith(${JSON.stringify(t)}));if(b)b.click();return !!b})()`);
    const base='INT. DINER - NIGHT\n\nRain on the windows.\n\nMAYA\nWe close at four.\n\nEXT. LOT - DAY\n\nA car idles.\n',copy="Clash (Pat's conflicted copy 2026-12-30).fountain";
    await put('Clash/Clash.fountain',base);await put('Clash/'+copy,base.replace('We close at four.','We never close.'));await put('Clash/.binder/binder.json','{"app":"InText","version":1,"kind":"feature","backups":{"mode":"age","days":30}}');
    await load();await js(`localStorage.setItem('fountain:last:'+[...document.querySelectorAll('#spRecent .rc')].map(r=>r.dataset.p).find(p=>/\\/Clash$/.test(p)),'Clash.fountain');document.querySelector('#spRecent .rc[data-p$="/Clash"]').click()`);
    await until(`document.getElementById('splash').classList.contains('closed')`);
    // the Binder check lists the copy, with a way to compare it
    const listed=await seen(`!document.getElementById('auditd').hidden&&!!document.querySelector('#auditList .cmpgo')`,8000);
    ok(listed,'the Binder check lists the conflict copy, with Compare… beside it');
    await js(`document.querySelector('#auditList .cmpgo').click()`);await until(`!document.getElementById('cmpd').hidden`);
    const shown=await js(`({t:document.getElementById('cmpH').textContent,o:document.getElementById('cmpOut').innerText,b:[...document.querySelectorAll('#cmpd .dbtns button')].filter(b=>b.offsetParent).map(b=>b.textContent),a:document.getElementById('auditd').hidden,s:document.getElementById('cmpStat').textContent})`);
    ok(shown.t==='Compare Two Versions'&&/We never close/.test(shown.o)&&/We close at four/.test(shown.o)&&shown.a&&/^Done\|Open the copy\|Move the copy to .*Trash…\|Use the copy…\|Merge…$/.test(shown.b.join('|')),'it opens the copy and the original side by side ('+JSON.stringify([shown.s,shown.b])+')');
    await press('Use the copy');await until(`!document.getElementById('ask').hidden`);await press('Use the copy');await sleep(1800);
    ok(/We never close/.test(await get('Clash/Clash.fountain'))&&await get('Clash/'+copy)===null&&(await backups()).some(t=>/We close at four/.test(t))&&await js(`/We never close/.test(document.querySelector('#ed .cm-content').innerText)`),'Use the copy: the original takes its text, the old text is in Backups, the copy is in the Trash');
    // changed elsewhere while there are unsaved edits, in another place: merged
    const ed=()=>js(`document.querySelector('#ed .cm-content').innerText`),keyz=async(k,vk,mod=0)=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:vk,modifiers:mod});await sleep(150)};
    const now=()=>get('Clash/Clash.fountain');
    await js(`document.querySelector('#ed .cm-content').focus()`);await keyz('Home',36,2);await keyz('End',35);
    await put('Clash/Clash.fountain',(await now()).replace('A car idles.','A truck idles.').replace('Rain on','Heavy rain on'));
    await send('Input.insertText',{text:' MINE'});await sleep(1900);
    let f=await now();
    ok(/NIGHT MINE/.test(f)&&/A truck idles/.test(f)&&/Heavy rain/.test(f)&&/A truck idles/.test(await ed())&&await js(`document.getElementById('mgd').hidden&&document.getElementById('ask').hidden`)&&/^Merged 2 changes made outside InText/.test(await js(`document.getElementById('toast').textContent`)),'changes in different places are merged, with a word and nothing asked');
    ok((await backups()).some(t=>/NIGHT MINE/.test(t)&&/A car idles/.test(t))&&(await backups()).some(t=>!/MINE/.test(t)&&/A truck idles/.test(t)),'both versions are in Backups as they were');
    await js(`document.querySelector('#toast button').click()`);await sleep(300);
    ok(await js(`!document.getElementById('cmpd').hidden&&document.getElementById('cmpH').textContent==='What Came In'&&/truck/.test(document.getElementById('cmpOut').innerText)&&!/MINE/.test(document.querySelector('#cmpOut .add').innerText)`),'See shows what came in');
    await js(`document.getElementById('cmpX').click()`);await sleep(200);
    await send('Input.insertText',{text:'!'});await sleep(200);const at=/NIGHT MINE!/.test(await ed());await keyz('z',90,2);await keyz('z',90,2);await sleep(1500);
    ok(at&&!/MINE/.test(await ed())&&/A truck idles/.test(await now())&&/Heavy rain/.test(await now()),'the cursor stayed where I was writing, and Undo takes back my words, not theirs');
    // the same place: the panel
    await js(`document.querySelector('#ed .cm-content').focus()`);await keyz('Home',36,2);await keyz('End',35);
    await put('Clash/Clash.fountain',(await now()).replace('INT. DINER - NIGHT','INT. DINER - LATER THAT NIGHT').replace('We never close.','We never, ever close.'));
    await send('Input.insertText',{text:', STILL'});await until(`!document.getElementById('mgd').hidden`);await sleep(300);
    const pn=await js(`({t:document.getElementById('mgH').textContent,m:document.getElementById('mgM').textContent,n:document.querySelectorAll('#mgList fieldset').length,x:document.getElementById('mgList').innerText,b:document.getElementById('mgOk').textContent,d:document.getElementById('mgOk').disabled})`);
    ok(pn.t==='This screenplay changed outside InText'&&pn.n===1&&/NIGHT, STILL/.test(pn.x)&&/LATER THAT NIGHT/.test(pn.x)&&pn.b==='1 to choose'&&pn.d&&/Everything else is merged already/.test(pn.m),'a place both changed: only that is asked, and Merge waits for a choice ('+JSON.stringify([pn.b,pn.m])+')');
    await keyz('Escape',27);ok(await js(`document.getElementById('mgd').hidden`)&&/STILL/.test(await ed())&&!/STILL/.test(await now()),'Escape leaves my edit unsaved, and writes nothing');
    await send('Input.insertText',{text:' HERE'});await until(`!document.getElementById('mgd').hidden`);
    await js(`document.querySelector('#mgList input[value="mine"]').click()`);ok(await js(`document.getElementById('mgOk').textContent==='Merge'&&!document.getElementById('mgOk').disabled`),'choosing makes Merge ready');
    await js(`document.getElementById('mgOk').click()`);await sleep(1500);f=await now();
    ok(/NIGHT, STILL HERE/.test(f)&&!/LATER/.test(f)&&/never, ever/.test(f)&&/never, ever/.test(await ed()),'Mine there, and their other change is in');
    // one whole version instead
    await put('Clash/Clash.fountain',f.replace('STILL HERE','THEIRS'));await js(`document.querySelector('#ed .cm-content').focus()`);await keyz('Home',36,2);await keyz('End',35);await send('Input.insertText',{text:' MY EDIT'});await until(`!document.getElementById('mgd').hidden`);
    await press('Choose a whole');await until(`!document.getElementById('ask').hidden`);await press('See what');await until(`!document.getElementById('cmpd').hidden`);await sleep(200);
    const two=await js(`({t:document.getElementById('cmpH').textContent,b:[...document.querySelectorAll('#cmpd .dbtns button')].filter(b=>b.offsetParent).map(b=>b.textContent)})`);
    ok(two.t==='Their Version and Yours'&&two.b.join('|')==='‹ Back|Keep both|Use theirs|Keep mine','Choose a whole version… still offers one or the other, or both ('+JSON.stringify(two.b)+')');
    await keyz('Escape',27);await sleep(300);ok(await js(`document.getElementById('cmpd').hidden&&!document.getElementById('ask').hidden`),'Escape goes back to the question, which stays');
    await press('See what');await until(`!document.getElementById('cmpd').hidden`);await press('Use theirs');await sleep(1500);
    ok(/THEIRS/.test(await now())&&!/MY EDIT/.test(await now())&&(await backups()).some(t=>/MY EDIT/.test(t))&&!/MY EDIT/.test(await ed()),'Use theirs loads it, and my unsaved words are in Backups');
    // fonts and colors set on another device, the text unchanged
    const body=(await now()).replace(/^[\s\S]*?(?=INT\. DINER)/,''),x=body.indexOf('truck'),sf='Clash/.binder/styles/'+await js(`navigator.storage.getDirectory().then(d=>d.getDirectoryHandle('Clash')).then(()=>'Clash.fountain.json')`);
    await put(sf,JSON.stringify({roles:{MAYA:'main'},fonts:[],sizes:[],colors:[{from:x,to:x+5,color:'blue',text:'truck'}]}));await js(`window.dispatchEvent(new Event('focus'))`);
    ok(await seen(`[...document.querySelectorAll('#ed .tc-blue')].some(e=>e.textContent==='truck')`,5000),'a text color set on another device appears by itself');
    // …and with my own styling and text unsaved at the same time
    const y=body.indexOf('Heavy');await put(sf,JSON.stringify({roles:{MAYA:'main'},fonts:[],sizes:[],colors:[{from:y,to:y+5,color:'red',text:'Heavy'},{from:x,to:x+5,color:'blue',text:'truck'}]}));
    await js(`document.querySelector('#ed .cm-content').focus()`);await keyz('Home',36,2);await keyz('End',35);await send('Input.insertText',{text:' AGAIN'});await sleep(1700);
    const sj=JSON.parse(await get(sf));ok(sj.colors.map(c=>c.text+c.color).sort().join()==='Heavyred,truckblue'&&sj.roles.MAYA==='main'&&await js(`!!document.querySelector('#ed .tc-red')`),'a save keeps the styling another device added ('+JSON.stringify(sj.colors)+')');
    // written offline: InText closed before it could save, and the file changed meanwhile
    f=await now();await js(`localStorage.setItem('fountain:unsaved:'+[...document.querySelectorAll('#x')].length+'','');(()=>{const k='fountain:unsaved:/web/Clash/Clash.fountain';localStorage.setItem(k,JSON.stringify({b:${JSON.stringify(f)},t:${JSON.stringify(f.replace('It leaves.','It leaves.').replace('A truck idles.','A truck idles. OFFLINE.'))},at:Date.now()}))})()`);
    await put('Clash/Clash.fountain',f.replace('Heavy rain','No rain'));await js(`window.intextTestPath=1`);await load();
    await js(`document.querySelector('#spRecent .rc[data-p$="/Clash"]').click()`);const offer=await seen(`!document.getElementById('ask').hidden&&/Unsaved changes found/.test(document.getElementById('askT').textContent)`,8000);
    if(offer)await press('Restore my');await sleep(2200);f=await now();
    ok(offer&&/OFFLINE/.test(f)&&/No rain/.test(f),'unsaved changes restored after the file changed elsewhere are merged with it');
    // changed elsewhere with nothing unsaved: loaded quietly, mine kept
    await js(`document.querySelector('#ed .cm-content').focus()`);await send('Input.insertText',{text:'JUST SAVED '});await sleep(1800);
    await put('Clash/Clash.fountain',(await now()).replace('A truck idles.','A bus idles.'));await js(`window.dispatchEvent(new Event('focus'))`);
    ok(await seen(`/A bus idles/.test(document.querySelector('#ed .cm-content').innerText)`,5000)&&(await sleep(500),(await backups()).some(t=>/JUST SAVED/.test(t))),'a change picked up by itself leaves the version you had in Backups');
    // a conflict copy merged with its original, from the backup they both grew from
    f=await now();const grew=f.replace('never, ever close','never close, slowly');
    const stampB=(d)=>{const z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+' '+z(d.getHours())+'-'+z(d.getMinutes())+'-'+z(d.getSeconds())};
    await js(`(async()=>{let d=await navigator.storage.getDirectory();for(const x of ['Clash','.binder'])d=await d.getDirectoryHandle(x);await d.removeEntry('backups',{recursive:true});await d.getDirectoryHandle('backups',{create:true})})()`);
    await put('Clash/.binder/backups/Clash '+stampB(new Date(Date.now()-9e6))+'.fountain',f.replace('A bus idles.','Nothing.'));await put('Clash/.binder/backups/Clash '+stampB(new Date(Date.now()-8e6))+'.fountain',f);
    const cp2='Clash/Clash.sync-conflict-20261231-013000-ABCDEFG.fountain';await put(cp2,f.replace('A bus idles.','A tram idles.'));await put('Clash/Clash.fountain',grew);
    await js(`window.dispatchEvent(new Event('focus'))`);await sleep(1200);await infobar('f');await js(`document.getElementById('bbRef').click()`);await sleep(900);
    {const c=await js(`(()=>{const g=e=>{const c=getComputedStyle(e);return c.backgroundColor+c.color},t=document.getElementById('toast'),was=t.className;t.className='bad';const r=[g(document.querySelector('#list .fr.conflict .cfl')),g(t),getComputedStyle(t,'::before').content];t.className=was;return r})()`);
     ok(c[0]==='rgb(255, 224, 138)rgb(58, 42, 0)'&&c[1]===c[0]&&/!/.test(c[2]),'a conflict copy\'s ! and a message that something failed are both the warning yellow '+JSON.stringify(c))}
    await js(`document.querySelector('#list .fr.conflict .cfl').click()`);await until(`!document.getElementById('cmpd').hidden`);await press('Merge');await sleep(700);
    const rv=await js(`({h:document.getElementById('cmpH').textContent,n:document.getElementById('cmpNote').textContent,o:document.getElementById('cmpOut').innerText})`);
    ok(rv.h==='Check the Merged Version'&&/^Going by the backup from/.test(rv.n)&&/A tram idles/.test(rv.o)&&!/−\s*[^\n]*slowly/.test(rv.o),'Merge… finds the backup the two grew from, and shows the result before saving ('+rv.n+')');
    ok(!/tram/.test(await now()),'nothing is saved yet');await press('Use the merged');await sleep(2000);f=await now();
    ok(/A tram idles/.test(f)&&/never close, slowly/.test(f)&&await get(cp2)===null,'the original has both, and the copy is in the Trash');
  }
  // Names on the Shelf's spines: horizontal text on its own layer, turned whole (Windows draws letters set sideways unevenly),
  // centered (beside the lines, on a Bible) and inside the spine
  {
    const r=await js(`(()=>{const h=document.createElement('div');h.className='shelf spines';h.style.cssText='position:fixed;left:0;top:0;z-index:9999';
      h.innerHTML='<div class="srow">'+['binder','bible','script loose','note loose'].map(k=>'<button class="rc '+k+'"><i class="spine"></i><b>夜の “仕事”</b><em>x</em></button>').join('')+'</div>';document.body.append(h);
      const o=[...h.querySelectorAll('.rc')].map(e=>{const b=e.querySelector('b'),x=b.getBoundingClientRect(),c=e.getBoundingClientRect(),s=getComputedStyle(b),l=e.classList.contains('bible')?8:0;
        return {side:s.writingMode==='horizontal-tb'&&s.willChange==='transform',up:/^matrix\\(0, -1, 1, 0, /.test(s.transform)&&Math.round(x.top-c.top)===11&&Math.round(c.bottom-x.bottom)===11,off:Math.abs((x.left-c.left-l)-(c.right-x.right)),whole:Number.isInteger(x.width)}});h.remove();return o})()`);
    ok(r.length===4&&r.every(x=>x.side&&x.up&&x.off<.01&&x.whole),'names on the Shelf’s spines run up the spine with no letter upside down, centered '+(r.every(x=>x.off<.01)?'':JSON.stringify(r)));
  }
  // Renaming what's open, from the Infodrawer: the Binder, a Binder in a Bible, and the Bible; the same file, spot and view after
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');const f=s.pop();for(const x of s)d=await d.getDirectoryHandle(x,{create:true});const h=await d.getFileHandle(f,{create:true}),w=await h.createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const has=p=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');const f=s.pop();try{for(const x of s)d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(f)).getFile()).text()}catch(e){return null}})()`);
    const rules='"backups":{"mode":"age","days":30}';
    await put('Rename Show/.bible/bible.json','{"app":"InText","version":1,"label":"series","numbering":"season"}');await put('Rename Show/Bible Notes/World.md','# World\n');
    for(const n of [1,2]){await put('Rename Show/S'+n+'/.binder/binder.json','{"app":"InText","version":1,"kind":"series","season":'+n+','+rules+'}');await put('Rename Show/S'+n+'/Pilot.fountain','Title: Pilot '+n+'\n\nINT. A - DAY\n\nRain falls.\n')}
    await put('Rename Me/.binder/binder.json','{"app":"InText","version":1,"kind":"feature",'+rules+'}');await put('Rename Me/A.fountain','Title: A\n\nINT. A - DAY\n\nFirst.\n');await put('Rename Me/B.fountain','Title: B\n\nINT. B - DAY\n\nSecond one.\n');
    await load();await sleep(1200);
    const open=async n=>{await js(`document.querySelector('#spRecent .rc[data-p$="/${n}"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1200);await js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);await sleep(200)};
    const menu=async q=>{await js(`document.querySelector(${JSON.stringify(q)}).click()`);await sleep(200);return js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)`)};
    const rename=async(q,name)=>{const m=await menu(q);await js(`[...document.querySelectorAll('#ctx button')].find(b=>b.textContent==='Rename…').click()`);await until(`!document.getElementById('ask').hidden`);await js(`(()=>{const i=document.getElementById('askI');i.value=${JSON.stringify(name)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await js(`document.querySelector('#ask .pri').click()`);await sleep(1800);return m};
    const state=()=>js(`({text:document.querySelector('.cm-content').innerText,open:document.body.classList.contains('open'),head:[...document.querySelectorAll('#list .hint b,#list .crumb button')].map(b=>b.textContent).join('|'),view:(document.querySelector('#list .tv .on')||{}).textContent,splash:!document.getElementById('splash').classList.contains('closed'),ask:[...document.querySelectorAll('.modal')].filter(m=>!m.hidden).map(m=>m.id).join()})`);
    await open('Rename Me');await infobar('f');await js(`[...document.querySelectorAll('#list .fr')].find(r=>/^B/.test(r.textContent)).click()`);await sleep(700);
    await js(`document.querySelector('.cm-content').focus()`);await send('Input.insertText',{text:'Typed just now. '});await infobar('f');
    let m=await rename('#list .hint[data-bin] .bmo','Renamed Here'),x=await state();
    ok(m.includes('Rename…')&&/Typed just now/.test(x.text)&&/Second one/.test(x.text)&&x.open&&!x.splash&&!x.ask&&/Renamed Here/.test(x.head),'Rename… in the Binder’s ⋯ renames the open Binder, and it stays open on the same screenplay');
    ok(/Typed just now/.test(await has('Renamed Here/B.fountain')||'')&&await has('Rename Me/B.fountain')===null,'what was just typed is saved, in the renamed folder, and nothing is left at the old name');
    await js(`document.querySelector('.cm-content').focus()`);await send('Input.insertText',{text:'And after. '});await sleep(2500);ok(/And after/.test(await has('Renamed Here/B.fountain')||'')&&await has('Rename Me/B.fountain')===null,'and the next save goes there too');
    await js(`document.getElementById('bHome').click()`);await sleep(900);await open('Rename Show');await infobar('f');await js(`document.querySelector('#list [data-tv="bible"]').click()`);await sleep(500);
    m=await rename('#list .bbh .bmo','Better Show');x=await state();
    ok(m.join()==='Open,Rename…,Bible Settings…'&&x.view==='This Bible'&&/Better Show/.test(x.head)&&/Rain falls/.test(x.text)&&!x.splash&&await has('Better Show/S2/Pilot.fountain')&&await has('Rename Show/S1/Pilot.fountain')===null,'a Bible is renamed from This Bible the same way, with its Binders, and stays open');
    m=await rename('#list .bbin.cur .bmo','First Season');x=await state();ok(m.includes('Take out of Bible')&&x.view==='This Bible'&&/Rain falls/.test(x.text)&&await has('Better Show/First Season/Pilot.fountain')&&await js(`/First Season/.test(document.querySelector('#list .bbin.cur').textContent)`),'so is the open Binder in it');
    await rename('#list .bbin:not(.cur) .bmo','Second Season');x=await state();ok(await has('Better Show/Second Season/Pilot.fountain')&&await js(`/Second Season/.test(document.querySelector('#list .bbin:not(.cur)').textContent)`)&&/Rain falls/.test(x.text),'and one that isn’t open');
    const before=await state();m=await rename('#list .bbin:not(.cur) .bmo','First Season');ok(await has('Better Show/Second Season/Pilot.fountain')&&/already/.test(await js(`document.getElementById('toast').textContent`))&&(await state()).text===before.text,'a name that’s taken is refused, and nothing moves');
    await rename('#list .bbin.cur .bmo','Second Season');x=await state();ok(await has('Better Show/First Season/Pilot.fountain')&&!x.splash&&/Rain falls/.test(x.text),'also for the open one, which stays open');
  }
  // On Your Shelf in the Infodrawer, with a Bible in it: one row each, and all of it by keyboard
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');const f=s.pop();for(const x of s)d=await d.getDirectoryHandle(x,{create:true});const h=await d.getFileHandle(f,{create:true}),w=await h.createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const has=p=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');const f=s.pop();try{for(const x of s)d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(f)).getFile()).text()}catch(e){return null}})()`);
    const key=async(k,shift)=>{const c={Enter:13,Tab:9,F10:121,ArrowDown:40}[k];for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:k,code:k,windowsVirtualKeyCode:c,modifiers:shift?8:0,...(type==='keyDown'&&k==='Enter'?{text:'\r'}:{})});await sleep(150)};
    const at=()=>js(`(()=>{const a=document.activeElement;return [a.tagName,a.className,a.getAttribute('aria-label')||a.textContent,a.getAttribute('aria-expanded'),a.getAttribute('aria-current')].join('|')})()`);
    const rows=()=>js(`[...document.querySelectorAll('#list .bh')].map(r=>(r.classList.contains('bib')?'BIBLE ':r.classList.contains('in')?'- ':'')+r.querySelector('.bhn').textContent+(r.classList.contains('open')?'*':''))`);
    const rules='"backups":{"mode":"age","days":30}';
    for(const sh of ['Shelf Show','Shelf Other']){await put(sh+'/.bible/bible.json','{"app":"InText","version":1,"label":"series","numbering":"season"}');
      for(const n of [1,2]){await put(sh+'/Season '+n+'/.binder/binder.json','{"app":"InText","version":1,"kind":"series","season":'+n+','+rules+'}');await put(sh+'/Season '+n+'/Pilot '+n+'.fountain','Title: Pilot '+n+'\n\nINT. A - DAY\n\nRain falls.\n')}}
    await put('Shelf Solo/.binder/binder.json','{"app":"InText","version":1,"kind":"feature",'+rules+'}');await put('Shelf Solo/Solo.fountain','Title: Solo\n\nINT. B - DAY\n\nSun.\n');await put('Shelf Solo/Act/Two.fountain','INT. C - DAY\n\nx\n');
    // (the second Bible itself on the list, as duplicating one puts it)
    await js(`localStorage.setItem('fountain:recent',JSON.stringify(['/web/Shelf Solo','/web/Shelf Other']));localStorage.setItem('fountain:bibles',JSON.stringify({...JSON.parse(localStorage['fountain:bibles']||'{}'),'/web/Shelf Other':'series'}))`);
    await load();await sleep(1200);await js(`document.querySelector('#spRecent .rc[data-p$="/Shelf Solo"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1500);
    await js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);await sleep(200);
    await infobar('f');await js(`document.querySelector('#list [data-tv="all"]').click()`);await sleep(600);
    let r=await rows();ok(r.includes('BIBLE Shelf Show')&&r.includes('BIBLE Shelf Other')&&r.includes('Shelf Solo')&&!r.some(x=>/^-? ?Season/.test(x)),'On Your Shelf shows a Bible as one row, closed, and its Binders aren’t loose in the list');
    ok(await js(`(()=>{const t=document.querySelector('#list .tv');return t.getAttribute('role')==='group'&&[...t.querySelectorAll('button')].map(b=>b.textContent+b.getAttribute('aria-pressed')).join()==='This Binderfalse,On Your Shelftrue'})()`),'the view buttons say which is chosen');
    // Tab from the view buttons: the name, its label, its ⋯, then the next name
    await js(`document.querySelector('#list [data-tv="all"]').focus()`);const walk=[];for(let i=0;i<40;i++){await key('Tab');const a=await at();walk.push(a);if(/newbinder/.test(a))break}
    const names=walk.filter(x=>/\|bhn\|/.test(x));
    ok(names.length===r.length&&names.some(x=>/Bible Shelf Show, Series\|false/.test(x))&&names.some(x=>/Binder Shelf Solo, the one you’re in\|false\|true/.test(x))&&walk.some(x=>/bkind\|What Shelf Solo is for: Feature/.test(x))&&walk.some(x=>/bmo\|Actions for the Bible Shelf Show/.test(x)),'Tab reaches every name, label and ⋯, and each says what it is and whether it’s open');
    // opened with Enter: its Binders, and the keyboard stays on its name
    await js(`document.querySelector('#list [data-bbn$="/Shelf Other"]').focus()`);await key('Enter');await sleep(700);r=await rows();let a=await at();
    ok(r.join().includes('BIBLE Shelf Other*,- Season 1,- Season 2')&&/Bible Shelf Other, Series\|true/.test(a),'Enter opens a Bible to its Binders, and the keyboard stays there');
    await js(`document.querySelector('#list [data-bhn$="/Shelf Other/Season 2"]').focus()`);await key('Enter');await sleep(700);a=await at();
    ok(/Binder Season 2, in Shelf Other\|true/.test(a)&&await js(`!!document.querySelector('#list .fr[data-ob$="/Shelf Other/Season 2"]')`),'and a Binder in it to its files');
    await key('ArrowDown');ok(/Pilot 2/.test(await at()),'the arrow keys go on to its files');
    await key('F10',true);ok(await js(`!document.getElementById('ctx').hidden&&[...document.querySelectorAll('#ctx button')].map(b=>b.textContent).join()==='Open'`),'a file in another Binder has a menu: Open');await js(`document.getElementById('ctx').hidden=true`);
    await js(`document.querySelector('#list [data-bhn$="/Shelf Solo"]').click()`);await sleep(500);
    ok(await js(`(()=>{const d=document.querySelector('#list .fr.ro.dir');return !!d&&!d.hasAttribute('role')&&d.tabIndex<0})()`),'a folder there, which only shows what’s in it, isn’t a button');
    await js(`document.querySelector('#list button[data-bkind$="/Shelf Solo"]').focus()`);await key('Enter');ok(await js(`/^What Shelf Solo is for/i.test(document.getElementById('ctx').innerText.trim())`),'a label opens its choices from the keyboard');await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Short/.test(b.textContent)).click()`);await sleep(600);
    ok(await js(`document.querySelector('#list button[data-bkind$="/Shelf Solo"]').textContent==='Short'`)&&/"kind":\s*"short"/.test(await has('Shelf Solo/.binder/binder.json')),'and changes');
    await js(`document.querySelector('#list [data-tv="this"]').click()`);await sleep(300);await js(`document.querySelector('#list [data-tv="all"]').click()`);await sleep(700);
    ok(await js(`!!document.querySelector('#list .fr[data-ob$="/Shelf Other/Season 2"]')`),'what was left open is still filled in when the list comes back');
    // the one that did harm: a screenplay in a Bible that's on the list itself
    await js(`document.querySelector('#list .fr[data-ob$="/Shelf Other/Season 2"]').click()`);await sleep(1800);
    ok(await has('Shelf Other/.binder/binder.json')===null&&await js(`/Rain falls/.test(document.querySelector('.cm-content').innerText)&&document.getElementById('bkd').hidden`),'a screenplay in it opens in its own Binder: the Bible is never set up as one');
    await js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);await infobar('f');await js(`document.querySelector('#list [data-tv="all"]').click()`);await sleep(600);/*shot*/
    await js(`document.querySelector('#list .bib.here .bmo').click()`);await sleep(200);ok(await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent).join()==='Open,Rename…,Bible Settings…'`),'a Bible’s ⋯: Open, Rename…, Bible Settings…');
    await js(`[...document.querySelectorAll('#ctx button')][0].click()`);await sleep(600);ok(await js(`document.querySelector('#list .tv .on').textContent==='This Bible'`),'and Open shows This Bible');
    // an episode whose file has an empty Subtitle: the title page panel doesn't show it; one with text in it, it does
    const labels=async sub=>{await put('Shelf Other/Season 1/Ep.fountain','Title: Show\nSubtitle:'+sub+'\nEpisode: 101\nEpisode Title: Pilot\n\nINT. A - DAY\n\nx\n');await js(`document.querySelector('#list .tv [data-tv="all"]').click()`);await sleep(600);
      await js(`[...document.querySelectorAll('#list .fr[data-ob$="/Shelf Other/Season 1"],#list .bh.in.here ~ .fr')].find(r=>/^Ep/.test(r.textContent)).click()`);await sleep(1500);await js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);await js(`document.getElementById('ttlBox').click()`);await sleep(200);
      const l=await js(`[...document.querySelectorAll('#tpF label>span')].map(x=>x.textContent).join()`);await js(`document.getElementById('ttlBox').click()`);await infobar('f');return l};
    await js(`document.querySelector('#list .tv [data-tv="all"]').click()`);await sleep(500);await js(`(()=>{const r=document.querySelector('#list [data-bhn$="/Shelf Other/Season 1"]');if(r&&r.getAttribute('aria-expanded')==='false')r.click()})()`);await sleep(500);
    const e1=await labels('');await js(`(()=>{const o=[...document.querySelectorAll('#list .fr')].find(r=>/^Pilot 1/.test(r.textContent));if(o)o.click()})()`);await sleep(1200);await infobar('f');const e2=await labels(' A Real One');
    ok(/Title,Episode,Episode Title,Credit/.test(e1)&&!/Subtitle/.test(e1)&&/Subtitle/.test(e2),'an episode’s title page panel leaves out an empty Subtitle, and shows one with text ('+e1+' / '+e2+')');
  }
  // Running out of storage (space.js), with the browser's own limit turned down around what's stored
  {
    const used=()=>js(`navigator.storage.estimate().then(e=>e.usage)`),limit=async room=>send('Storage.overrideQuotaForOrigin',room===null?{origin:site.slice(0,-1)}:{origin:site.slice(0,-1),quotaSize:Math.round(await used()+room)});
    const strip=()=>js(`(()=>{const e=document.getElementById('space'),b=e.getBoundingClientRect(),v=x=>!document.getElementById(x).hidden,c=getComputedStyle(e);return {on:!e.hidden,tone:e.className,text:document.getElementById('spT').textContent,mark:document.getElementById('spMark').textContent,copy:v('spCopy'),close:v('spX'),bottom:Math.round(innerHeight-b.bottom),h:b.height,role:e.getAttribute('role'),bg:c.backgroundColor,fg:c.color}})()`);
    const contrast=x=>{const l=c=>{const [r,g,b]=c.match(/[\d.]+/g).map(n=>(n=+n/255)<=.03928?n/12.92:((n+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},p=[l(x.bg),l(x.fg)].sort((a,b)=>b-a);return (p[0]+.05)/(p[1]+.05)};
    const type=async t=>{await js(`document.querySelector('.cm-content').focus()`);await send('Input.insertText',{text:t})};
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x,{create:true});const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const get=p=>js(`(async()=>{try{let d=await navigator.storage.getDirectory();const q=${JSON.stringify(p)}.split('/'),n=q.pop();for(const x of q)d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(n)).getFile()).text()}catch(e){return null}})()`);
    await put('Tight/.binder/binder.json','{"app":"InText","version":1,"kind":"feature","backups":{"mode":"age","days":30}}');await put('Tight/Tight.fountain','Title: Tight\n\nINT. CLOSET - DAY\n\nNo room.\n\nMAYA\nNone at all.\n');
    // (Chrome never gives the real figure, for privacy; a browser that does is played here. The full part below is real.)
    const est=await send('Page.addScriptToEvaluateOnNewDocument',{source:`navigator.storage.estimate=async()=>({usage:9e6,quota:9e6+120*1048576})`});
    await load();await js(`document.querySelector('#spRecent .rc[data-p$="/Tight"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1500);
    let x=await strip();
    ok(x.on&&/^yellow low$/.test(x.tone)&&/^Storage is running low: 120 MB left\.$/.test(x.text)&&x.mark==='!'&&x.close&&!x.copy&&x.role==='status'&&x.bottom===0,'little room left: a yellow strip along the bottom says how much, as a Binder opens ('+x.text+')');
    ok(contrast(x)>=7,'and it reads easily ('+contrast(x).toFixed(1)+':1)');
    // nothing pinned to the bottom of the window lies over it (the draft date once sat on its buttons)
    const over=()=>js(`(()=>{document.getElementById('draft').textContent='Draft · December 31, 2026';const s=document.getElementById('space').getBoundingClientRect(),hit=[];for(let x=s.left+4;x<s.right;x+=12)for(let y=s.top+2;y<s.bottom;y+=6){const e=document.elementFromPoint(x,y);if(e&&!e.closest('#space'))hit.push(e.id||e.className)}for(const id of ['draft','toast','panel']){const b=document.getElementById(id).getBoundingClientRect();if(b.width&&b.bottom>s.top+1&&getComputedStyle(document.getElementById(id)).display!=='none')hit.push(id)}return [...new Set(hit)].join()})()`);
    x=await over();ok(x==='','nothing lies over it'+(x?': '+x:''));
    await js(`document.getElementById('spX').click()`);await sleep(100);ok(!(await strip()).on&&await js(`getComputedStyle(document.documentElement).getPropertyValue('--strip')==='0px'`),'it can be put away, and its room is given back');
    // full: the save fails, says so and stays until one works
    await js(`delete navigator.storage.estimate`);await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:est.identifier||est.result.identifier});
    const before=await get('Tight/Tight.fountain');await limit(0);
    await type('Not a drawer, not a shelf. '.repeat(400));await until(`!document.getElementById('space').hidden&&document.getElementById('space').className==='red'`,15000);x=await strip();
    ok(x.on&&x.tone==='red'&&/^Storage is full, /.test(x.text)&&x.mark==='✕'&&x.copy&&!x.close&&x.role==='alert','storage full: the strip turns red, and stays ('+x.text+')');
    ok(contrast(x)>=7,'and reads easily too ('+contrast(x).toFixed(1)+':1)');
    // the open Infodrawer's shade once dimmed it, and took the clicks meant for its button
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:760,deviceScaleFactor:1,mobile:false});await infobar('s');
    ok(await js(`document.body.classList.contains('open')`)&&(x=await over())==='','with the Infodrawer open nothing dims it, and its button still answers'+(x?': '+x:''));
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:800,y:300,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:800,y:300,button:'left',clickCount:1});await sleep(500);
    ok(!(await js(`document.body.classList.contains('open')`)),'and a click on the shade still closes the Infodrawer');
    await send('Emulation.clearDeviceMetricsOverride');await sleep(300);
    ok(await get('Tight/Tight.fountain')===before,'the file on disk is the last good save, whole');
    ok(!/^Saved/.test(await js(`document.getElementById('stSaved')?document.getElementById('stSaved').textContent:''`)),'and nothing claims it was saved');
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:780,deviceScaleFactor:1,mobile:true});await sleep(500);
    x=await over();ok(x===''&&await js(`document.documentElement.scrollWidth<=390&&document.getElementById('space').offsetHeight<140`),'on a phone it fits, with nothing over it'+(x?': '+x:''));
    await send('Emulation.clearDeviceMetricsOverride');await sleep(300);
    await limit(null);await type('Room again. ');await until(`document.getElementById('space').hidden`,15000);await sleep(500);
    ok(!(await strip()).on&&/Room again/.test(await get('Tight/Tight.fountain')||''),'once there’s room the next save goes through, with everything written meanwhile, and the strip goes');
    // a card beside the screenplay is looked after the same way: it once got a passing message, and closing it lost the changes
    const shownAsk=()=>js(`document.getElementById('ask').hidden?'':document.getElementById('askT').textContent`),pick=t=>js(`(()=>{const b=[...document.querySelectorAll('#ask button')].find(b=>b.offsetParent&&b.textContent.startsWith(${JSON.stringify(t)}));if(b)b.click();return !!b})()`);
    const openMaya=async()=>{await infobar('c');await js(`document.querySelector('#list .rn[data-rn="MAYA"]').click()`);await until(`!document.getElementById('cardp').hidden`);await sleep(500)};
    const inCard=async t=>{await js(`document.querySelector('#cardpEd .cm-content').focus()`);await send('Input.insertText',{text:t})};
    await put('Tight/Characters/Maya.md','# Maya\n\nClaustrophobic.\n');
    await openMaya();await limit(0);await inCard('Afraid of lifts. '.repeat(400));await until(`document.getElementById('space').className==='red'&&!document.getElementById('space').hidden`,15000);x=await strip();
    ok(/your latest changes to “Maya” aren’t safely kept/.test(x.text)&&x.copy&&!x.close,'a card that can’t be saved gets the strip too, by name ('+x.text+')');
    await js(`document.getElementById('cardpX').click()`);await until(`!document.getElementById('ask').hidden`);
    ok(/“Maya” couldn’t be saved/.test(await shownAsk())&&await js(`[...document.querySelectorAll('#ask button')].some(b=>/Save a copy elsewhere/.test(b.textContent))`),'closing it asks first, and offers a copy elsewhere');
    await js(`document.getElementById('askX').click()`);await sleep(300);
    ok(await js(`!document.getElementById('cardp').hidden&&/Afraid of lifts/.test(document.querySelector('#cardpEd .cm-content').innerText)`),'canceling keeps it open, with everything in it');
    // InText gone at that moment: the next time the card opens, its changes are offered back
    await limit(null);await load();await js(`document.querySelector('#spRecent .rc[data-p$="/Tight"]').click()`);await until(`document.getElementById('splash').classList.contains('closed')`);await sleep(1500);
    await js(`document.getElementById('auditd').hidden||document.getElementById('auditX').click()`);await sleep(400);
    await openMaya();await until(`!document.getElementById('ask').hidden`);ok(/Unsaved changes found/.test(await shownAsk()),'after a crash, opening the card offers what wasn’t saved');
    await pick('Restore');await sleep(1500);ok(/Afraid of lifts/.test(await get('Tight/Characters/Maya.md')||'')&&/Claustrophobic/.test(await get('Tight/Characters/Maya.md')||''),'and Restore puts it in the card, and in its file');
    await inCard('Fine now. ');await js(`document.getElementById('cardpX').click()`);await sleep(700);
    ok(await js(`document.getElementById('cardp').hidden&&document.getElementById('ask').hidden`)&&/Fine now/.test(await get('Tight/Characters/Maya.md')||'')&&await js(`!Object.keys(localStorage).some(k=>/^fountain:unsaved:.*Maya/.test(k)&&localStorage[k])`),'a card that saves closes without a question, and no old copy is left behind');
  }
  // -- Scene Cards named after the screenplay and the scene; and whole names in the Binder tab
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');for(const x of s.slice(0,-1))d=await d.getDirectoryHandle(x,{create:true});const f=await d.getFileHandle(s[s.length-1],{create:true}),w=await f.createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const ls=p=>js(`(async()=>{let d=await navigator.storage.getDirectory();for(const x of ${JSON.stringify(p)}.split('/'))d=await d.getDirectoryHandle(x);const o=[];for await(const k of d.keys())o.push(k);return o.sort().join()})()`);
    const c=(n,t)=>`# Owl Scene ${n}: INT. BARN - DAY\n\n- **Screenplay:** Owl\n- **Scene:** ${n}\n\n## Synopsis\n\n${t}\n\n#scene\n`;
    await put('Named/.binder/binder.json','{"app":"InText","version":1,"kind":"feature","backups":{"mode":"age","days":30}}');
    await put('Named/Owl.fountain','Title: Owl\n\nINT. BARN - DAY\n\nHay.\n');await put('Named/A screenplay whose name is much too long to fit across the Infodrawer.fountain','INT. A - DAY\n');
    await put('Named/Scenes/Owl Scene 1.md',c(1,'one'));await put('Named/Scenes/the barn.md',c(2,'two'));await put('Named/Scenes/Owl Scene 3.md',c(3,'mine'));await put('Named/Scenes/Owl Scn 3.md',c(3,'there first'));await put('Named/Scenes/thoughts.md','Just a note.\n');
    await put('Named/.binder/cards/Owl-scncards.md','# Owl: Scene Cards\n\n- [Scene 1](<../../Scenes/Owl Scene 1.md>) <!-- color: red -->\n- [Scene 2](<../../Scenes/the barn.md>)\n\n#cards\n');
    await put('Named/.binder/backups/Scenes - Owl Scene 1 2026-12-30 10-00-00.md',c(1,'older'));
    await load();await sleep(1500);await js(`document.querySelector('#spRecent .rc[data-p$="/Named"]').click()`);await sleep(2500);await js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);
    const sc=await ls('Named/Scenes'),bk=await ls('Named/.binder/backups'),li=await js(`(async()=>{let d=await navigator.storage.getDirectory();for(const x of ['Named','.binder','cards'])d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle('Owl-scncards.md')).getFile()).text()})()`);
    ok(sc==='Owl Scene 3.md,Owl Scn 1.md,Owl Scn 2.md,Owl Scn 3.md,thoughts.md','opening a Binder names its Scene Cards after the screenplay and scene, never over one that’s there, and leaves notes alone ('+sc+')');
    ok(/Owl Scn 1\.md>\) <!-- color: red -->/.test(li)&&/Owl Scn 2\.md/.test(li)&&/Scenes - Owl Scn 1 2026-12-30/.test(bk),'their list, colors and backups follow');
    await js(`document.getElementById('bScenes').click();document.querySelector('.tabs [data-t="f"]').click()`);await sleep(500);
    const over=q=>js(`(()=>{const r=[...document.querySelectorAll('#list .fr')].find(x=>x.textContent.startsWith(${JSON.stringify(q)}));r.querySelector('.fn').dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))})()`);
    await over('A screenplay');await sleep(3500);const early=await js(`document.getElementById('tip').hidden`);await sleep(2000);
    const tip=await js(`(()=>{const t=document.getElementById('tip'),b=t.getBoundingClientRect();return {on:!t.hidden,text:t.textContent,in:b.left>=0&&b.right<=innerWidth}})()`);
    ok(early&&tip.on&&tip.in&&tip.text==='A screenplay whose name is much too long to fit across the Infodrawer','resting five seconds on a name that’s cut short shows all of it ('+JSON.stringify(tip)+')');
    await over('Owl');await sleep(200);const gone=await js(`document.getElementById('tip').hidden`);await sleep(5200);ok(gone&&await js(`document.getElementById('tip').hidden`),'moving on puts it away, and a name that fits shows nothing');
    await js(`document.getElementById('bHome').click()`);await sleep(600);
  }
  // -- the card grids in a Bible: a Binder whose card list went missing, the whole Bible's Characters, every Binder's Scenes
  {
    const put=(p,text)=>js(`(async()=>{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');for(const x of s.slice(0,-1))d=await d.getDirectoryHandle(x,{create:true});const f=await d.getFileHandle(s[s.length-1],{create:true}),w=await f.createWritable();await w.write(${JSON.stringify(text)});await w.close()})()`);
    const read=p=>js(`(async()=>{try{let d=await navigator.storage.getDirectory();const s=${JSON.stringify(p)}.split('/');for(const x of s.slice(0,-1))d=await d.getDirectoryHandle(x);return await (await (await d.getFileHandle(s[s.length-1])).getFile()).text()}catch(e){return null}})()`);
    const dis=()=>js(`['auditX','bkX','askX'].forEach(i=>{const e=document.getElementById(i);if(e&&e.getClientRects().length)e.click()})`);
    const view=async v=>{await js(`document.getElementById('bScenes').click();document.querySelector('.tabs [data-t="f"]').click()`);await sleep(250);await js(`document.querySelector('#list .tv [data-tv="${v}"]').click()`);await sleep(900)};
    const grid=()=>js(`({on:!document.getElementById('board').hidden,h:document.getElementById('boardH').textContent,cards:[...document.querySelectorAll('#boardGrid .fc')].map(c=>c.querySelector('h3').textContent+(c.classList.contains('gone')?' GONE':''))})`);
    const click=async(sel,ms=1500)=>{await js(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('click',{bubbles:true,detail:0}))`);await sleep(ms);await dis();await sleep(200)};
    const card=(n,t)=>`# ${n}\n\n- **Screenplay:** ${t}\n\n## Who are they?\n\n\n#character\n`,scn=(t,n,h)=>`# ${t} Scene ${n}: ${h}\n\n- **Screenplay:** ${t}\n- **Scene:** ${n}\n\n## Synopsis\n\n#scene\n`;
    await put('Grids/.bible/bible.json','{"app":"InText","version":1,"label":"series","numbering":"season"}');
    for(const n of [1,2]){
      await put(`Grids/Year ${n}/.binder/binder.json`,`{"app":"InText","version":1,"kind":"series","season":${n},"backups":{"mode":"age","days":30}}`);
      await put(`Grids/Year ${n}/Ep.fountain`,`Title: Ep${n}\n\nINT. BARN - DAY\n\nHay.\n\nIDA\nHello.\n`);
      await put(`Grids/Year ${n}/Characters/Ida.md`,card('Ida','Ep'+n));
    }
    await put('Grids/Year 1/Characters/Bo.md',card('Bo','Ep1'));
    for(const n of [10,2,1])await put(`Grids/Year 1/Scenes/Ep1 Scene ${n}.md`,scn('Ep1',n,'INT. BARN - DAY'));
    await load();await sleep(1500);
    await js(`document.querySelector('#spRecent .rc[data-p$="/Grids"]').click()`);await sleep(2200);await dis();await sleep(300);
    await view('bible');await click('#list .bbin');await view('this');
    ok(await js(`[...document.querySelectorAll('#list .fr[data-cards]')].map(r=>r.dataset.cards).join()==='characters,scenes'`),'Characters and Scenes are card folders in a Binder that has cards and no list of them');
    await click('#list .fr[data-cards="characters"]');let g=await grid();
    ok(g.on&&g.h==='Character Cards'&&g.cards.join()==='Bo,Ida'&&/Characters\/Bo\.md/.test(await read('Grids/Year 1/.binder/cards/Year 1-charcards.md')||''),'a click makes the list from the cards that are there, and opens the grid ('+JSON.stringify(g)+')');
    await view('this');await click('#list .fr[data-cards="scenes"]');g=await grid();
    const sl=await read('Grids/Year 1/.binder/cards/Ep1-scncards.md')||'';
    ok(g.on&&g.h==='Ep1: Scene Cards'&&g.cards.length===3&&sl.indexOf('Scene 1:')<sl.indexOf('Scene 2:')&&sl.indexOf('Scene 2:')<sl.indexOf('Scene 10:'),'and Scenes too, in scene order ('+g.h+')');
    await view('bible');
    ok(await js(`[...document.querySelectorAll('#list .bsec')].map(x=>x.textContent).join()==='Binders,Cards,Bible Notes'&&[...document.querySelectorAll('#list [data-bcards]')].map(x=>x.textContent).join()==='Characters,Scenes'`),'This Bible has its Cards: Characters and Scenes');
    await click('#list [data-bcards="scenes"]');g=await grid();
    ok(g.on&&g.h==='Ep1: Scene Cards','Scenes opens the only Scene Cards there are');
    await view('bible');await click('#list [data-bcards="characters"]',2000);g=await grid();
    const lf='Grids/.bible/cards/Grids-charcards.md';
    ok(g.on&&g.h==='Grids: Character Cards'&&g.cards.length===3&&g.cards.filter(c=>/Season 1/.test(c)).length===2&&g.cards.filter(c=>/Season 2/.test(c)).length===1,'Characters is one grid of every Binder’s cards, each saying whose it is ('+g.cards.join(' | ')+')');
    await view('bible');ok(await js(`document.querySelector('#list [data-bcards="characters"]').classList.contains('cur')&&/Grids/.test(document.querySelector('.crumb').textContent)&&/Characters/.test(document.querySelector('.crumb').textContent)`),'its row is marked, and the Infodrawer still says where you are');
    await js(`document.querySelector('#list [data-bcards="characters"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:50,clientY:200}))`);ok(await js(`document.getElementById('ctx').hidden`),'(and has no file menu that would do nothing)');
    // a color on Ida, Bo taken off the list; then Ida gets a Bible card
    await js(`[...document.querySelectorAll('#boardGrid .fc')].find(c=>/^Ida/.test(c.textContent)).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}))`);await sleep(200);
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Blue/.test(b.textContent)).click()`);await sleep(1800);
    const colored=await read(lf);ok(/Year \d\/Characters\/Ida\.md>\) <!-- color: blue -->/.test(colored||''),'a card’s color in it is saved');
    await js(`document.getElementById('bHome').click()`);await sleep(900);
    await put(lf,colored.split('\n').filter(l=>!/Bo\.md/.test(l)).join('\n'));await put('Grids/Characters/Ida.md',card('Ida','Ep1'));
    await js(`document.querySelector('#spRecent .rc[data-p$="/Grids"]').click()`);await sleep(2200);await dis();await view('bible');await click('#list [data-bcards="characters"]',2000);g=await grid();
    ok(g.cards.join()==='Ida'&&/\.\.\/\.\.\/Characters\/Ida\.md>\) <!-- color: blue -->/.test(await read(lf)),'a Bible card takes the Binders’ place on the grid and keeps its color; a card taken off stays off ('+g.cards.join(' | ')+')');
    await click('#boardGrid .fc',1500);
    ok(await js(`/Ida/.test(document.querySelector('.cm-content').textContent)&&document.getElementById('board').hidden&&/Grids/.test((document.querySelector('.crumb')||{}).textContent||'')`),'a click on it opens the Bible card, still in the Bible');
    // Scenes in two Binders: a menu asks which; and after the Bible is renamed its grid goes along
    await put('Grids/Year 2/Scenes/Ep2 Scene 1.md',scn('Ep2',1,'INT. BARN - DAY'));await view('bible');await click('#list [data-bcards="scenes"]');
    ok(await js(`[...document.querySelectorAll('#ctx button')].map(b=>b.textContent.replace('✓','')).join()==='Ep1,Ep2'`),'Scenes in several Binders: a menu of them, by Binder');
    await js(`[...document.querySelectorAll('#ctx button')].find(b=>/Ep2/.test(b.textContent)).click()`);await sleep(2200);await dis();g=await grid();
    ok(g.on&&g.h==='Ep2: Scene Cards','choosing one opens it, in its own Binder');
    await view('bible');await js(`document.querySelector('#list .hint[data-bib] [data-bm]').click()`);await sleep(1200);await js(`[...document.querySelectorAll('#ctx button')].find(b=>/^Rename/.test(b.textContent)).click()`);await sleep(300);
    await js(`document.getElementById('askI').value='Lattices';document.getElementById('askOk').click()`);await sleep(2200);await view('bible');await click('#list [data-bcards="characters"]',2000);g=await grid();
    ok(g.h==='Lattices: Character Cards'&&g.cards.join()==='Ida'&&/color: blue/.test(await read('Lattices/.bible/cards/Lattices-charcards.md')||''),'a renamed Bible keeps its grid, under the new name ('+JSON.stringify(g)+')');
    // a Bible with no cards at all: making them from there, straight to the grid
    await put('Bare/.bible/bible.json','{"app":"InText","version":1,"label":"series","numbering":"season"}');
    await put('Bare/One/.binder/binder.json','{"app":"InText","version":1,"kind":"series","season":1,"backups":{"mode":"age","days":30}}');await put('Bare/One/Ep.fountain','Title: Ep\n\nINT. BARN - DAY\n\nHay.\n\nIDA\nHello.\n');await put('Bare/One/Scenes/.keep','');
    await load();await sleep(1500);await js(`document.querySelector('#spRecent .rc[data-p$="/Bare"]').click()`);await sleep(2200);await dis();await view('bible');await click('#list [data-bcards="characters"]');
    ok(await js(`!document.getElementById('cardd').hidden&&/Character/.test(document.getElementById('cardH').textContent)`),'with no cards yet, it offers to make them');
    await js(`if(!document.getElementById('cardGo').disabled)0;else document.getElementById('cardAll').click()`);await sleep(200);await js(`document.getElementById('cardGo').click()`);await sleep(2500);g=await grid();
    ok(g.on&&g.h==='Bare: Character Cards'&&g.cards.length===1,'and opens the Bible’s grid with them ('+JSON.stringify(g)+')');
    await dis();await js(`document.getElementById('bHome').click()`);await sleep(600);
  }
  ok(await js(`window.__csp.length===0`),'still nothing blocked after using it (Binders, the Trash, the service worker)'+(await js(`window.__csp.join(', ')`).then(x=>x?': '+x:'')));
  // anything marked hidden really is hidden (a display rule in the stylesheet can override the hidden attribute; modals fade out instead)
  const shown=await js(`[...document.querySelectorAll('[hidden]')].filter(e=>!e.classList.contains('modal')&&!e.closest('.modal[hidden]')&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden').map(e=>e.id||e.className)`);
  ok(shown.length===0,'nothing marked hidden is still showing'+(shown.length?': '+shown.join(', '):''));
  ok(problems.length===0,'no errors in the page'+(problems.length?': '+problems.slice(0,3).join(' | '):''));
}catch(e){fails++;console.log('  FAIL (stopped) '+(e&&e.stack||e))}
finally{
  ws.close();proc.kill();server.close();
  try{fs.rmSync(profile,{recursive:true,force:true})}catch(e){}
  console.log('\n'+passes+' passed, '+fails+' failed');
  process.exit(fails?1:0);
}
