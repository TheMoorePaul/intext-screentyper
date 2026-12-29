// Has Google Play Protect scan a release's APK before the release is published (.github/workflows/android-scan.yml says why).
//
//   node scripts/android-scan.mjs fetch <folder> [version]   gets the APK from the draft (GITHUB_TOKEN, GITHUB_REPOSITORY)
//   node scripts/android-scan.mjs scan <folder> <pictures>   installs it on new emulated phones, tapping "Scan app" when asked
//
// It goes on, a new phone each time, until a phone gets the file without being asked (or Google blocks it, or four phones have tried).
// It only taps the buttons listed in nextTap. It never taps "Install anyway", and never turns Play Protect off.
//
// The idea, and what's known about Play Protect's log and the Play Store's slow start, come from OpenAutark's first-scan tool
// (https://github.com/teydra/OpenAutark, pull request 1097). None of that is documented by Google, so it can change.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {spawn,execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const APP='app.intext.writer',PORT=8765,PHONES=4;
const here=path.dirname(fileURLToPath(import.meta.url));

/* ---------- what's on the screen, and what to tap (no phone needed: tests/android-scan.mjs) ---------- */

const ENT={quot:'"',apos:"'",lt:'<',gt:'>',amp:'&'};
const decode=s=>s.replace(/&(?:#(\d+)|(\w+));/g,(m,n,name)=>n?String.fromCodePoint(+n):ENT[name]??m);

// The parts of a screen, from Android's uiautomator dump: {text, app, id, checkable, x, y}, x and y being the middle of the part
export function readScreen(xml){
  return [...xml.matchAll(/<node\s([^>]*)>/g)].map(m=>{
    const a=Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(x=>[x[1],decode(x[2]).trim()]));
    const [l,t,r,b]=(a.bounds?.match(/-?\d+/g)||[0,0,0,0]).map(Number);
    return {text:(a.text||a['content-desc']||'').replace(/’/g,"'"),app:a.package||'',id:a['resource-id']||'',
      checkable:a.checkable==='true',usable:a.enabled!=='false'&&r>l&&b>t,x:(l+r)>>1,y:(t+b)>>1};
  });
}

const CHROME=/^com\.android\.chrome$/,INSTALLER=/packageinstaller$/,STORE=/^com\.android\.vending$/;

// What to do next: {tap: part}, {back: true} or null (wait). `seen` collects what Google said during one install.
export function nextTap(parts,file,seen){
  const all=parts.map(p=>p.text).join('\n');
  const find=(re,app)=>{const p=parts.find(p=>p.usable&&re.test(p.text)&&(!app||app.test(p.app)));return p?{tap:p}:null};
  // "Chrome isn't responding" on a slow runner: wait for it
  if(parts.some(p=>p.id==='android:id/aerr_wait'))return find(/^Wait$/i);
  // Google's questions. Sending the app is what this is all for.
  const scan=find(/^Scan app$/i);if(scan){seen.asked=true;return scan}
  const send=find(/^Send this time$/i);if(send){seen.sent=true;return send}
  // Google's refusals: stop here, whatever other buttons it offers
  if(parts.some(p=>!CHROME.test(p.app)&&/app blocked|blocked to protect|blocked by play protect|unsafe app|app (may|might|could) be harmful|harmful app (found|blocked)/i.test(p.text))){seen.blocked=true;return null}
  if(/this app looks safe/i.test(all))seen.safe=true;
  // A sign-in page Google may lay over Chrome on a new phone: back to the download, no account
  if(parts.some(p=>p.app==='com.google.android.gms'&&/sign in|google accounts|checking info/i.test(p.text)))return {back:true};
  // Settings › Install unknown apps, for Chrome only on this throwaway phone. Once it's on, back to the installer.
  if(/allow from this source/i.test(all)){
    if(seen.allowing){seen.allowing=false;return {back:true}}
    const sw=parts.find(p=>p.usable&&p.checkable)||find(/^allow from this source$/i)?.tap;
    if(!sw)return null;
    seen.allowing=true;return {tap:sw};
  }
  if(/install unknown apps/i.test(all)){const s=find(/^Settings$/i,INSTALLER);if(s)return s}
  return find(/^(Install|Update)$/i,INSTALLER)||find(/^Install$/i,STORE)
    ||find(/^(Use without an account|Stay signed out|No,? thanks|Not now|Got it|Download anyway|Keep)$/i,CHROME)
    ||find(/^Open$/i,CHROME)
    ||(()=>{const row=parts.find(p=>p.usable&&/chrome|documentsui/.test(p.app)&&p.text.replace(/ \(\d+\)(?=\.apk$)/,'')===file);return row?{tap:row}:null})();
}

// Play Protect's last answer about InText in the phone's log: 9 = scan it first, 0 and 15 = let through, null = none written
export function lastAnswer(log){
  const all=[...log.matchAll(/Verification package=([\w.]+), id=\d+, response=(\d+)/g)].filter(m=>m[1]===APP);
  return all.length?+all.at(-1)[2]:null;
}

// What one phone showed: 'blocked', 'asked' (Google wanted a scan), 'clean' (it knows the file) or 'unclear'
export function verdict(r){
  if(r.nophone)return ['unclear','The emulated phone didn\'t start.'];
  if(r.blocked)return ['blocked','Google Play Protect BLOCKED the app. Don\'t publish before finding out why.'];
  if(!r.installed)return ['unclear','InText didn\'t get installed.'];
  if(!r.same)return ['unclear','The installed file isn\'t the one from the release.'];
  if(r.asked)return ['asked',r.safe?'Google asked for a scan, and found the app safe.':'Google asked for a scan. Its result never showed.'];
  if(r.sent)return ['asked','Google asked for a copy of the app, and got it.'];
  if(r.answer===0||r.answer===15)return ['clean','Installed without a question.'];
  return ['unclear','Installed without a question, but the phone\'s log doesn\'t show that Google let it through'+(r.answer==null?'':' (answer '+r.answer+')')+'.'];
}

/* ---------- fetch ---------- */

async function fetchApk(dir,version){
  version=version||JSON.parse(fs.readFileSync(path.join(here,'../package.json'),'utf8')).version;
  if(!/^\d+\.\d+\.\d+$/.test(version))throw new Error('Not a version number: '+version);
  const repo=process.env.GITHUB_REPOSITORY,token=process.env.GITHUB_TOKEN;
  if(!repo||!token)throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are needed');
  const get=async(url,accept)=>{
    const r=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:accept,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'intext-release'}});
    if(!r.ok)throw new Error(r.status+' '+url);
    return r;
  };
  // Drafts can't be looked up by tag, so list them. Two drafts of one version: the newest that has the APK.
  const name='InText_'+version+'_droid_aarch64.apk';let found=null;
  for(let page=1;!found&&page<=5;page++){
    const list=await (await get('https://api.github.com/repos/'+repo+'/releases?per_page=50&page='+page,'application/vnd.github+json')).json();
    if(!list.length)break;
    const rels=list.filter(x=>x.tag_name==='v'+version&&x.assets.some(a=>a.name===name)).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id-a.id);
    if(rels.length)found={rel:rels[0],asset:rels[0].assets.find(a=>a.name===name)};
  }
  if(!found)throw new Error('No release or draft of v'+version+' has '+name);
  const data=Buffer.from(await (await get(found.asset.url,'application/octet-stream')).arrayBuffer());
  const sum=createHash('sha256').update(data).digest('hex');
  if(found.asset.digest&&found.asset.digest!=='sha256:'+sum)throw new Error('The download is damaged: its checksum isn\'t the one GitHub has');
  fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,name),data);
  console.log(name+' from the '+(found.rel.draft?'draft':'published release')+' v'+version+'\nsha256 '+sum);
}

