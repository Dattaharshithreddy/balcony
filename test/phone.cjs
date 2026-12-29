// Drives the real app on an emulator, with a second person in desktop Chrome in the same room.
const { execSync } = require('child_process'), fs = require('fs'), http = require('http'), path = require('path');
const WS = require('ws'), { chromium } = require('playwright');
const OUT = __dirname + '/out', A = __dirname + '/../app/src/main/assets'; fs.mkdirSync(OUT, { recursive: true });
const sh = c => { try { return execSync(c, { encoding: 'utf8', timeout: 45000, maxBuffer: 1e8 }); } catch (e) { log('ERR', c.slice(0, 90), String(e.stderr || e.message).slice(0, 300)); return ''; } };
const sleep = t => new Promise(r => setTimeout(r, t));
const log = (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(s); fs.appendFileSync(OUT + '/log.txt', s + '\n'); };
let n = 0; const shot = x => sh(`adb exec-out screencap -p > ${OUT}/${++n}-${x}.png`);
const pages = () => new Promise(r => http.get('http://localhost:9333/json', x => { let b = ''; x.on('data', d => b += d); x.on('end', () => r(JSON.parse(b))); }).on('error', () => r([])));
async function ev(match, expr) {
  const p = (await pages()).find(p => p.type === 'page' && match(p.url)); if (!p) return 'NOPAGE';
  return new Promise(res => { const w = new WS(p.webSocketDebuggerUrl, { perMessageDeflate: false }); const t = setTimeout(() => { w.terminate(); res('TIMEOUT'); }, 15000);
    w.on('error', e => res('WSERR ' + e.message)); w.on('open', () => w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true } })));
    w.on('message', m => { const d = JSON.parse(m); if (d.id === 1) { clearTimeout(t); w.close(); res(d.result?.exceptionDetails ? 'EXC ' + d.result.exceptionDetails.exception?.description : d.result?.result?.value); } }); });
}
const isUi = u => u.includes('appassets'), ui = x => ev(isUi, x), site = x => ev(u => !isUi(u), x);
const VID = `(()=>{const v=[...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];return v?{t:v.currentTime,d:v.duration,p:v.paused,m:v.muted,w:v.clientWidth,rs:v.readyState,full:!!document.fullscreenElement,url:location.href}:{none:1,url:location.href,title:document.title,text:document.body.innerText.slice(0,200)}})()`;
const BAR = `({mode:document.body.dataset.mode,title:nTitle.textContent,state:nState.textContent,share:bShare.textContent,dis:bShare.disabled,seats:seats.innerText,who:tWho.textContent,note:note.innerText})`;
const TIME = `()=>{const d=(r,o)=>{o.push(...r.querySelectorAll('video'));r.querySelectorAll('*').forEach(e=>e.shadowRoot&&d(e.shadowRoot,o));return o};const v=d(document,[])[0];return v?{t:+v.currentTime.toFixed(1),paused:v.paused,rate:v.playbackRate,vol:v.volume,w:v.videoWidth}:'no video'}`;
const openUrl = u => ui(`url.value=${JSON.stringify(u)};urlForm.requestSubmit()`);
process.on('exit', () => fs.writeFileSync(OUT + '/logcat.txt', sh('adb logcat -d -t 4000').split('\n').filter(l => /FATAL|AndroidRuntime|SiteIcons|chromium|balcony|lowmem|DEBUG/.test(l)).slice(-250).join('\n')));
(async () => {
  log(sh('adb install -r app/build/outputs/apk/debug/app-debug.apk').trim());
  for (const p of ['CAMERA', 'RECORD_AUDIO']) sh(`adb shell pm grant com.harshith.balcony android.permission.${p}`);
  log(sh('adb shell dumpsys package com.google.android.webview | grep versionName | head -1').trim());
  sh('adb shell settings put global hide_error_dialogs 1'); sh('adb logcat -c'); sh('adb shell am start -W -n com.harshith.balcony/.MainActivity'); await sleep(9000);
  sh(`adb forward tcp:9333 localabstract:webview_devtools_remote_${sh('adb shell pidof com.harshith.balcony').trim()}`);
  log('devices', sh('adb devices').trim(), 'pages', (await pages()).map(p => p.type + ' ' + p.url));
  shot('home');
  const alive = async t => { await sleep(2500); log('step', t, '->', sh('adb get-state').trim() || 'DEAD'); };
  log('eval', await ui('1+1')); await alive('devtools');
  log('https', await ui("fetch('https://appassets.androidplatform.net/x').then(r=>r.status,e=>String(e))")); await alive('fetch');
  log('wss', await ui("new Promise(r=>{const w=new WebSocket('wss://broker.emqx.io:8084/mqtt','mqtt');w.onopen=()=>r('open');w.onerror=()=>r('error');setTimeout(()=>r('slow'),8000)})")); await alive('wss');
  await ui("document.body.dataset.view='room';document.body.dataset.mode='lobby'"); await alive('room painted'); await ui("document.body.dataset.view='home'");
  await ui("Native.post(JSON.stringify({a:'layout',mode:'lobby'}))"); await alive('native layout'); await ui("Native.post(JSON.stringify({a:'keep',on:true}))"); await alive('keep on');
  await ui(`document.getElementById('name').value='Harshith'`); log('create', await ui('create.click()')); await sleep(6000); log('step room ->', sh('adb get-state').trim() || 'DEAD');
  if (await ui('1') !== 1) process.exit(1);
  const code = await ui('tCode.textContent'); log('room', code, await ui(BAR)); await sleep(30000); log('icons', await ui("[...document.querySelectorAll('.site')].map(e=>e.dataset.n+':'+(e.querySelector('img')?.naturalWidth||'none')).join(' ')")); shot('lobby'); log(sh('adb logcat -d -s SiteIcons').split('\n').map(l => l.replace(/^.*SiteIcons: /, '')).join('\n')); await ui("document.querySelectorAll('.rail').forEach(r=>r.scrollLeft=9999);lobby.scrollTop=9999"); await sleep(800); shot('lobby-end'); await ui("Native.post(JSON.stringify({a:'icons',sites:[['MX Player','https://www.primevideo.com',0]]}))"); await sleep(12000); log('round icon test', await ui("document.querySelector('.site[data-n=\"MX Player\"] img')?.naturalWidth")); await ui("document.querySelectorAll('.rail').forEach(r=>r.scrollLeft=170)"); await sleep(800); shot('lobby-mid');
  // second person, desktop Chrome, same screens, over the real relays
  const mt = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
  http.createServer((q, r) => { const f = A + q.url.split('?')[0]; fs.existsSync(f) ? (r.setHeader('content-type', mt[path.extname(f)] || ''), fs.createReadStream(f).pipe(r)) : (r.statusCode = 404, r.end()); }).listen(8090);
  const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const f = await (await br.newContext({ viewport: { width: 393, height: 800 } })).newPage(); f.on('pageerror', e => log('friend error', e.message));
  await f.addInitScript(() => { window.sent = []; window.Native = { post: j => sent.push(JSON.parse(j)) }; });
  await f.goto('http://localhost:8090/ui/index.html'); await f.fill('#name', 'Friend'); await f.fill('#code', code); await f.click('#join'); await sleep(7000);
  log('friend joined?', await ui(BAR), '| friend sees:', await f.textContent('#seats'));
  await f.fill('#say', 'Hello from the other phone'); await f.press('#say', 'Enter'); await sleep(2500); await ui("say.value='Reply from phone';sayForm.requestSubmit()"); await sleep(1500); log('chat on phone:', await ui('chat.innerText'), '| friend:', await f.evaluate(() => chat.innerText), '|', await ui('ver.textContent'), sh('adb shell date'));
  sh('adb shell settings put secure immersive_mode_confirmations confirmed');
  await openUrl('https://m.youtube.com/watch?v=aqz-KE-bpKQ'); await sleep(16000);
  const R = `Object.fromEntries(['#player-container-id','#player','#movie_player','#player-control-container','ytm-mobile-topbar-renderer','video'].map(q=>{const e=document.querySelector(q),r=e&&e.getBoundingClientRect();return [q,r&&[r.x,r.y,r.width,r.height].map(Math.round)]}).concat([['view',[innerWidth,innerHeight]],['cls',document.documentElement.className.includes('balcony-fit')]]))`;
  log('yt browse', await site(R)); await ui("Native.post(JSON.stringify({a:'layout',mode:'watch'}))"); await site("BalconyBridge.onmessage({data:JSON.stringify({cmd:'fit',on:true})})"); await sleep(2500);
  log('yt watch', await site(R)); shot('yt'); await site("BalconyBridge.onmessage({data:JSON.stringify({cmd:'fit',on:false})})"); await sleep(1000); log('yt off', await site(R));
  await ui(`Native.post(JSON.stringify({a:'embed',id:'aqz-KE-bpKQ',t:5}));Native.post(JSON.stringify({a:'layout',mode:'watch'}))`); await sleep(12000); shot('embed');
  await openUrl('https://archive.org/embed/BigBuckBunny_124'); await sleep(15000); shot('film-open');
  sh('adb shell input tap 540 1050'); await sleep(9000); shot('film-playing'); log('film found', await ui(BAR));
  await ui('bShare.click()'); await sleep(4000); log('shared', await ui(BAR)); shot('film-watch');
  log('friend told', await f.evaluate(() => ({ open: sent.filter(o => o.a === 'open').pop()?.url, note: note.innerText, title: nTitle.textContent, time: nT.textContent })));
  const T = `(${TIME})()`, st = async t => { const a = await ui(`({t:nT.textContent,s:nState.textContent,btn:nPlay.dataset.i})`), b = await site(T); log(t, a, 'real video', b); };
  await st('playing');
  await f.evaluate(() => nPlay.click()); await sleep(2500); await st('friend paused'); await sleep(2000); await st('still paused');
  await f.evaluate(() => nPlay.click()); await sleep(4000); await st('friend played');
  await f.evaluate(() => nFwd.click()); await sleep(6000); await st('friend +10'); await sleep(5000); await st('5s later');
  sh('adb shell input tap 540 350'); await sleep(3000); log('tap to fill', await ui(BAR)); await st('after tap'); shot('film-filled');
  await site(`(${TIME}, (()=>{const d=(r,o)=>{o.push(...r.querySelectorAll('video'));r.querySelectorAll('*').forEach(e=>e.shadowRoot&&d(e.shadowRoot,o));return o};const v=d(document,[])[0];window.evs=[];for(const e of ['pause','play','waiting','playing'])v.addEventListener(e,()=>evs.push(e+'@'+(Date.now()%1e6)));return 1})())`);
  await ui('cVideo.click()'); await f.evaluate(() => document.querySelector('#cVideo').click()); await sleep(8000);
  log('call', await ui(BAR), await ui(`[...document.querySelectorAll('.seat video')].map(v=>v.videoWidth)`), '| friend', await f.evaluate(() => [...document.querySelectorAll('.seat video')].map(v => v.videoWidth))); shot('call');
  for (let i = 0; i < 5; i++) { await sleep(2000); await st('in call ' + i); }
  log('film events', await site('evs'), 'friend audio paused?', await ui("[...document.querySelectorAll('.seat:not(.me) video')].map(v=>v.paused)"));
  await ui('nFull.click()'); await sleep(4000); await f.evaluate(() => { say.value = 'This scene!'; sayForm.requestSubmit(); document.querySelector('#reacts button').click(); }); await sleep(900); shot('landscape-subtitle');
  const sz = sh('adb shell wm size').match(/(\d+)x(\d+)/); sh(`adb shell input tap ${+sz[2] - 90} ${Math.round(+sz[1] / 2)}`); await sleep(1500); shot('landscape-chat');
  sh('adb shell input keyevent 4'); await sleep(800); sh('adb shell input keyevent 4'); await sleep(2500); shot('back-portrait');
  await ui("hold.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}))"); await f.evaluate(() => hold.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }))); await sleep(2500);
  log('touch', await ui('hold.innerText'), '| vibrating:', sh("adb shell dumpsys vibrator_manager | grep -iE 'balcony' | head -3").trim().slice(0, 200)); shot('touch'); await ui("hold.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}))"); await f.evaluate(() => hold.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })));
  await f.evaluate(() => { for (const i of [0, 0, 0, 3, 4]) document.querySelectorAll('#reacts button')[i].click(); }); await sleep(1500); await ui('nKeep.click()'); await sleep(2500); shot('memory'); await ui('memShare.click()'); await sleep(11000); shot('memory-share'); sh('adb shell input keyevent 4'); await sleep(1500); await ui('memClose.click()');
  await ui('cEnd.click()'); await sleep(4000); await st('after call'); log('film events', await site('evs'));
  for (const [t, u] of [['ytmusic', 'https://music.youtube.com'], ['spotify', 'https://open.spotify.com'], ['jiosaavn', 'https://www.jiosaavn.com'], ['gaana', 'https://gaana.com']]) {
    await openUrl(u); await sleep(14000); log(t, await site(`({url:location.href,title:document.title,ms:!!navigator.mediaSession,text:document.body.innerText.replace(/\\s+/g,' ').slice(0,200)})`)); shot('music-' + t);
  }
  log('alive', sh('adb shell pidof com.harshith.balcony').trim()); 
  await br.close(); process.exit(0);
})().catch(e => { log('CRASH', e.stack); shot('crash'); process.exit(1); });
