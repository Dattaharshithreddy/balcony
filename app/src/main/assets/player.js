// Runs inside the page being watched (every frame). Finds the main video, reports it, obeys sync commands.
// It never reads page content, form fields or cookies.
(() => {
  if (window.__balcony || !window.BalconyBridge) return;
  window.__balcony = true;
  const host = location.hostname, yt = /(^|\.)youtube\.com$/.test(host), nf = /(^|\.)netflix\.com$/.test(host);
  // Music sites play through a hidden audio element and tell the phone the song via Media Session. Listen in on that.
  const music = /(^|\.)(open\.spotify\.com|jiosaavn\.com|gaana\.com)$/.test(host);
  const loose = new Set(), handlers = {}; let posn = null;
  if (music) {
    const pl = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { if (!loose.has(this)) { loose.add(this); if (loose.size > 12) loose.delete(loose.values().next().value); } return pl.apply(this, arguments); };
    const ms = navigator.mediaSession;
    if (ms) {
      const sa = ms.setActionHandler.bind(ms), sp = ms.setPositionState?.bind(ms);
      ms.setActionHandler = (k, f) => { handlers[k] = f; return sa(k, f); };
      if (sp) ms.setPositionState = x => { posn = x && x.duration ? { d: x.duration, t: x.position || 0, at: performance.now() } : null; return sp(x); };
    }
  }
  const song = () => { const m = music && navigator.mediaSession?.metadata; return m && m.title ? [m.title, m.artist].filter(Boolean).join(' - ').slice(0, 140) : ''; };
  let v = null, fit = false, had = false;
  const post = o => { try { BalconyBridge.postMessage(JSON.stringify(o)); } catch (e) {} };
  const ytWatch = () => /^\/(watch|shorts|live|embed)/.test(location.pathname);
  const deep = (root, out, lvl) => {          // some sites nest their player inside several shadow roots
    out.push(...root.querySelectorAll('video'));
    if (lvl < 6) root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) deep(e.shadowRoot, out, lvl + 1); });
    return out;
  };
  const vids = () => { if (music) return [...new Set([...document.querySelectorAll('audio,video'), ...loose])].sort((a, b) => a.paused - b.paused); const out = [...document.querySelectorAll('video')]; return out.length ? out : deep(document, [], 0); };
  function ok(e) {
    if (music) return e.duration > 20 && !!song();
    if (!e.isConnected || !(e.duration > 0)) return false;
    if (yt) return ytWatch();
    if (e === v) return true;              // keep following it through full-screen and rotation
    const r = e.getBoundingClientRect();
    if (r.width < innerWidth * 0.5) return false;
    return e.duration >= 60 && !e.muted;     // skips silent autoplay previews
  }
  let lastScan = 0;
  function pick() {
    const n = Date.now(), keep = v && ok(v);
    if (n - lastScan < 900) return keep ? v : null;
    lastScan = n;
    if (keep) {                            // switch only if ours is paused while another real video plays
      const all = vids(), other = v.paused && all.length > 1 && all.find(e => e !== v && !e.paused && ok(e));
      if (other) { hook(other); v = other; }
      return v;
    }
    const c = (music ? vids().filter(ok) : vids().filter(ok).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight))[0] || null;
    if (c && c !== v) hook(c);
    v = c; return c;
  }
  // YouTube's phone site keeps its controls in a layer beside the video, so full-screening the video would lose them.
  // While watching, let the whole player (video and controls) fill our frame instead.
  const ytPhone = host === 'm.youtube.com' && window === top;
  const ytEmbed = yt && /^\/embed\//.test(location.pathname);
  if (yt && !ytEmbed && window !== top) return;          // YouTube's helper frames
  let pausedBy = 0, pausedVia = '';
  if (yt) {                                              // for problem reports: did the page pause, or the phone?
    const pp = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () { pausedBy = Date.now(); pausedVia = (new Error().stack || '').split('\n').slice(2, 6).map(l => (l.match(/at (\S+)/) || [])[1] || '?').join('<').slice(0, 90); return pp.call(this); };
    setTimeout(function look() { if (ytEmbed) { if (document.querySelector('.ytp-error') && !(v && v.duration > 0)) return post({ embedError: true }); setTimeout(look, 1500); } }, 4000);
  }
  let sheet = null;
  function ytFit() {
    if (!ytPhone || !document.documentElement) return;
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(`
        html.balcony-fit ytm-mobile-topbar-renderer, html.balcony-fit ytm-pivot-bar-renderer { display: none !important }
        html.balcony-fit #player-container-id { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; padding: 0 !important; margin: 0 !important; z-index: 9999 !important; background: #000 !important }
        html.balcony-fit #player-container-id #player, html.balcony-fit #player-container-id #movie_player, html.balcony-fit #player-container-id .html5-video-container,
        html.balcony-fit #player-container-id #player-control-container { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; padding: 0 !important }
        html.balcony-fit #player-container-id #player-control-container .player-size { height: 100% !important; padding: 0 !important }
        html.balcony-fit #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; object-fit: contain !important }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }
    const on = fit && ytWatch(), root = document.documentElement;
    if (root.classList.contains('balcony-fit') !== on) { root.classList.toggle('balcony-fit', on); setTimeout(() => dispatchEvent(new Event('resize')), 50); }
  }
  let filled = null;
  const own = {};                            // play/pause we caused ourselves must never look like the viewer's choice
  let touched = 0;
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, e => { if (e.isTrusted) touched = Date.now(); }, { capture: true, passive: true });
  const hooked = new WeakSet();
  function hook(e) {
    if (hooked.has(e)) return; hooked.add(e);
    for (const ev of ['play', 'pause', 'seeking', 'seeked', 'ended', 'waiting', 'playing'])
      e.addEventListener(ev, () => { if (e === v) report(ev); });
  }
  function ytAd(e) {
    if (document.querySelector('.ad-showing,.ad-interrupting')) return true;
    const mp = document.getElementById('movie_player');
    try { if (mp.getAdState() === 1) return true; } catch (x) {}
    try {                                   // the ad borrows the same video element: compare with the movie's real length
      const d = mp.getPlayerResponse().videoDetails, len = +d.lengthSeconds;
      return !d.isLive && len > 0 && isFinite(e.duration) && location.href.includes(d.videoId) && Math.abs(len - e.duration) > 4;
    } catch (x) { return false; }
  }
  const isAd = e => yt ? ytAd(e)
    : /primevideo|amazon/.test(host) ? !!document.querySelector('.atvwebplayersdk-ad-timer-remaining-time, [class*="adtimeindicator"]') : false;
  function report(ev) {
    if (own[ev]) { const mine = Date.now() - own[ev] < 1500; own[ev] = 0; if (mine) ev = null; }
    const e = pick();
    if (!e) { if (had) { had = false; post({ has: false }); } return; }
    had = true;
    let t = e.currentTime, dur = isFinite(e.duration) ? e.duration : 0;
    if (music && posn) { dur = posn.d; if (Math.abs(posn.d - e.duration) > 2) t = Math.min(posn.d, posn.t + (e.paused ? 0 : (performance.now() - posn.at) / 1000)); }
    post({ has: true, ev: ev || null, t, dur, live: !isFinite(e.duration) && !(music && posn), song: song() || undefined,
      paused: e.paused, ended: e.ended, ad: music ? /^(advertisement|spotify)\b/i.test(song()) : isAd(e), stall: e.readyState < 3 && !e.ended, rs: e.readyState, seeking: e.seeking, user: Date.now() - touched < 1500, rate: e.playbackRate,
      src: ev === 'pause' ? (Date.now() - pausedBy < 250 ? 'page ' + pausedVia : 'phone') : undefined,
      full: music || ytPhone || ytEmbed || !!filled?.isConnected || !!document.fullscreenElement });
  }
  function nfPlayer() {
    const api = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
    const ids = api.getAllPlayerSessionIds(), id = ids.find(x => x.startsWith('watch')) || ids[0];
    return api.getVideoPlayerBySessionId(id);
  }
  BalconyBridge.onmessage = m => {
    let c; try { c = JSON.parse(m.data); } catch (e) { return; }
    if (c.cmd === 'fit') { fit = !!c.on; ytFit(); return; }
    const e = pick(); if (!e) return;
    if (c.cmd === 'play' && e.paused) own.play = Date.now();
    if (c.cmd === 'pause' && !e.paused) own.pause = Date.now();
    // On YouTube, ask its own player, so its buttons and state stay correct.
    const mp = yt && document.getElementById('movie_player'), viaYt = (fn, ...x) => { try { if (mp && typeof mp[fn] === 'function') { mp[fn](...x); return true; } } catch (z) {} return false; };
    const play = () => Promise.resolve(e.play()).catch(x => { if (x && x.name === 'NotAllowedError') post({ blocked: true }); });
    if (music) {                            // use the site's own buttons, so its player stays correct
      const act = (k, d) => { try { if (handlers[k]) { handlers[k]({ action: k, ...d }); return true; } } catch (x) {} return false; };
      if (c.cmd === 'play') { act('play') || play(); return; }
      if (c.cmd === 'pause') { act('pause') || e.pause(); return; }
      if (c.cmd === 'seek') { if (posn) { posn.t = c.t; posn.at = performance.now(); } act('seekto', { seekTime: c.t }) || (e.currentTime = c.t); return; }
      if (c.cmd === 'rate') return;
    }
    if (c.cmd === 'play') { if (viaYt('playVideo')) setTimeout(() => { if (e.paused && own.want === 'play') play(); }, 500); else play(); own.want = 'play'; }
    if (c.cmd === 'pause') { own.want = 'pause'; if (!viaYt('pauseVideo') || !e.paused) e.pause(); }
    if (c.cmd === 'seek') { if (nf) { try { nfPlayer().seek(Math.round(c.t * 1000)); return; } catch (x) {} } if (!viaYt('seekTo', c.t, true)) e.currentTime = c.t; }
    if (c.cmd === 'rate') e.playbackRate = c.r;
    if (c.cmd === 'volume') e.volume = Math.max(0, Math.min(1, c.v));
  };
  // While watching, the first tap on the movie makes it fill our frame (browsers need a real tap for this).
  addEventListener('click', ev => {
    const e = v; if (!fit || !e || filled?.isConnected || music || ytPhone || ytEmbed || document.fullscreenElement || !ev.isTrusted) return;
    if (ev.target.closest?.('button,a,input,[role=button],[role=slider],[class*=progress],[class*=seek],[class*=control-icon]')) return;   // leave the player's own controls alone
    const r = e.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    let box = e.closest('#movie_player,.html5-video-player,.watch-video') || e;
    if (box === e) for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const q = a.getBoundingClientRect();
      if (q.width <= r.width * 1.06 && q.height <= r.height * 1.12 && q.width >= r.width * 0.98 && q.height >= r.height * 0.98) box = a;
    }
    if (box.requestFullscreen) return box.requestFullscreen().catch(() => {});
    filled = box; for (let a = box; a && a !== document.documentElement; a = a.parentElement) { a.style.setProperty('transform', 'none', 'important'); if (a !== box) a.style.setProperty('z-index', '2147483000', 'important'); }      // iPhone: stretch it inside our frame instead
    for (const [k, x] of Object.entries({ position: 'fixed', inset: '0', width: '100vw', height: '100vh', 'max-width': 'none', 'max-height': 'none', margin: '0', padding: '0', background: '#000', 'z-index': '2147483001' })) box.style.setProperty(k, x, 'important');
  }, true);
  setInterval(() => { report(); if (fit || sheet) ytFit(); }, 500);
})();