/* ---------- scan ---------- */

const pace=Number(process.env.SCAN_PACE||1);                      // the tests' pretend phone needs no real waiting
const sleep=s=>new Promise(r=>setTimeout(r,s*1000*pace));
const adbPath=path.join(process.env.ANDROID_HOME||'','platform-tools/adb');
// Never the blocking kind of call: the phone downloads the APK from this same process meanwhile
const adb=(...args)=>new Promise(ok=>execFile(adbPath,args,{timeout:90000,maxBuffer:64e6,encoding:'buffer'},(e,out)=>ok(out||Buffer.alloc(0))));
const sh=async cmd=>(await adb('shell',cmd)).toString().trim();

async function look(){
  for(let i=0;i<5;i++){                                          // it fails while something on the screen moves
    const xml=(await adb('exec-out','uiautomator','dump','/dev/tty')).toString();
    if(xml.includes('<hierarchy'))return readScreen(xml);
    await sleep(1.5);
  }
  return [];
}

async function tryPhone(n,file,sum,out,say){
  const env={...process.env};delete env.GITHUB_TOKEN;
  const code=await new Promise(ok=>spawn('bash',[process.env.SCAN_PHONE||path.join(here,'android-phone.sh')],{stdio:'inherit',env}).on('close',ok).on('error',()=>ok(1)));
  const abis=code===0?await sh('getprop ro.product.cpu.abilist'):'';
  if(!abis)return {nophone:true};
  if(!abis.includes('arm64-v8a'))throw new Error('This emulator can\'t install 64-bit ARM apps ('+abis+'), and that\'s the only kind InText builds');
  await sh('settings put system screen_off_timeout 1800000; svc power stayon true; wm dismiss-keyguard; wm size 720x1600; wm density 280');   // small print, so a whole dialog fits
  await adb('reverse','tcp:'+PORT,'tcp:'+PORT);                         // the phone's localhost is this computer
  await sleep(120);                                               // the Play Store updates itself first; until then its answers can't be relied on
  await adb('logcat','-G','16M');await adb('logcat','-c');

  const url='http://localhost:'+PORT+'/'+file,seen={asked:false,safe:false,sent:false,blocked:false,allowing:false},shots=new Set();
  const open=()=>sh("am start -a android.intent.action.VIEW -d '"+url+"' -p com.android.chrome");
  const isIn=async()=>(await sh('pm path '+APP)).startsWith('package:');
  const step=async()=>{
    const parts=await look(),words=parts.map(p=>p.text).filter(Boolean).join(' | '),key=words.replace(/\d+/g,'#');
    if(key&&!shots.has(key)){
      shots.add(key);say('  '+words.slice(0,400));
      fs.writeFileSync(path.join(out,'phone'+n+'-'+String(shots.size).padStart(2,'0')+'.png'),await adb('exec-out','screencap','-p'));
    }
    return {parts,key};
  };
  await open();
  let installed=false,last='',same=0;
  for(let i=0;i<200&&!seen.blocked;i++){                         // about 9 minutes
    installed=await isIn();if(installed)break;
    const {parts,key}=await step();
    same=key===last?same+1:0;last=key;
    const t=nextTap(parts,file,seen);
    if(t&&same<8)await sh(t.back?'input keyevent BACK':'input tap '+t.tap.x+' '+t.tap.y);
    else if(same>=8&&!parts.some(p=>INSTALLER.test(p.app)||STORE.test(p.app))){   // stuck, and not because Google is busy
      if(parts.some(p=>/documentsui/.test(p.app)))await open();else await sh('am start -a android.intent.action.VIEW_DOWNLOADS');
      same=0;
    }
    await sleep(2.5);
  }
  // Google can still ask for a copy of the app over the finished install. Then give it time to leave the phone.
  for(let i=0;installed&&i<(seen.sent?45:12);i++){
    const t=nextTap((await step()).parts,file,seen);
    if(seen.blocked)break;
    if(t?.tap&&/^(Send this time|Scan app)$/i.test(t.tap.text))await sh('input tap '+t.tap.x+' '+t.tap.y);
    await sleep(2.5);
  }
  const log=(await adb('logcat','-d')).toString();
  fs.writeFileSync(path.join(out,'phone'+n+'-google.txt'),log.split('\n').filter(l=>/Finsky|VerifyApps/.test(l)).join('\n'));
  const ok=installed&&(await sh('sha256sum $(pm path '+APP+' | head -n 1 | cut -d: -f2)')).startsWith(sum);
  return {...seen,installed,same:ok,answer:lastAnswer(log)};
}

