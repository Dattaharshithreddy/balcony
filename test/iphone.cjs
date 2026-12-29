// Drives the real iOS app in the simulator, with a second person in desktop Chrome in the same room.
const { execSync } = require('child_process'), fs = require('fs'), http = require('http'), path = require('path'), { chromium } = require('playwright');
const OUT = __dirname + '/out', D = '/tmp/balcony-test', A = __dirname + '/../app/src/main/assets'; fs.mkdirSync(OUT, { recursive: true }); fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D);
const sleep = t => new Promise(r => setTimeout(r, t)), log = (...a) => { const s = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(s); fs.appendFileSync(OUT + '/log.txt', s + '\n'); };
const sh = c => { try { return execSync(c, { encoding: 'utf8', timeout: 180000 }); } catch (e) { log('ERR', c.slice(0, 80), String(e.stderr || e.message).slice(0, 400)); return ''; } };
let n = 0, k = 0; const shot = x => sh(`xcrun simctl io booted screenshot ${OUT}/${++k}-${x}.png`);
async function ev(who, js) { const id = String(++n); fs.writeFileSync(D + '/cmd.tmp', `${id}|${who}|${js}`); fs.renameSync(D + '/cmd.tmp', D + '/cmd.txt'); for (let i = 0; i < 60; i++) { await sleep(250); try { const o = fs.readFileSync(D + '/out.txt', 'utf8'); if (o.startsWith(id + '|')) return o.slice(id.length + 1); } catch {} } return 'TIMEOUT'; }
const ui = x => ev('ui', x), BAR = `JSON.stringify({mode:document.body.dataset.mode,title:nTitle.textContent,state:nState.textContent,t:nT.textContent,share:bShare.textContent,seats:seats.innerText,note:note.innerText})`;
const T = `(()=>{const d=(r,o)=>{o.push(...r.querySelectorAll('video'));r.querySelectorAll('*').forEach(e=>e.shadowRoot&&d(e.shadowRoot,o));return o};const v=d(document,[])[0];return v?JSON.stringify({t:+v.currentTime.toFixed(1),paused:v.paused,w:v.videoWidth,box:[innerWidth,innerHeight,v.clientWidth,v.clientHeight]}):'no video '+location.href})()`;
(async () => {
  sh('xcrun simctl install booted ios/build/sim/Build/Products/Debug-iphonesimulator/Balcony.app'); for (const p of ['camera', 'microphone']) sh(`xcrun simctl privacy booted grant ${p} com.harshith.balcony`);
  log(sh(`SIMCTL_CHILD_BALCONY_TEST=${D} xcrun simctl launch booted com.harshith.balcony`).trim()); await sleep(12000); shot('home');
  log('secure', await ui(`JSON.stringify({secure:isSecureContext,crypto:!!crypto.subtle,media:!!navigator.mediaDevices,rtc:!!window.RTCPeerConnection,origin:location.origin})`));
  await ui(`document.getElementById('name').value='Teju';create.click();1`); await sleep(9000); const code = await ui('tCode.textContent'); log('room', code, await ui(BAR)); shot('lobby');
  const mt = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
  http.createServer((q, r) => { const f = A + q.url.split('?')[0]; fs.existsSync(f) ? (r.setHeader('content-type', mt[path.extname(f)] || ''), fs.createReadStream(f).pipe(r)) : (r.statusCode = 404, r.end()); }).listen(8090);
  const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }), f = await (await br.newContext({ viewport: { width: 393, height: 800 } })).newPage();
  await f.addInitScript(() => { window.sent = []; window.Native = { post: j => sent.push(JSON.parse(j)) }; }); await f.goto('http://localhost:8090/ui/index.html'); await f.fill('#name', 'Harshith'); await f.fill('#code', code); await f.click('#join'); await sleep(8000);
  await f.fill('#say', 'Hello from Android'); await f.press('#say', 'Enter'); await sleep(2500); log('friend joined', await ui(BAR), await ui('chat.innerText'));
  await ui(`url.value='https://archive.org/embed/BigBuckBunny_124';urlForm.requestSubmit();1`); await sleep(15000); shot('film-open'); log('cinema', await ev('cinema', T));
  log('press play', await ev('cinema', `(()=>{const d=(r,o)=>{o.push(...r.querySelectorAll('video'));r.querySelectorAll('*').forEach(e=>e.shadowRoot&&d(e.shadowRoot,o));return o};const v=d(document,[])[0];if(!v)return 'none';v.play();return 'ok'})()`)); await sleep(9000); log('film', await ui(BAR), await ev('cinema', T));
  await ui('bShare.click();1'); await sleep(5000); shot('watch'); log('shared', await ui(BAR), '| friend:', await f.evaluate(() => [nTitle.textContent, nT.textContent, sent.filter(o => o.a === 'open').pop()?.url].join(' ')));
  await f.evaluate(() => nPlay.click()); await sleep(3000); log('friend paused', await ev('cinema', T)); await f.evaluate(() => nPlay.click()); await sleep(3000); await f.evaluate(() => nFwd.click()); await sleep(7000); log('friend played and +10', await ev('cinema', T), await ui(BAR));
  await ui('cVideo.click();1'); await f.evaluate(() => cVideo.click()); await sleep(10000); log('call', await ui(`JSON.stringify([...document.querySelectorAll('.seat')].map(s=>s.innerText))`), await f.evaluate(() => [...document.querySelectorAll('.seat')].map(s => s.innerText).join(','))); shot('call'); await ui('cEnd.click();1');
  await ui('nFull.click();1'); await sleep(4000); await f.evaluate(() => { say.value = 'This scene!'; sayForm.requestSubmit(); document.querySelector('#reacts button').click(); }); await sleep(1200); shot('landscape'); await ui('nFull.click();1'); await sleep(3000);
  await ui(`Native.post(JSON.stringify({a:'embed',id:'aqz-KE-bpKQ',t:5}));1`); await sleep(9000); shot('youtube');
  log('alive', sh('xcrun simctl spawn booted launchctl list | grep balcony').trim()); await br.close(); process.exit(0);
})().catch(e => { log('CRASH', e.stack); shot('crash'); process.exit(1); });
