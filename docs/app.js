import { Net, newCode, parseCode, pretty, rid, BROKERS } from './net.js';
import { Sync, titleKey, keyOf, isKnown } from './sync.js';
import { Memory, drawCard } from './memory.js';
import { Call, STUN } from './call.js';

const $ = id => document.getElementById(id), T = window.__test || {};
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const native = o => window.Native?.post(JSON.stringify(o));
const WEB = !!window.BalconyWeb, LINK = 'https://dattaharshithreddy.github.io/balcony/';
let linkLive = WEB; if (!WEB) fetch(LINK + 'version.txt', { cache: 'no-store' }).then(r => { linkLive = r.ok; }).catch(() => {});      // only offer the iPhone link once it is really online
const S = { duck: true, follow: true, turn: '', tu: '', tp: '', ...store.get('settings', {}) };
const I = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14 6l-6 6 6 6"/>', reload: '<path d="M19 12a7 7 0 1 1-2-5M19 4v4h-4"/>',
  desk: '<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M9 20h6M12 16v4"/>', browse: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  full: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>', play: '<path d="M8 5.5v13l10-6.5z"/>', pause: '<path d="M8 6v12M16 6v12" stroke-width="4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>', mute: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16"/>',
  phone: '<path d="M6 4h3l1.5 4.5L8.3 10a12 12 0 0 0 5.7 5.7l1.5-2.2L20 15v3a2 2 0 0 1-2 2A14 14 0 0 1 4 6a2 2 0 0 1 2-2z"/>',
  cam: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 11l6-3.5v9L15 13"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>', keep: '<path d="M4 7h16v3.2a2 2 0 0 0 0 3.6V17H4v-3.2a2 2 0 0 0 0-3.6zM14 7v10"/>', send: '<path d="M5 12h13M12 6l6 6-6 6"/>' };
const ico = (id, n) => { if ($(id).dataset.i !== n) { $(id).dataset.i = n; $(id).innerHTML = `<svg viewBox="0 0 24 24">${I[n]}</svg>`; } };
for (const [id, n] of Object.entries({ bClose: 'close', bBack: 'back', bDesk: 'desk', bReload: 'reload', nBrowse: 'browse', nFull: 'full', nKeep: 'keep', nPlay: 'play', cVoice: 'phone', cVideo: 'cam', cEnd: 'close', gear: 'gear', leave: 'exit', sendB: 'send' })) ico(id, n);

const SITES = [ // name, address, card colours, row, desktop (sites whose phone page only pushes you to their own app)
  ['YouTube', 'https://m.youtube.com', '#ff4b4b,#8f1239', 0], ['Netflix', 'https://www.netflix.com/browse', '#d3152c,#3d0610', 0, 1], ['Prime Video', 'https://www.primevideo.com', '#1f8fff,#0b2a5e', 0, 1], ['JioHotstar', 'https://www.hotstar.com/in', '#5a5cff,#8b1e7d', 0],
  ['aha', 'https://www.aha.video', '#ff7a2f,#7a1f0c', 1], ['ETV Win', 'https://www.etvwin.com', '#19b27a,#07423f', 1], ['Sun NXT', 'https://www.sunnxt.com', '#f4a51c,#8a2b0a', 1], ['ZEE5', 'https://www.zee5.com', '#a645e8,#34106b', 1],
  ['YouTube Music', 'https://music.youtube.com', '#ff2d55,#4a0a1c', 2], ['Spotify', 'https://open.spotify.com', '#1ea85a,#0b2e1c', 2, 1], ['JioSaavn', 'https://www.jiosaavn.com', '#17a99b,#0b3140', 2], ['Gaana', 'https://gaana.com', '#ef4a3c,#54101a', 2],
  ['SonyLIV', 'https://www.sonyliv.com', '#e59a2c,#4a2468', 3], ['MX Player', 'https://www.mxplayer.in', '#3b82f6,#14255c', 3], ['Crunchyroll', 'https://www.crunchyroll.com', '#f9812a,#6d250a', 3], ['Archive', 'https://archive.org/details/feature_films', '#7c8aa5,#28324a', 3]];
const STORE = { YouTube: 544007664, Netflix: 363590051, 'Prime Video': 545519333, JioHotstar: 934459219, aha: 1488739001, 'ETV Win': 1245077673, 'Sun NXT': 1217563729, ZEE5: 743691886, SonyLIV: 587794258, 'MX Player': 1429703801, Crunchyroll: 329913454, 'YouTube Music': 1017492454, Spotify: 324684580, JioSaavn: 441813332, Gaana: 585270521 };
const ROWS = ['Popular', 'Telugu and South Indian', 'Listen together', 'More to watch'];
const COLORS = ['#c2407a', '#2f7fd6', '#b8622c', '#6a5be0', '#1f8f7a', '#9a45c4'];
const color = id => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const mmss = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };

// A short technical log for problem reports: player events and decisions only, no messages, names or codes.
const LOG = []; const note_ = x => { LOG.push(new Date().toISOString().slice(14, 23) + ' ' + x); if (LOG.length > 140) LOG.shift(); };
let R = null;                       // current room
let mode = 'lobby', site = { url: '', title: '', desktop: false }, wide = false;
const setMode = m => { mode = m; document.body.dataset.mode = m; native({ a: 'layout', mode: m }); native({ a: 'player', cmd: 'fit', on: m === 'watch' }); paint(); };

/* ---------- home ---------- */
$('name').value = store.get('name', '');
function home() {
  document.body.dataset.view = 'home'; native({ a: 'layout', mode: 'home' });
  const box = $('recent'); box.replaceChildren();
  for (const c of store.get('recent', [])) { const b = document.createElement('button'), s = document.createElement('b'); s.textContent = pretty(c); b.append('Back to ', s); b.onclick = () => enter(c); box.append(b); }
}
const needName = () => { const n = $('name').value.trim(); $('homeErr').textContent = n ? '' : 'Add your name first.'; if (!n) $('name').focus(); return n; };
$('create').onclick = () => needName() && enter(newCode());
$('join').onclick = () => { if (!needName()) return; const c = parseCode($('code').value); c ? enter(c) : $('homeErr').textContent = "That code isn't complete. It looks like ABCD-2345."; };
$('code').onkeydown = e => e.key === 'Enter' && $('join').click();