async function scan(dir,out){
  const file=fs.readdirSync(dir).find(f=>/^InText_[\d.]+_droid_aarch64\.apk$/.test(f));
  if(!file)throw new Error('No APK in '+dir);
  fs.mkdirSync(out,{recursive:true});
  const data=fs.readFileSync(path.join(dir,file)),sum=createHash('sha256').update(data).digest('hex'),lines=[];
  const say=s=>{console.log(s);fs.appendFileSync(path.join(out,'log.txt'),s+'\n')};
  const server=http.createServer((q,r)=>{
    if(q.url!=='/'+file){r.writeHead(404).end();return}
    r.writeHead(200,{'Content-Type':'application/vnd.android.package-archive','Content-Length':data.length,'Content-Disposition':'attachment; filename="'+file+'"'});
    r.end(q.method==='HEAD'?undefined:data);
  });
  await new Promise((ok,no)=>server.once('error',no).listen(PORT,'127.0.0.1',ok));
  say(file+'\nsha256 '+sum);
  let what='unclear',asked=false;
  try{
    for(let n=1;n<=PHONES&&what!=='clean'&&what!=='blocked';n++){
      say('Phone '+n);
      const r=await tryPhone(n,file,sum,out,say);
      const [v,text]=verdict(r);what=v;if(v==='asked')asked=true;
      say('  '+JSON.stringify(r)+'\n  '+text);lines.push('- Phone '+n+': '+text);
    }
  }finally{server.closeAllConnections();server.close()}
  const end=what==='clean'?(asked?'Google has scanned this file, and a new phone got it without the question. Ready to publish.':'Google already knew this file: a new phone got it without the question. Ready to publish.')
    :what==='blocked'?'BLOCKED: Google Play Protect refuses this app. Look at the pictures (android-scan-screens) before you publish.'
    :asked?'Google was given the file, but no new phone got it without the question yet. You can publish; people may still be asked to scan it. Running this again later may clear it.'
    :'No clear answer. This says nothing against the app; look at the pictures (android-scan-screens), or run it again.';
  say(end);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'### '+file+'\n\n**'+end+'**\n\n'+lines.join('\n')+'\n\n`sha256 '+sum+'`\n');
  if(what!=='clean')process.exitCode=1;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [cmd,a,b]=process.argv.slice(2);
  try{
    if(cmd==='fetch'&&a)await fetchApk(a,b);
    else if(cmd==='scan'&&a&&b)await scan(a,b);
    else throw new Error('Usage: node scripts/android-scan.mjs fetch <folder> [version] | scan <folder> <pictures folder>');
  }catch(e){console.error(e.message);process.exitCode=1}
}
