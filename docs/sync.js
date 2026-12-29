// Watch-together engine. No DOM, no network: callers feed it events, it decides.
// Shared state = what the room should be seeing. Every phone steers its own player to it.
export function titleKey(url) {
  let u; try { u = new URL(url); } catch { return ''; }
  const h = u.hostname.replace(/^(www|m|music)\./, ''), p = u.pathname;
  let m;
  if (h === 'youtube.com') {
    const v = u.searchParams.get('v') || (p.match(/^\/(?:shorts|live|embed)\/([\w-]+)/) || [])[1];
    return v ? 'yt:' + v : 'youtube.com' + p;
  }
  if (h === 'youtu.be') return 'yt:' + p.slice(1);
  if (h === 'netflix.com' && (m = p.match(/\/watch\/(\d+)/))) return 'nf:' + m[1];
  if (/primevideo\.com$/.test(h) && (m = p.match(/\/detail\/([A-Z0-9]+)/i))) return 'pv:' + m[1];
  if (/hotstar\.com$/.test(h) && (m = p.match(/\/(\d{6,})(?:\/|$)/))) return 'hs:' + m[1];
  return h + p.replace(/\/+$/, '');
}
// Music sites keep one address while songs change, so there the song itself is the key.
export function keyOf(p) {
  if (!p) return ''; if (!p.song) return titleKey(p.url);
  let h = ''; try { h = new URL(p.url).hostname.replace(/^www\./, ''); } catch {}
  return 'song:' + h + ':' + p.song.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 100);
}
const KNOWN = /(^|\.)(youtube\.com|netflix\.com|primevideo\.com|hotstar\.com|zee5\.com|sonyliv\.com|aha\.video|sunnxt\.com|etvwin\.com|mxplayer\.in|open\.spotify\.com|jiosaavn\.com|gaana\.com|crunchyroll\.com)$/;
export const isKnown = url => { try { const u = new URL(url); return u.protocol === 'https:' && KNOWN.test(u.hostname); } catch { return false; } };
// What we send to friends: no query strings from streaming sites (they can carry account tokens).
export function cleanUrl(url) {
  try {
    const u = new URL(url); if (u.protocol !== 'https:') return '';
    const k = titleKey(url);
    if (k.startsWith('yt:')) return 'https://m.youtube.com/watch?v=' + encodeURIComponent(k.slice(3));
    u.hash = ''; u.username = u.password = ''; if (isKnown(url)) u.search = '';
    return u.href;
  } catch { return ''; }
}
const HARD = 2.5, SOFT = 0.35;
const num = (v, d = 0) => Number.isFinite(v) ? v : d;

export class Sync {
  // io: {now, send(state), player(cmd), others()->[{id,busy}], busy(why|null), change()}
  constructor(id, io) { Object.assign(this, { id, io, s: null, p: null, busy: null, q: {}, matchedAt: 0, rate: 1 }); }
  now() { return this.io.now(); }
  get want() { return !!this.s && this.s.playing && !this.s.held; }
  target() {
    const s = this.s; if (!s) return 0;
    const t = s.pos + (this.want ? (this.now() - s.at) / 1000 : 0);
    return Math.max(0, s.dur ? Math.min(t, s.dur) : t);
  }
  matches(p = this.p) { return !!(p && p.has && this.s && keyOf(p) === this.s.key); }
  // Nobody else here: the site's own player is in charge and we only follow it, so we can never fight it.
  get solo() { const n = this.now(); return this.matches() && !this.io.others().length && n - this.matchedAt > 6000 && n > (this.q.mine || 0); }
  // A pause nobody asked for (the site or Android did it): start again at once. Stop only if it is a real fight.
  sysPause(now) {
    const q = this.q; this.sys = (this.sys || []).filter(t => now - t < 60000); this.sys.push(now); this.io.change();
    if (this.sys.filter(t => now - t < 4000).length > 3 || this.sys.length > 25) { this.sys.push(now); return false; }
    q.resume = now + 150; return true;
  }
  follow(p, now) {
    const q = this.q, s = this.s; delete q.pause; delete q.jump;
    this.setBusy(p.ad ? 'ad' : null); this.setRate(1);
    if (p.ad) { delete q.resume; if (!s.held) this.commit({ held: true, playing: true }); return; }
    if (p.ev === 'play' || (p.ev === 'pause' && p.user)) delete q.resume;
    else if (p.ev === 'pause' && !p.ended && !p.seeking && s.playing) this.sysPause(now);
    if (s.held && s.playing && p.paused && !p.user) q.resume = q.resume || now;       // we were waiting for a friend who has gone, or for an ad
    const playing = !p.paused || !!q.resume;
    if (s.held || s.playing !== playing || Math.abs(p.t - this.target()) > 0.7) {
      const flip = s.held || s.playing !== playing;
      this.s = { ...s, held: false, playing, pos: p.t, at: now, ver: s.ver + 1, by: this.id };
      if (flip) this.io.change();
    }
  }
  commit(patch) {
    this.io.log?.('set ' + JSON.stringify(patch));
    this.s = { ...this.s, pos: this.target(), ...patch, at: this.now(), ver: (this.s?.ver || 0) + 1, by: this.id };
    this.io.send(this.wire()); this.io.change();
  }
  wire() { return this.s && { ...this.s, pos: this.target(), at: this.now() }; }
  share(title) {
    const p = this.p; if (!p?.has) return;
    this.matchedAt = this.now() - 9e3;
    // During an ad the player shows the ad's own time and length: start the movie at 0 once the ad is over.
    this.commit({ key: keyOf(p), url: cleanUrl(p.url), title: p.song || title || 'a video', music: !!p.song || /\/\/music\.youtube\.com/.test(p.url), owner: this.id, playing: p.ad || !p.paused, held: !!p.ad, pos: p.ad ? 0 : p.t, dur: p.live || p.ad ? 0 : num(p.dur), live: !!p.live && !p.ad });
    if (p.ad) this.setBusy('ad');
  }
  receive(d, offset = 0) {              // offset = sender clock - my clock (ms)
    if (!d || typeof d.key !== 'string' || !Number.isFinite(d.pos) || !Number.isFinite(d.at) || !Number.isInteger(d.ver)) return false;
    const c = this.s;
    if (c && (d.ver < c.ver || (d.ver === c.ver && String(d.by) <= String(c.by)))) return false;
    const fresh = !c || c.key !== d.key;
    this.s = { ver: d.ver, by: String(d.by), key: d.key, url: cleanUrl(d.url), title: String(d.title || '').slice(0, 140), music: !!d.music, owner: String(d.owner || ''), playing: !!d.playing, held: !!d.held, live: !!d.live,
      pos: Math.max(0, d.pos), dur: Math.max(0, num(d.dur)), at: Math.min(this.now(), d.at - offset) };
    if (fresh) this.matchedAt = 0;
    delete this.q.pause; this.io.change(); this.tick();
    return fresh;
  }
  // Buttons in our own bar
  toggle() { if (this.s) { this.q.mine = this.now() + 2500; delete this.q.resume; this.commit({ playing: !(this.want), held: false }); } this.tick(); }
  seek(t) { if (this.s && !this.s.live) this.q.mine = this.now() + 5000, this.commit({ pos: Math.max(0, this.s.dur ? Math.min(t, this.s.dur - 1) : t), held: false }); this.tick(); }