/* ---------- room ---------- */
async function enter(code) {
  const name = $('name').value.trim() || store.get('name', 'Friend'); store.set('name', name);
  store.set('recent', [code, ...store.get('recent', []).filter(c => c !== code)].slice(0, 3));
  const id = T.id || rid(8), M = new Map();     // M: friends by id
  const net = new Net(code, id, T.brokers || BROKERS);
  const online = () => [...M].map(([id, m]) => ({ id, ...m }));
  R = { code, id, name, M, net, online, log: [], best: new Map(), timers: [], touch: new Map() };
  R.sync = new Sync(id, {
    now: Date.now, send: d => net.send('state', d), others: online, change: () => paint(),
    next: () => { sys('Next song: ' + R.sync.s.title); newMemory(); },
    log: note_,
    player: c => { if (c.cmd !== 'rate') note_('cmd ' + c.cmd + (c.t != null ? ' ' + c.t.toFixed(1) : '')); native({ a: 'player', ...c }); }, busy: () => { presence(); paint(); } });
  R.call = new Call(id, { signal: (d, to) => net.send('rtc', d, to), change: () => { presence(); paint(); }, peers: () => online().filter(m => m.call).map(m => m.id) },
    () => S.turn ? [...STUN, { urls: S.turn, username: S.tu, credential: S.tp }] : STUN);
  document.body.dataset.view = 'room'; $('chat').replaceChildren(); $('tCode').textContent = pretty(code);
  setMode('lobby'); native({ a: 'keep', on: true });
  const see = (d, f) => {
    const isNew = !M.has(f), m = M.get(f) || {};
    Object.assign(m, { name: String(d.name || 'Friend').slice(0, 18), busy: d.busy || null, call: !!d.call, cam: !!d.cam, mic: d.mic !== false, key: d.key || '', at: Date.now() });
    M.set(f, m);
    if (isNew) sys(m.name + ' joined');
    R.call.refresh(); paint();
    return isNew;
  };
  net.on('link', () => { net.send('hello', me()); paint(); })
    .on('hello', (d, f) => {
      if (M.size >= 7 && !M.has(f)) return;
      see(d, f); presence(); ping();
      const first = !online().some(m => m.id !== f && m.id < id);     // one phone answers newcomers
      if (R.sync.s && (first || R.sync.s.by === id)) net.send('state', R.sync.wire(), f);
      if (first && R.log.length) net.send('log', R.log.slice(-25), f);
    })
    .on('here', (d, f) => { if (M.size < 7 || M.has(f)) see(d, f); })
    .on('bye', (_, f) => gone(f))
    .on('ping', (d, f) => net.send('pong', { t0: d.t0, t1: Date.now() }, f))
    .on('pong', (d, f) => {          // clock difference between the two phones, best round trip wins
      const t2 = Date.now(), rtt = t2 - d.t0, b = R.best.get(f);
      if (rtt >= 0 && rtt < 8000 && (!b || rtt <= b.rtt || t2 - b.when > 120000)) R.best.set(f, { rtt, off: d.t1 - (d.t0 + t2) / 2, when: t2 });
    })
    .on('state', (d, f) => {
      const old = R.sync.s, b = R.best.get(f);
      // Before the first ping returns, assume the message is 150 ms old.
      const fresh = R.sync.receive(d, b ? b.off : d.at - Date.now() + 150);
      if (fresh) picked(M.get(f)?.name || 'A friend');
      else if (old && R.sync.s !== old && old.playing !== R.sync.s.playing && !R.sync.s.held) flash(`${M.get(f)?.name || 'Friend'} ${R.sync.s.playing ? 'pressed play' : 'paused'}`);
    })
    .on('chat', (d, f) => { const m = { n: M.get(f)?.name || 'Friend', f, x: String(d.x || '').slice(0, 500), at: +d.at || null, w: when(d.w, f) }; if (m.x) { say(m); native({ a: 'subtitle', name: m.n, text: m.x }); R.mem?.line(m.n, m.x, m.at); } })
    .on('log', (d, f) => { if (!R.log.length && Array.isArray(d)) d.slice(-25).forEach(m => m && say({ n: String(m.n).slice(0, 18), f: String(m.f), x: String(m.x).slice(0, 500), at: +m.at || null, w: when(m.w, f) })); })
    .on('react', d => { if (!REACTS.includes(d.e)) return; native({ a: 'react', e: d.e }); R.mem?.react(d.e, +d.at >= 0 && d.at != null ? +d.at : null); })
    .on('touch', (d, f) => { if (M.has(f)) { d.on ? R.touch.set(f, Date.now()) : R.touch.delete(f); touchPaint(); } })
    .on('rtc', (d, f) => { if (M.has(f)) R?.call.signal(d, f); });
  const r = R;
  r.timers.push(setInterval(presence, 5000), setInterval(ping, 9000), setInterval(() => r.sync.tick(), 500), setInterval(paintTime, 500), setInterval(duck, 220), setInterval(touchPaint, 1000),
    setInterval(() => { for (const [f, m] of M) if (Date.now() - m.at > 17000) gone(f); }, 3000));
  net.start().catch(e => { console.error(e); flash("Couldn't open the room. Check your internet and try again."); });
}
const me = () => ({ name: R.name, busy: R.sync.busy, call: R.call.on, cam: R.call.cam, mic: R.call.mic, key: keyOf(R.sync.p) });
const presence = () => R && R.net.send('here', me());
// Sent time by this phone's clock, even if the friend's clock is set differently.
function when(w, f) { const n = Date.now(), t = +w - (R?.best.get(f)?.off || 0); return t > n - 864e5 && t <= n ? t : n; }
const clock = w => new Date(w).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const ping = () => R && R.net.send('ping', { t0: Date.now() });
function gone(f) { const m = R?.M.get(f); if (!m) return; R.M.delete(f); R.best.delete(f); R.call.drop(f); sys(m.name + ' left'); R.call.refresh(); paint(); }
function leave() {
  if (!R) return; const r = R; holding = false; glow = ''; native({ a: 'glow', on: '' });
  r.call.leave(); r.net.send('bye'); r.net.close(); r.timers.forEach(clearInterval); R = null; site = { url: '', title: '' };
  native({ a: 'close' }); native({ a: 'keep', on: false }); home();
}

