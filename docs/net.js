// Room transport: end-to-end encrypted messages over public MQTT relays.
// The room code never leaves the phone: it is stretched into the AES key and the topic name.
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const enc = new TextEncoder(), dec = new TextDecoder();
export const rid = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => ALPHA[b % 32]).join('');
export const newCode = () => rid(8);
export const pretty = c => c.slice(0, 4) + '-' + c.slice(4);
export function parseCode(text) {
  const t = String(text || '').toUpperCase();
  const m = t.match(/\b([A-HJ-NP-Z2-9]{4})-([A-HJ-NP-Z2-9]{4})\b/) || t.trim().match(/^([A-HJ-NP-Z2-9]{4})[\s-]?([A-HJ-NP-Z2-9]{4})$/);
  return m ? m[1] + m[2] : null;
}
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

export class Net {
  constructor(code, id, brokers = BROKERS) {
    Object.assign(this, { code, id, brokers, h: {}, seen: new Set(), clients: [], up: 0 });
  }
  on(type, fn) { this.h[type] = fn; return this; }
  async start() {
    const base = await crypto.subtle.importKey('raw', enc.encode(this.code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('balcony/v1'), iterations: 250000 }, base, 384));
    this.key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    this.topic = 'balcony1/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('');
    if (this.closed) return;
    for (const url of this.brokers) {
      const c = mqtt.connect(url, { clientId: 'bal' + rid(12), clean: true, keepalive: 30, reconnectPeriod: 2500, connectTimeout: 9000 });
      let live = false;
      const set = v => { if (v !== live) { live = v; this.up += v ? 1 : -1; this.h.link?.(this.up); } };
      c.on('connect', () => c.subscribe(this.topic, e => { if (!e) set(true); }));
      c.on('close', () => set(false));
      c.on('error', () => {});
      c.on('message', (_, buf) => this.recv(buf));
      this.clients.push(c);
    }
  }
  async send(t, d = {}, to) {
    if (!this.key || this.closed) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = enc.encode(JSON.stringify({ i: rid(10), f: this.id, t, d, to }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, body));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    for (const c of this.clients) if (c.connected) c.publish(this.topic, out);
  }
  async recv(buf) {
    let m;
    try {
      const u = new Uint8Array(buf);
      m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12))));
    } catch { return; }              // not ours, or tampered with
    if (!m || typeof m.f !== 'string' || m.f === this.id || this.seen.has(m.i) || (m.to && m.to !== this.id)) return;
    this.seen.add(m.i);
    if (this.seen.size > 800) this.seen = new Set([...this.seen].slice(-300));
    this.h[m.t]?.(m.d || {}, m.f);
  }
  close() { this.closed = true; setTimeout(() => this.clients.forEach(c => c.end(true)), 250); }
}
