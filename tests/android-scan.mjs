// Tests for scripts/android-scan.mjs: which button it taps on which screen, and the whole run against a pretend phone (a small
// program standing in for adb). No Android needed. Run: node tests/android-scan.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readScreen,nextTap,lastAnswer,verdict} from '../scripts/android-scan.mjs';

let failed=0;
const ok=(name,cond,more='')=>{console.log((cond?'  ok   ':'  FAIL ')+name+(cond?'':'  '+more));if(!cond)failed++};
const FILE='InText_1.2.3_droid_aarch64.apk';
const node=(text,app,more='')=>`<node index="0" text="${text}" resource-id="" package="${app}" content-desc="" checkable="false" enabled="true" bounds="[10,20][110,60]" ${more}/>`;
const xml=(...n)=>'<hierarchy rotation="0">'+n.join('')+'</hierarchy>';
const S='com.android.vending',C='com.android.chrome',I='com.google.android.packageinstaller';
const tapOn=(x,seen={})=>{const t=nextTap(readScreen(x),FILE,seen);return t?.tap?t.tap.text:t?.back?'(back)':null};

console.log('Screens');
{
  const p=readScreen(xml(node('Tom &amp; Jerry&#8217;s',C)))[0];
  ok('reads text, app and the middle of a part',p.text==="Tom & Jerry's"&&p.app===C&&p.x===60&&p.y===40,JSON.stringify(p));
  let seen={};
  ok('taps Scan app',tapOn(xml(node('App scan recommended',S),node('Don&apos;t install app',S),node('Scan app',S)),seen)==='Scan app'&&seen.asked);
  seen={};ok('sends a copy when asked',tapOn(xml(node('Send app for a security check?',S),node('Don&apos;t send',S),node('Send this time',S)),seen)==='Send this time'&&seen.sent);
  seen={};ok('never taps Install anyway',tapOn(xml(node('Harmful app blocked',S),node('This app may be harmful',S),node('Install anyway',S),node('Got it',S)),seen)===null&&seen.blocked);
  seen={};ok('stops at App blocked to protect your device',tapOn(xml(node('App blocked to protect your device',S),node('OK',S)),seen)===null&&seen.blocked);
  seen={};ok("Chrome's own warning about APKs is not a refusal",tapOn(xml(node('File might be harmful',C),node('Download anyway',C)),seen)==='Download anyway'&&!seen.blocked);
  ok('installs from the installer',tapOn(xml(node('Do you want to install this app?',I),node('Install',I)))==='Install');
  ok('an Install button elsewhere is left alone',tapOn(xml(node('Install',C)))===null);
  ok('a switched-off button is left alone',tapOn(xml(node('Install',I).replace('enabled="true"','enabled="false"')))===null);
  seen={};const src=xml(node('Chrome',I),node('Allow from this source',I),node('',I).replace('checkable="false"','checkable="true"'));
  ok('allows Chrome to install, then goes back',nextTap(readScreen(src),FILE,seen)?.tap?.checkable===true&&tapOn(src,seen)==='(back)');
  ok('finds the file in the list of downloads',tapOn(xml(node('InText_1.2.3_droid_aarch64 (1).apk','com.google.android.documentsui')))==='InText_1.2.3_droid_aarch64 (1).apk');
}
console.log('Verdicts');
{
  const log='x Verification package=other.app, id=1, response=9\nx Verification package=app.intext.writer, id=2, response=9\nx Verification package=app.intext.writer, id=3, response=15';
  ok('the last answer about InText counts',lastAnswer(log)===15&&lastAnswer('')===null);
  const v=r=>verdict({installed:true,same:true,answer:15,...r})[0];
  ok('clean only with an answer in the log',v({})==='clean'&&v({answer:0})==='clean'&&v({answer:null})==='unclear'&&v({answer:9})==='unclear');
  ok('asked, blocked, another file, not installed',v({asked:true})==='asked'&&v({blocked:true})==='blocked'&&v({same:false})==='unclear'&&v({installed:false})==='unclear');
}