/* ---------- choosing a movie ---------- */
function open(url, desktop) { site = { url, title: '', desktop: !!desktop }; native({ a: 'open', url, desktop: !!desktop }); setMode('browse'); }
const deskFor = url => !!SITES.find(s => s[4] && titleKey(s[1]).split('/')[0] === titleKey(url).split(/[/:]/)[0]) || /^(nf|pv):/.test(titleKey(url));
// YouTube: browse on its website, watch in its official embedded player (falls back to the website if the owner blocks embedding).
const noEmbed = new Set();
const ytId = url => { const k = titleKey(url); return k.startsWith('yt:') && /^[\w-]{6,15}$/.test(k.slice(3)) ? k.slice(3) : ''; };
function embed(id, t) {
  site = { url: 'https://m.youtube.com/watch?v=' + id, title: R.sync.s?.title || '', desktop: false, embed: true };
  note_('embed'); R.sync.player({ has: false }); native({ a: 'embed', id, t: Math.floor(t || 0), url: site.url }); setMode('watch');
}
function follow() { const s = R?.sync.s; if (!s?.url) return; const id = ytId(s.url); if (id && !noEmbed.has(id)) return embed(id, R.sync.target()); if (WEB) return window.open(s.url, '_blank'); open(s.url, deskFor(s.url)); }
const sameMusic = s => { if (!s?.key.startsWith('song:') || !R.sync.p?.song) return false; try { return new URL(s.url).pathname === new URL(site.url).pathname; } catch { return false; } };
function picked(who) {
  const s = R.sync.s; if (!s) return;
  sys(`${who} put on ${s.title}`); newMemory();
  if (sameMusic(s)) return paint();          // already on that music page: a reload would stop it
  if (WEB && !ytId(s.url)) { native({ a: 'close' }); site = { url: '', title: '' }; R.sync.player({ has: false }); return setMode('watch'); }
  if (!R.sync.matches() && S.follow && isKnown(s.url)) follow();
  paint();
}
ROWS.forEach((title, i) => {
  const h = document.createElement('h2'), rail = document.createElement('div'); h.textContent = title; rail.className = 'rail';
  for (const [n, u, c, r, d] of SITES) if (r === i) { const b = document.createElement('button'), x = document.createElement('b'); b.className = 'site'; b.dataset.n = n; x.textContent = n; b.append(x); b.style.setProperty('--g', c); b.onclick = () => open(u, d); rail.append(b); }
  $('sites').append(h, rail);
});
$('urlForm').onsubmit = e => {
  e.preventDefault(); let u = $('url').value.trim(); if (!u) return;
  const link = u.match(/https?:\/\/\S+/); u = link ? link[0].replace(/^http:/, 'https:') : /^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(u) ? 'https://' + u : 'https://m.youtube.com/results?search_query=' + encodeURIComponent(u);
  $('url').blur(); if (WEB && !ytId(u)) return flash('Paste a YouTube link here. For other apps, let your Android friend pick the movie.'); open(u, deskFor(u));
};
$('bShare').onclick = () => { R.sync.share(cleanTitle()); newMemory(); sys('You put on ' + R.sync.s.title); const id = ytId(R.sync.s.url); id && !noEmbed.has(id) && !R.sync.s.live ? embed(id, R.sync.s.pos) : setMode('watch'); };
const cleanTitle = () => (site.title || '').replace(/\s*[-|–:•]\s*(YouTube|Netflix|Prime Video|JioHotstar|YouTube Music|Disney\+ Hotstar|ZEE5|SonyLIV|aha|Sun NXT|Crunchyroll).*$/i, '').replace(/^(Prime Video: |Watch )/i, '').trim();
$('bClose').onclick = () => { native({ a: 'close' }); site.url = ''; R.sync.player({ has: false }); setMode('lobby'); };
$('bBack').onclick = () => native({ a: 'back' });
$('bReload').onclick = () => native({ a: 'reload' });
$('bDesk').onclick = () => { site.desktop = !site.desktop; native({ a: 'desktop', on: site.desktop }); paint(); };
$('bChat').onclick = () => setMode('watch');
$('nBrowse').onclick = () => WEB ? setMode('lobby') : site.embed ? open('https://m.youtube.com') : setMode(site.url ? 'browse' : 'lobby');
$('nFull').onclick = () => { wide = !wide; native({ a: 'wide', on: wide }); };
$('nPlay').onclick = () => R.sync.toggle();
$('nBackw').onclick = () => R.sync.seek(R.sync.target() - 10);
$('nFwd').onclick = () => R.sync.seek(R.sync.target() + 10);
let dragging = false;
$('nSeek').oninput = () => { dragging = true; fill(); $('nT').textContent = mmss($('nSeek').value / 1000 * R.sync.s.dur); };
$('nSeek').onchange = () => { dragging = false; R.sync.seek($('nSeek').value / 1000 * R.sync.s.dur); };

/* ---------- calls ---------- */
const joinCall = async cam => { callShift(); try { await R.call.join(cam); callShift(); } catch { flash(cam ? 'Allow the camera and microphone to start a video call.' : 'Allow the microphone to talk.'); } };
$('cVoice').onclick = () => R.call.on ? R.call.toggleMic() : joinCall(false);
$('cVideo').onclick = async () => { if (!R.call.on) return joinCall(true); try { await R.call.toggleCam(); } catch { flash('Allow the camera to turn on video.'); } };
$('cEnd').onclick = () => { callShift(); R.call.leave(); };
// Android can pause the movie when call audio starts or stops. That isn't a person pausing, so don't pause everyone.
let callAt = 0;
const callShift = () => { callAt = Date.now(); };
let vol = 1, quietAt = 0;
async function duck() {
  if (!R) return;
  if (R.call.on && S.duck && await R.call.loudest() > 0.03) quietAt = Date.now() + 1300;
  const v = Date.now() < quietAt ? 0.3 : 1;
  if (v !== vol) { vol = v; native({ a: 'player', cmd: 'volume', v }); }
}

