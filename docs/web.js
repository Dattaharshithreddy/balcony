// Browser stand-in for the phone app: YouTube through its official player, the rest as a companion (chat, calls, shared clock).
window.BalconyWeb = true;
(() => {
  const cinema = document.createElement('div'), edge = document.createElement('div'); cinema.id = 'cinema'; edge.id = 'edge';
  document.body.dataset.web = 'yes'; document.body.append(cinema, edge);
  let api = null, pl = null, id = '', mode = 'home', lock = null, own = 0, want = '', state = -1, last = 0, moved = 0, begun = false, failed = '';
  const up = o => window.fromNative && window.fromNative(o);
  const show = () => { document.body.dataset.cinema = pl && (mode === 'watch' || mode === 'browse') ? 'on' : 'off'; };
  const load = () => api ||= new Promise((ok, no) => { window.onYouTubeIframeAPIReady = () => ok(window.YT); const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = no; document.head.append(s); });
  const drop = () => { try { pl?.destroy(); } catch {} pl = null; id = ''; begun = false; state = -1; cinema.replaceChildren(); show(); };
  async function video(v, t) {
    if (v === id && pl) { show(); return; }
    drop(); id = v; const box = document.createElement('div'); cinema.append(box); let Y; try { Y = await load(); } catch { return; }
    if (id !== v) return;
    pl = new Y.Player(box, { videoId: v, width: '100%', height: '100%', playerVars: { playsinline: 1, autoplay: 1, rel: 0, start: Math.floor(t || 0), origin: location.origin },
      events: { onStateChange: e => change(e.data), onError: e => { failed = v; if ([100, 101, 150].includes(e.data)) up({ a: 'player', webError: true }); }, onReady: () => { try { pl.playVideo(); } catch {} } } });
    show();
  }
  function change(s) {
    const was = state; state = s; if (s === 1) begun = true;
    const mine = Date.now() - own < 1300;
    if (s === 1 && was !== 1) report(mine && want === 'play' ? null : 'play', !mine);
    else if (s === 2) report((mine && want === 'pause') || document.hidden ? null : 'pause', !mine && !document.hidden);
    else if (s === 0) report('ended');
  }
  function report(ev, user) {
    if (!pl || !begun || !pl.getCurrentTime) return;
    const t = pl.getCurrentTime() || 0, dur = pl.getDuration() || 0, now = Date.now();
    if (Math.abs(t - last) > 0.05) moved = now;
    const gone = Math.abs(t - last) > 3 && now - own > 1500 && last > 0;
    last = t;
    const send = (ev, user) => up({ a: 'player', has: true, ev: ev || null, user: !!user, t, dur, live: false, paused: state !== 1 && state !== 3, ended: state === 0, stall: state === 3 && want !== 'pause', rs: state === 3 ? 2 : 4, rate: 1, full: true, noRate: true,
      ad: (state === 1 || state === -1) && now - moved > 2000 && want !== 'pause' });
    if (gone) send('seeked', true);
    if (!gone || ev) send(ev, user);
  }
  setInterval(() => report(), 500);
  const fly = e => { const f = document.createElement('div'); f.className = 'fly'; f.textContent = e; f.style.left = 50 + Math.random() * 35 + 'vw'; f.style.top = Math.min(innerWidth * .5, innerHeight * .45) + 'px'; document.body.append(f); setTimeout(() => f.remove(), 2300); };
  const wake = async on => { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} };
  let keep = false;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && keep) wake(true); if (begun) up({ a: 'bg', on: document.hidden }); });
  async function share(d) { try { if (navigator.share) return await navigator.share(d); } catch (e) { if (e.name === 'AbortError') return; } if (d.text) { try { await navigator.clipboard.writeText(d.text); alert('Copied. Paste it to your friend.'); } catch { prompt('Copy this for your friend:', d.text); } } }
  const ytOf = u => { try { const x = new URL(u); return x.searchParams.get('v') || (x.hostname === 'youtu.be' ? x.pathname.slice(1) : (x.pathname.match(/\/(?:shorts|live|embed)\/([\w-]+)/) || [])[1]) || ''; } catch { return ''; } };
  window.Native = { post(j) {
    const o = JSON.parse(j);
    switch (o.a) {
      case 'layout': mode = o.mode; show(); break;
      case 'open': video(ytOf(o.url), 0); break;
      case 'embed': video(o.id, o.t); break;
      case 'close': drop(); break;
      case 'player': if (!pl || !pl.playVideo) break; try {
        if (o.cmd === 'play') { own = Date.now(); want = 'play'; moved = own; pl.playVideo(); }
        if (o.cmd === 'pause') { own = Date.now(); want = 'pause'; pl.pauseVideo(); }
        if (o.cmd === 'seek') { own = Date.now(); moved = own; pl.seekTo(o.t, true); }
        if (o.cmd === 'volume') pl.setVolume(o.v * 100); } catch {} break;
      case 'react': fly(o.e); break;
      case 'glow': edge.className = o.on; if (o.on === 'both') navigator.vibrate?.([55, 110, 75]); break;
      case 'keep': keep = o.on; wake(o.on); break;
      case 'share': share({ text: o.text }); break;
      case 'image': fetch(o.data).then(r => r.blob()).then(b => { const f = new File([b], 'Balcony-memory.png', { type: 'image/png' }); if (navigator.canShare?.({ files: [f] })) share({ files: [f] }); else { const l = document.createElement('a'); l.href = o.data; l.download = f.name; l.click(); } }); break;
      case 'version': up({ a: 'version', v: 'web' }); break;
    }
  } };
  window.__web = { get state() { return state; } };
})();