console.log('Whole runs, on a pretend phone');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'intext-scan-'));
const adb=`#!${process.execPath}
const fs=require('fs'),crypto=require('crypto'),dir=${JSON.stringify(tmp)},f=dir+'/phone.json',mode=process.env.PRETEND;
const st=JSON.parse(fs.readFileSync(f)),save=()=>fs.writeFileSync(f,JSON.stringify(st)),a=process.argv.slice(2),cmd=a.join(' ');
const S='${S}',C='${C}',I='${I}',n=(t,p,c)=>'<node text="'+t+'" package="'+p+'" checkable="'+!!c+'" enabled="true" bounds="[0,0][100,100]"/>';
const known=()=>fs.existsSync(dir+'/known')&&mode!=='forgetful';
const next={welcome:'downloaded',downloaded:'source',source:'install',install:()=>mode==='blocked'?'blocked':known()?'in':'scan',scan:'scanning'};
const screens={welcome:n('Use without an account',C),downloaded:n('File downloaded',C)+n('Open',C),source:n('Chrome',I)+n('Allow from this source',I)+n('',I,true),
  install:n('Install',I),scan:n('App scan recommended',S)+n('Scan app',S),scanning:n('This app looks safe',S),blocked:n('Harmful app blocked',S)+n('Install anyway',S),in:n('Home','launcher')};
(async()=>{
  if(cmd.includes('getprop ro.product'))console.log(mode==='x86'?'x86_64':'x86_64,arm64-v8a');
  else if(cmd.includes('am start')&&cmd.includes('http')){
    const url=cmd.match(/http[^']+/)[0],b=Buffer.from(await (await fetch(url)).arrayBuffer());
    st.sum=crypto.createHash('sha256').update(b).digest('hex');st.at='welcome';save();
  }
  else if(cmd.includes('uiautomator')){console.log('<hierarchy>'+(screens[st.at]||'')+'</hierarchy>');if(st.at==='scanning'){fs.writeFileSync(dir+'/known','');st.at='in';st.answer=15;save()}}
  else if(cmd.includes('input tap')){const x=next[st.at];if(x){st.at=typeof x==='function'?x():x;if(st.at==='in')st.answer=0;save()}}
  else if(cmd.includes('sha256sum'))console.log(st.sum+'  base.apk');
  else if(cmd.includes('pm path')){if(st.at==='in')console.log('package:/data/app/base.apk')}
  else if(cmd==='logcat -d'&&st.at==='in'&&mode!=='silent')console.log('Finsky: Verification package=app.intext.writer, id=1, response='+st.answer);
})();
`;
fs.mkdirSync(path.join(tmp,'sdk/platform-tools'),{recursive:true});fs.mkdirSync(path.join(tmp,'apk'));
fs.writeFileSync(path.join(tmp,'sdk/platform-tools/adb'),adb,{mode:0o755});
fs.writeFileSync(path.join(tmp,'apk',FILE),Buffer.alloc(3e6,7));
fs.writeFileSync(path.join(tmp,'phone.sh'),`echo '{"at":""}' > '${tmp}/phone.json'; echo x >> '${tmp}/phones'`);
const run=(mode,known=false)=>{
  for(const f of ['known','phones','sum.md'])fs.rmSync(path.join(tmp,f),{force:true});
  if(known)fs.writeFileSync(path.join(tmp,'known'),'');
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/android-scan.mjs',import.meta.url)),'scan',path.join(tmp,'apk'),path.join(tmp,'out')],
    {encoding:'utf8',timeout:120000,env:{...process.env,PRETEND:mode,SCAN_PACE:'0.001',SCAN_PHONE:path.join(tmp,'phone.sh'),ANDROID_HOME:path.join(tmp,'sdk'),GITHUB_STEP_SUMMARY:path.join(tmp,'sum.md')}});
  const phones=fs.existsSync(path.join(tmp,'phones'))?fs.readFileSync(path.join(tmp,'phones'),'utf8').trim().split('\n').length:0;
  return {code:r.status,out:r.stdout+r.stderr,phones};
};
try{
  let r=run('normal');ok('a new file: scanned on phone 1, clean on phone 2',r.code===0&&r.phones===2&&/Ready to publish/.test(r.out),r.out);
  r=run('normal',true);ok('a known file: one phone is enough',r.code===0&&r.phones===1,r.out);
  r=run('blocked');ok('a blocked app stops at once, red',r.code===1&&r.phones===1&&/BLOCKED/.test(r.out),r.out);
  r=run('forgetful');ok('Google keeps asking: four phones, red, not called blocked',r.code===1&&r.phones===4&&/may still be asked/.test(r.out)&&!/BLOCKED/.test(r.out),r.out);
  r=run('silent',true);ok('no answer in the log: never called ready',r.code===1&&r.phones===4&&/No clear answer/.test(r.out),r.out);
  r=run('x86');ok('an emulator without ARM support says so',r.code===1&&/64-bit ARM/.test(r.out),r.out);
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log(failed?failed+' failed':'All passed');process.exitCode=failed?1:0;