/* ---------- chat ---------- */
const REACTS = ['😂', '😱', '😭', '❤️', '🔥', '👏', '🥱'];
for (const e of REACTS) { const b = document.createElement('button'); b.textContent = e; b.onclick = () => { const at = movieAt(); R.net.send('react', { e, at }); native({ a: 'react', e }); R.mem?.react(e, at); }; $('reacts').append(b); }
const movieAt = () => { const p = R.sync.p; return R.sync.matches() && !p.ad ? Math.round(p.t) : null; };
/* ---------- touch together: both hold, both phones feel it ---------- */
let holding = false, glow = '';
const hold = document.createElement('button'); hold.id = 'hold'; hold.innerHTML = '<span></span>'; hold.setAttribute('aria-label', 'Hold together'); $('reacts').before(hold);
const setHold = on => { if (!R || holding === on) return; holding = on; R.net.send('touch', { on }); touchPaint(); };
hold.addEventListener('pointerdown', e => { e.preventDefault(); try { hold.setPointerCapture(e.pointerId); } catch {} setHold(true); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(ev, () => setHold(false));
hold.addEventListener('contextmenu', e => e.preventDefault());
function touchPaint() {
  if (!R) return;
  for (const [f, t] of R.touch) if (Date.now() - t > 3500 || !R.M.has(f)) R.touch.delete(f);
  if (holding) R.net.send('touch', { on: true });
  const them = [...R.touch.keys()].map(f => R.M.get(f).name), both = holding && them.length > 0, g = both ? 'both' : them.length ? 'them' : '';
  if (g !== glow) { glow = g; native({ a: 'glow', on: g }); if (g === 'them') native({ a: 'subtitle', name: '', text: them[0] + ' is holding. Open Chat to hold too' }); if (both && R.mem) R.mem.held = true; }
  hold.className = both ? 'both' : holding ? 'me' : them.length ? 'them' : '';
  hold.firstChild.textContent = both ? 'Together with ' + them.join(' and ') : them.length ? them[0] + ' is holding. Hold too' : holding ? 'Waiting for your friend to hold' : 'Hold together';
}
/* ---------- movie memories ---------- */
function newMemory() { const s = R.sync.s; if (!s) return; if (R.mem?.key === s.key) return; R.mem = new Memory(s.title, [R.name, ...R.online().map(m => m.name)], s.music); R.mem.key = s.key; R.mem.shown = false; }
async function memory() {
  if (!R?.mem) return; const m = R.mem; m.names.add(R.name); if (wide) native({ a: 'wide', on: false });
  const ids = { [R.name]: color(R.id) }; for (const f of R.online()) ids[f.name] = color(f.id);
  const paintCard = () => drawCard($('memCard'), m, { dur: R.sync.s?.dur || 0, color, mmss, ids });
  $('memLine').hidden = m.choices().length < 2; $('memLine').onclick = () => { m.pick = (m.pick + 1) % m.choices().length; paintCard(); };
  $('memShare').onclick = () => native({ a: 'image', data: $('memCard').toDataURL('image/png'), text: 'Watched together on Balcony' });
  await paintCard(); if (!$('memory').open) $('memory').showModal();
}
$('nKeep').onclick = memory; $('memClose').onclick = () => $('memory').close();
function add(el) { const c = $('chat'), low = c.scrollHeight - c.scrollTop - c.clientHeight < 80; c.append(el); while (c.childElementCount > 300) c.firstChild.remove(); if (low) c.scrollTop = c.scrollHeight; }
function say(m) {
  R.log.push(m); if (R.log.length > 60) R.log.shift();
  const mine = m.f === R.id, d = document.createElement('div'); d.className = 'msg' + (mine ? ' me' : '');
  if (!mine) { const b = document.createElement('b'); b.textContent = m.n; b.style.color = `color-mix(in srgb, ${color(m.f)} 55%, white)`; d.append(b); }
  d.append(m.x); const i = document.createElement('i'); i.textContent = clock(m.w); d.append(i);
  add(d); $('bChat').textContent = (mine ? 'You' : m.n) + ': ' + m.x;
}
function sys(x) { const d = document.createElement('div'); d.className = 'msg sys'; d.textContent = x; add(d); $('bChat').textContent = x; }
$('sayForm').onsubmit = e => {
  e.preventDefault(); const x = $('say').value.trim(); if (!x || !R) return; $('say').value = '';
  const p = R.sync.p, at = R.sync.matches() && !p.ad ? Math.round(p.t) : null, w = Date.now(); say({ n: R.name, f: R.id, x, at, w }); R.mem?.line(R.name, x, at); R.net.send('chat', { x, at, w });
};
const invite = () => R && native({ a: 'share', text: `Movie tonight? 🍿 Open the Balcony app and paste this code to join me: ${pretty(R.code)}` + (linkLive ? `\nOn iPhone, just open: ${LINK}#${pretty(R.code)}` : '') });
$('tShare').onclick = invite;
$('leave').onclick = leave;

/* ---------- settings ---------- */
$('gear').onclick = () => { $('sDuck').checked = S.duck; $('sFollow').checked = S.follow; $('sTurn').value = S.turn; $('sTu').value = S.tu; $('sTp').value = S.tp; $('settings').showModal(); };
function report() { let h = '-'; try { h = new URL(site.url).hostname; } catch {} native({ a: 'share', text: [$('ver').textContent, navigator.userAgent.match(/Android [^;)]+|Chrome\/\d+/g)?.join(' '), h + ' ' + mode, ...LOG].join('\n') }); }
$('report').onclick = e => { e.preventDefault(); report(); };
$('settings').onclose = () => { Object.assign(S, { duck: $('sDuck').checked, follow: $('sFollow').checked, turn: /^turns?:/.test($('sTurn').value.trim()) ? $('sTurn').value.trim() : '', tu: $('sTu').value, tp: $('sTp').value }); store.set('settings', S); };

/* ---------- painting ---------- */
let flashT = 0, flashMsg = '';
function flash(m) { flashMsg = m; clearTimeout(flashT); flashT = setTimeout(() => { flashMsg = ''; paint(); }, 3500); paint(); }
function seatEl(id, me) {
  let s = document.querySelector(`.seat[data-id="${id}"]`);
  if (!s) { s = document.createElement('div'); s.className = 'seat' + (me ? ' me' : ''); s.dataset.id = id; s.innerHTML = '<div class="bk"><u style="text-decoration:none"></u></div><span></span>'; s.querySelector('.bk').style.background = color(id); $('seats').append(s); }
  return s;
}
function seat(id, name, me, stream, cam, tag) {
  const s = seatEl(id, me), bk = s.querySelector('.bk'); s.querySelector('u').textContent = [...name][0]?.toUpperCase() || '?'; s.querySelector('span').textContent = me ? 'You' : name;
  let v = s.querySelector('video');
  if (stream && !v) { v = document.createElement('video'); v.autoplay = v.playsInline = true; v.muted = me; bk.append(v); if (!me) { callShift(); const el = v; let n = 0; v.onpause = () => el.isConnected && n++ < 20 && setTimeout(() => el.play().catch(() => {}), 300); } }
  if (!stream && v) { v.remove(); v = null; }
  if (v) { if (v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); } v.style.opacity = cam ? 1 : 0; }
  let e = s.querySelector('em'); if (tag && !e) { e = document.createElement('em'); bk.append(e); } if (e) tag ? e.textContent = tag : e.remove();
}
const BUSY = { ad: 'Ad', loading: 'Loading' };
let painting = false;
function paint() { if (!painting) { painting = true; queueMicrotask(() => { painting = false; if (R) draw(); }); } }
function draw() {
  const { sync, call, M } = R, s = sync.s, on = sync.matches(), list = R.online();
  const ids = [R.id, ...M.keys()]; document.querySelectorAll('.seat').forEach(e => ids.includes(e.dataset.id) || e.remove());
  seat(R.id, R.name, true, call.cam ? call.stream : null, call.cam, call.on && !call.mic ? 'Muted' : BUSY[sync.busy]);
  for (const m of list) {
    const pc = call.pcs.get(m.id), tag = pc && pc.state !== 'connected' ? (pc.state === 'failed' ? 'No link' : 'Calling') : BUSY[m.busy] || (m.call && !m.mic ? 'Muted' : m.call && !call.on ? 'On call' : '');
    seat(m.id, m.name, false, pc?.stream, m.cam, tag);
  }
  if (!list.length) {
    const e = seatEl('empty'); e.className = 'seat empty'; e.querySelector('.bk').style.background = ''; e.querySelector('u').textContent = '+'; e.querySelector('span').textContent = 'Invite';
    e.setAttribute('role', 'button'); e.setAttribute('aria-label', 'Invite a friend'); e.onclick = invite;
  }
  document.body.dataset.alone = list.length ? 'no' : 'yes';
  $('tWho').textContent = !R.net.up ? 'Opening your room…' : list.length ? `${list.length + 1} watching together` : 'Your room is ready. Invite a friend with this code';
  ico('cVoice', call.on ? (call.mic ? 'mic' : 'mute') : 'phone'); $('cVoice').classList.toggle('on', call.on && call.mic); $('cVideo').classList.toggle('on', call.cam);
  $('cVoice').setAttribute('aria-label', call.on ? (call.mic ? 'Mute' : 'Unmute') : 'Voice call');
  $('cEnd').hidden = !call.on; $('cEnd').classList.add('end'); $('gear').hidden = $('leave').hidden = call.on && mode === 'watch';
  document.body.dataset.call = call.on ? 'on' : 'off';
  // browse bar
  const p = sync.p; let h = ''; try { h = new URL(site.url).hostname.replace(/^(www|m)\./, ''); } catch {}
  const tune = !!p?.song || /^(open\.spotify|music\.youtube|jiosaavn|gaana)\./.test(h);
  $('bTitle').textContent = p?.song || site.title || h; $('bHint').textContent = h; $('bDesk').classList.toggle('on', site.desktop);
  $('bShare').disabled = !p; $('bShare').textContent = !p ? (tune ? 'Find a song and press play' : 'Find a movie and press play') : on ? 'Playing for everyone. Back to ' + (tune ? 'room' : 'movie') : tune ? 'Listen together' : 'Watch this together';
  if (on) $('bShare').onclick = () => setMode('watch'); else $('bShare').onclick = shareNow;
  // now bar
  $('nowbar').style.display = s ? '' : 'none';
  if (s) {
    $('nTitle').textContent = s.title;
    const waiters = [sync.busy && 'you', ...list.filter(m => m.busy).map(m => m.name)].filter(Boolean);
    const theirs = waiters.filter(w => w !== 'you'), ad = list.some(m => m.busy === 'ad');
    $('nState').textContent = !on ? (WEB && !ytId(s.url) ? (s.playing ? 'Playing. Match this time in your app' : 'Paused') : 'Not open on your phone yet')
      : sync.p?.ad ? 'Ad playing. Your movie continues after it'
      : s.held ? (theirs.length ? `Waiting for ${theirs.join(' and ')}${ad ? ' (ad)' : ''}` : 'Loading') : s.playing ? (list.length ? 'In sync' : 'Playing') : list.length ? 'Paused for everyone' : 'Paused';
    $('nKeep').hidden = !R.mem; hold.hidden = !list.length;
    $('nState').style.color = s.held ? 'var(--gold)' : ''; ico('nPlay', sync.want ? 'pause' : 'play'); $('nSeek').disabled = s.live || !s.dur;
  }
  // one note at a time, most useful first
  let n = '', act = null, wait = false;
  if (!R.net.up && R.net.key) { n = 'Reconnecting to your friends…'; wait = true; }
  else if (flashMsg) n = flashMsg;
  else if (on && (sync.sys || []).filter(t => Date.now() - t < 60000).length >= 3) { n = 'This video keeps stopping by itself.'; act = ['Send report', report]; }
  else if (sync.blocked && on) n = 'Tap play inside the movie once to start.';
  else if (WEB && s && !on && ytId(s.url) && site.url) n = 'Tap play on the video to join in.';
  else if (WEB && s && !on && !ytId(s.url)) { n = `Open “${s.title}” in its own app and go to the time above.`; act = ['Open', follow]; }
  else if (s && !on && s.key.startsWith('song:') && !!site.url && sameHost(s.url)) n = `Play “${s.title}” above to listen along.`;
  else if (s && !on) { n = `Everyone's on “${s.title}”.`; act = ['Open it', follow]; }
  else if (on && !p.full && mode === 'watch') n = 'Tap the movie once to fill the screen.';
  const el = $('note'); el.className = (n ? 'show ' : '') + (wait ? 'wait' : ''); el.replaceChildren(); const sp = document.createElement('span'); sp.textContent = n; el.append(sp);
  if (act) { const b = document.createElement('button'); b.textContent = act[0]; b.onclick = act[1]; el.append(b); }
  paintTime();
}
const sameHost = u => { try { return new URL(u).hostname === new URL(site.url).hostname; } catch { return false; } };
const shareNow = $('bShare').onclick;
const fill = () => $('nSeek').style.setProperty('--p', $('nSeek').value / 10 + '%');
function paintTime() { const s = R?.sync.s; if (!s || dragging) return; const t = R.sync.target(); $('nT').textContent = mmss(t); $('nD').textContent = s.live ? 'Live' : mmss(s.dur); $('nSeek').value = s.dur ? t / s.dur * 1000 : 0; fill(); }

