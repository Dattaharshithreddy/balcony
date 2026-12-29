// Voice/video: direct phone-to-phone WebRTC mesh. Lower id always makes the offer.
export const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
export class Call {
  // io: {signal(d,to), change(), peers()->ids in call}
  constructor(id, io, ice) { Object.assign(this, { id, io, ice, on: false, mic: false, cam: false, pcs: new Map(), stream: null }); }
  async join(cam) {
    if (this.on) return;
    const st = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: cam ? { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 }, frameRate: { ideal: 20 } } : false });
    this.stream = st; this.on = this.mic = true; this.cam = cam;
    this.io.change(); this.refresh();
  }
  leave() {
    this.on = this.mic = this.cam = false;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    for (const id of [...this.pcs.keys()]) this.drop(id);
    this.io.change();
  }
  track(kind) { return this.stream?.getTracks().find(t => t.kind === kind) || null; }
  toggleMic() { const t = this.track('audio'); if (t) { this.mic = t.enabled = !t.enabled; this.io.change(); } }
  async toggleCam() {
    if (this.cam) { const t = this.track('video'); t?.stop(); if (t) this.stream.removeTrack(t); this.cam = false; }
    else {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 }, frameRate: { ideal: 20 } } });
      if (!this.on) return s.getTracks().forEach(t => t.stop());
      this.stream.addTrack(s.getVideoTracks()[0]); this.cam = true;
    }
    for (const p of this.pcs.values()) p.vs?.replaceTrack(this.track('video'));
    this.io.change();
  }
  refresh() {                       // call whenever the member list changes
    if (!this.on) return;
    const ids = this.io.peers();
    for (const id of this.pcs.keys()) if (!ids.includes(id)) this.drop(id);
    for (const id of ids) if (!this.pcs.has(id) && this.id < id) this.offer(this.make(id), id);
  }
  make(id) {
    this.drop(id);
    const pc = new RTCPeerConnection({ iceServers: this.ice() }), p = { pc, queue: [], stream: new MediaStream(), state: 'connecting' };
    this.pcs.set(id, p);
    pc.onicecandidate = e => e.candidate && this.io.signal({ c: e.candidate.toJSON() }, id);
    pc.ontrack = e => { p.stream.addTrack(e.track); this.io.change(); };
    pc.onconnectionstatechange = () => {
      if (this.pcs.get(id) !== p) return;
      p.state = pc.connectionState;
      if (p.state === 'failed') {
        p.tries = (p.tries || 0) + 1;
        if (this.id < id && p.tries <= 3) this.offer(p, id, true);
      }
      this.io.change();
    };
    return p;
  }
  attach(p) {
    const tr = p.pc.getTransceivers();
    const a = tr.find(t => t.receiver.track.kind === 'audio'), v = tr.find(t => t.receiver.track.kind === 'video');
    if (a) { a.direction = 'sendrecv'; a.sender.replaceTrack(this.track('audio')); }
    if (v) { v.direction = 'sendrecv'; v.sender.replaceTrack(this.track('video')); p.vs = v.sender; }
    p.pc.addEventListener('connectionstatechange', () => p.pc.connectionState === 'connected' && this.cap(p));
  }
  cap(p) {                          // faces are small: leave the bandwidth to the movie
    const s = p.vs, q = s?.getParameters(); if (!q?.encodings?.length) return;
    q.encodings[0].maxBitrate = 300000; q.encodings[0].maxFramerate = 15; s.setParameters(q).catch(() => {});
  }
  async offer(p, id, restart) {
    try {
      if (!p.pc.getTransceivers().length) { p.pc.addTransceiver('audio'); p.pc.addTransceiver('video'); this.attach(p); }
      await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart: !!restart }));
      this.io.signal({ d: p.pc.localDescription.toJSON(), r: !!restart }, id);
    } catch (e) { console.warn('offer', e); }
  }
  async signal(d, id) {
    if (!this.on) return;
    let p = this.pcs.get(id);
    try {
      if (d.d) {
        if (d.d.type === 'offer') {
          if (this.id < id) return;
          if (!p || !d.r) p = this.make(id);
          await p.pc.setRemoteDescription(d.d); this.attach(p);
          await p.pc.setLocalDescription(await p.pc.createAnswer());
          this.io.signal({ d: p.pc.localDescription.toJSON() }, id);
        } else if (p) await p.pc.setRemoteDescription(d.d);
        for (const c of p?.queue.splice(0) || []) await p.pc.addIceCandidate(c);
      } else if (d.c && p) p.pc.remoteDescription ? await p.pc.addIceCandidate(d.c) : p.queue.push(d.c);
    } catch (e) { console.warn('signal', e); }
  }
  drop(id) { const p = this.pcs.get(id); if (p) { this.pcs.delete(id); p.pc.onconnectionstatechange = null; p.pc.close(); } }
  async loudest() {                 // how loudly friends are speaking, 0..1
    let m = 0;
    for (const { pc } of this.pcs.values()) for (const r of pc.getReceivers())
      if (r.track.kind === 'audio') for (const s of r.getSynchronizationSources()) m = Math.max(m, s.audioLevel || 0);
    return m;
  }
}