  player(p) {
    const was = this.matches(), now = this.now();
    const prev = this.p;
    this.p = p.has ? { ...p, rx: now } : null;
    // Players take a moment to really start; note when the picture first moves.
    if (p.has && prev) { if (p.paused || prev.paused) this.q.idle = true; if (this.q.idle && !p.paused && !prev.paused && p.t > prev.t + 0.02) { this.q.idle = false; this.q.movedAt = now; } }
    // The person who put the music on moves to the next song: the room moves too.
    if (p.has && p.song && !p.ad && !p.paused && this.s?.owner === this.id && this.s.key.startsWith('song:') && !this.matches() && keyOf(p).split(':')[1] === this.s.key.split(':')[1]) { this.q = {}; this.share(p.song); this.io.next?.(); return; }
    const is = this.matches();
    if (is && !was && !(this.matchedAt > 0 && this.matchedAt < now - 8e3 && this.s.by === this.id)) this.matchedAt = now;
    if (!is) { this.setBusy(null); this.q = {}; this.tick(); return; }
    // The movie's length comes from this phone's own player, never from an ad.
    if (!p.ad && !p.live && p.dur > 0 && Math.abs(p.dur - this.s.dur) > 1) { this.s.dur = p.dur; this.io.change(); }
    if (p.ad) { delete this.q.pause; delete this.q.jump; if (p.ev === 'pause' && p.user) this.q.adStop = true; if (!p.paused) this.q.adStop = false; }
    if (!this.want || p.ad || (!p.paused && this.q.lastT !== p.t)) this.q.moved = now;
    this.q.lastT = p.t;
    if (this.solo) { this.follow(p, now); this.tick(); return; }
    this.trackBusy(p, now);
    const settled = now - this.matchedAt > 4000 && !this.busy && now - (this.q.freeAt || 0) > 2000;
    // p.user: the viewer touched the page just before this event, so it is certainly a person's choice.
    const q = this.q, ours = now < (q.cmdSeek || 0) && Math.abs(p.t - q.seekTo) < 6;
    if (!p.ad && !p.ended && !this.s.live && (p.ev === 'seeking' || p.ev === 'seeked') && !ours && (p.user || settled)) q.jump = { t: p.t, at: now };
    if (!p.ad && !p.ended && (p.user || settled)) {
      if (p.ev === 'pause' && this.want && !p.seeking) { if (p.user || !this.sysPause(now)) q.pause = now + 400; }
      if (p.ev === 'play') {
        delete q.pause; delete q.resume;
        if (!this.want && (p.user || now > (q.cmdPlay || 0))) { if (this.busy) { q.gaveUp = true; this.setBusy(null); } this.commit({ playing: true, held: false, pos: q.jump ? q.jump.t : p.t }); }
      }
    }
    this.tick();
  }
  loading(p, now) {                     // once waiting, wait for a real buffer (or 1.5 s of steady data)
    const q = this.q;
    if (p.stall) { q.okSince = 0; return true; }
    if (this.want && !p.ended && !q.pause && now - q.moved > 2500) return true;      // told to play, but the picture isn't moving
    if (this.busy !== 'loading' || !(p.rs < 4)) return false;
    q.okSince = q.okSince || now;
    return now - q.okSince < 1500;
  }
  trackBusy(p, now) {
    const q = this.q, why = p.ad ? 'ad' : this.loading(p, now) ? 'loading' : null;
    if (!why) { delete q.why; delete q.gaveUp; if (this.busy) { q.freeAt = now; this.setBusy(null); } return; }
    if (q.why !== why) { q.why = why; q.since = now; }
    const age = now - q.since;
    if (why === 'loading' && age > 25000) {
      q.gaveUp = true; this.setBusy(null);
      if (!this.io.others().length) this.commit({ playing: false, pos: p.t });       // alone: stop the clock too
      return;
    }   // don't freeze friends forever
    if (q.gaveUp || this.busy === why) return;
    if (age >= (why === 'ad' ? 300 : 1500) && (this.want || this.s.held || this.busy)) {
      this.setBusy(why);
      if (this.want) {
        const t = this.target(), near = why === 'loading' && !this.s.live && Math.abs(p.t - t) < 10;
        this.commit({ held: true, pos: near ? Math.min(t, p.t) : t });
      }
    }
  }
  setBusy(w) { if (this.busy !== w) { this.busy = w; this.io.busy(w); } }