/* ---------- messages from the phone side ---------- */
window.fromNative = o => {
  if (o.a === 'version') $('ver').textContent = 'Balcony ' + o.v;
  if (o.a === 'icon' && /^data:image\/png;base64,/.test(o.src)) {      // the service's own site icon, like a browser bookmark
    const c = [...document.querySelectorAll('.site')].find(e => e.dataset.n === o.n); if (!c) return;
    let i = c.querySelector('img'); if (!i) { i = document.createElement('img'); i.alt = ''; c.prepend(i); } i.src = o.src;
  }
  if (o.a === 'page' && site.embed && /^(https:\/\/com\.harshith\.balcony|about:|data:)/.test(o.url || 'about:')) return;
  if (o.a === 'page') {
    if (site.embed) site.embed = false; site.url = o.url || site.url; site.title = o.title ?? site.title; if (R?.sync.p && !R.sync.p.song && R.sync.p.url !== site.url) R.sync.player({ has: false }); paint(); }
  if (o.a === 'player' && R && site.url) {
    if (o.ev && o.ev !== 'waiting' && o.ev !== 'playing' || o.blocked) note_(o.blocked ? 'BLOCKED' : `ev ${o.ev} t${(o.t || 0).toFixed(1)}/${Math.round(o.dur || 0)}${o.paused ? ' paused' : ''}${o.user ? ' user' : ''}${o.ad ? ' ad' : ''} rs${o.rs}${o.src ? ' by ' + o.src : ''}`);
    if (o.embedError) { const id = ytId(site.url); if (site.embed && id) { noEmbed.add(id); note_('embed refused'); const u = site.url; open(u); } return; }
    if (o.blocked) { R.sync.blocked = true; if (R.sync.matches() && R.sync.want) R.sync.commit({ playing: false, pos: R.sync.p.t }); return paint(); }
    const was = R.sync.matches(), had = !!R.sync.p, full = R.sync.p?.full; if (!o.paused) R.sync.blocked = false;
    if (o.ev === 'pause' && Date.now() - callAt < 6000) o.ev = null;
    R.sync.player({ ...o, url: site.url });
    const is = R.sync.matches(); if (is && !was && mode === 'browse') setMode('watch');
    if (is && R.mem) { R.mem.seen = Math.max(R.mem.seen || 0, R.sync.p.t); for (const f of R.M.values()) R.mem.names.add(f.name); }
    const E = R.sync.p; if (is && E.ended && !E.ad && !R.sync.s.music && E.dur > 300 && E.t > E.dur - 20 && R.mem && !R.mem.shown) { R.mem.shown = true; setTimeout(memory, 1200); }
    if (R.sync.adWas !== !!o.ad) { R.sync.adWas = !!o.ad; paint(); }
    if (is !== was || had !== !!o.has || full !== o.full) { if (vol !== 1) native({ a: 'player', cmd: 'volume', v: vol }); paint(); }
  }
  if (o.a === 'bg' && R) {                 // left the app: pause for everyone, and carry on when back
    const y = R.sync; note_('background ' + o.on);
    if (o.on && y.matches() && y.want) { R.away = true; y.q.mine = Date.now() + 4000; y.commit({ playing: false, held: false }); y.tick(); }
    else if (!o.on && R.away) { R.away = false; y.q.mine = Date.now() + 4000; y.commit({ playing: true, held: false }); y.tick(); }
  }
  if (o.a === 'wide') wide = o.on;
  if (o.a === 'crash') { flash('The site ran out of memory. Open it again.'); site.url = ''; R?.sync.player({ has: false }); setMode('lobby'); }
  if (o.a === 'backKey') { if ($('memory').open) $('memory').close(); else if ($('settings').open) $('settings').close(); else if (!R) native({ a: 'exit' }); else if (mode === 'browse') native({ a: 'back' }); else if (mode === 'watch' && site.url) $('nBrowse').click(); else if (R.call.on || R.M.size) flash('Use the exit button to leave the show.'); else leave(); }
  if (o.a === 'backEnd') $('bClose').click();
};
window.balconyLog = () => LOG.join('\n');
if (T.expose) window.dbg = { get R() { return R; }, get mode() { return mode; } };
home();
{ const c = WEB && parseCode(location.hash.slice(1)); if (c) { $('code').value = pretty(c); document.body.dataset.invited = 'yes'; if (!$('name').value) $('name').focus(); } }
native({ a: 'icons', sites: SITES.map(x => [x[0], x[1], STORE[x[0]] || 0]) });
native({ a: 'version' });