  tick() {
    const now = this.now(), s = this.s, p = this.p, q = this.q;
    if (!s) return;
    if (q.resume && now >= q.resume) { delete q.resume; if (p && p.paused && !p.ad && !p.ended && this.want && this.matches()) { q.cmdPlay = now + 900; this.io.log?.('resume'); this.io.player({ cmd: 'play' }); } }
    if (this.solo) return;
    // Everyone ready again: exactly one phone (lowest id) lifts the hold.
    if (s.held && now - s.at > 1200 && !this.busy) {
      const o = this.io.others();
      if (!o.some(m => m.busy) && !o.some(m => m.id < this.id)) this.commit({ held: false });
    }
    if (this.matches() && p.ad && p.paused && s.playing && !q.adStop && now > (q.cmdPlay || 0)) { q.cmdPlay = now + 2000; this.io.player({ cmd: 'play' }); }   // let ads run
    if (!this.matches() || p.ad || p.ended) return;
    if (q.pause && now >= q.pause) {
      delete q.pause;
      if (p.paused && this.want) this.commit({ playing: false, pos: p.t });
    }
    // A jump made in the site's own player: follow it at once, even while the new part is still loading.
    if (q.jump) {
      if (now - q.jump.at < 450) return;
      const t = q.jump.t; delete q.jump;
      if (Math.abs(t - this.target()) > 1.5) { q.cmdSeek = now + 4000; q.nextSeek = now + 4000; q.seekTo = t; this.commit({ pos: t }); }
    }
    if (q.pause) return;
    const cmd = c => this.io.player(c), want = this.want, target = this.target();
    if (want === p.paused && now > (q.cmdPlay || 0)) { q.cmdPlay = now + 900; cmd({ cmd: want ? 'play' : 'pause' }); }
    if (s.live || (want && p.paused)) return;      // get it playing first, then line it up
    const cur = p.t + (p.paused ? 0 : (now - p.rx) / 1000 * (p.rate || 1)), drift = cur - target;
    this.drift = drift;
    // Right after a start, join or resume a jump goes unnoticed, so line up tightly then; mid-scene, be gentle.
    const early = now - (q.movedAt || 0) < 3500 || now - this.matchedAt < 6000;
    if (p.seeking && now < (q.cmdSeek || 0) + 12000 && Math.abs(p.t - q.seekTo) < 6) return;
    if (Math.abs(drift) > (!want ? 0.4 : early ? 0.7 : s.music || p.noRate ? 1.3 : HARD)) {
      if (now > (q.nextSeek || 0)) { q.cmdSeek = now + 4000; q.nextSeek = now + (want && !early ? 4000 : 1800); q.seekTo = target; cmd({ cmd: 'seek', t: target + (want ? 0.25 : 0) }); }
      return this.setRate(1);
    }
    // Small drift: nudge speed instead of a visible jump.
    if (!want || p.stall) this.setRate(1);
    else if (s.music || p.noRate) this.setRate(1);           // never bend the speed of a song
    else if (Math.abs(drift) > SOFT) {
      const k = Math.abs(drift) > 0.9 ? 0.1 : 0.06;
      this.setRate(drift > 0 ? 1 - k : 1 + k);
    }
    else if (Math.abs(drift) < 0.1) this.setRate(1);
  }
  setRate(r) { if (r !== this.rate) { this.rate = r; this.io.player({ cmd: 'rate', r }); } }
}
