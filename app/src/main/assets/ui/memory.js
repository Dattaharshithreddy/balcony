// Movie memories: counts reactions while watching, then draws a ticket to keep. Everything stays on this phone until it is shared.
export class Memory {
  constructor(title, names, music) { Object.assign(this, { title, music, names: new Set(names), since: Date.now(), reacts: [], lines: [], pick: 0 }); }
  react(e, at) { this.reacts.push({ e, at, w: Date.now() }); for (const l of this.lines) if (Date.now() - l.w < 12000) l.score++; }
  line(n, x, at) { if (x.length <= 90) { this.lines.push({ n, x, at, w: Date.now(), score: /😂|🤣|haha|lol|😱|❤/i.test(x) ? 1 : 0 }); if (this.lines.length > 80) this.lines.shift(); } }
  top() { const c = {}; for (const r of this.reacts) c[r.e] = (c[r.e] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4); }
  choices() { return [...this.lines].sort((a, b) => b.score - a.score || a.w - b.w).slice(0, 12).concat(null); }     // null = no line
  loudest(dur) { const t = this.reacts.filter(r => r.at != null).map(r => r.at).sort((a, b) => a - b); let best = null; for (const a of t) { const n = t.filter(x => x >= a && x < a + 30).length; if (n >= 3 && (!best || n > best.n)) best = { t: a, n }; } return best; }
}
const wrap = (g, text, w, max) => {
  const out = []; let line = '';
  for (const word of text.split(/\s+/)) { const t = line ? line + ' ' + word : word; if (g.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; }
  if (line) out.push(line);
  if (out.length > max) { out.length = max; let l = out[max - 1]; while (l && g.measureText(l + '…').width > w) l = l.slice(0, -1); out[max - 1] = l + '…'; }
  return out.map(l => { while (g.measureText(l).width > w && l.length > 2) l = l.slice(0, -2) + '…'; return l; });
};
export async function drawCard(cv, m, { dur, color, mmss, ids }) {
  await Promise.all([document.fonts.load('700 60px Anek', 'Aa'), document.fonts.load('700 60px Anek', 'అ')]).catch(() => {});
  const W = cv.width = 1080, H = cv.height = 1920, g = cv.getContext('2d'), F = (w, s) => { g.font = `${w} ${s}px Anek, sans-serif`; };
  g.fillStyle = '#0a0d18'; g.fillRect(0, 0, W, H);
  let r = g.createRadialGradient(W / 2, 420, 40, W / 2, 420, 900); r.addColorStop(0, '#5b43e0'); r.addColorStop(.5, '#241f6b'); r.addColorStop(1, '#0a0d1800'); g.fillStyle = r; g.fillRect(0, 0, W, H);
  // ticket shape with a notch on each side
  const x = 90, y = 210, w = 900, h = 1430, cut = y + 1010, R = 44;
  g.save(); g.shadowColor = '#0009'; g.shadowBlur = 60; g.shadowOffsetY = 24;
  g.beginPath(); g.moveTo(x + R, y); g.arcTo(x + w, y, x + w, y + h, R); g.lineTo(x + w, cut - 36); g.arc(x + w, cut, 36, -Math.PI / 2, Math.PI / 2, true); g.lineTo(x + w, y + h - R); g.arcTo(x + w, y + h, x, y + h, R); g.arcTo(x, y + h, x, y, R); g.lineTo(x, cut + 36); g.arc(x, cut, 36, Math.PI / 2, -Math.PI / 2, true); g.lineTo(x, y + R); g.arcTo(x, y, x + w, y, R); g.closePath();
  g.fillStyle = '#f7f5ff'; g.fill(); g.restore(); g.save(); g.clip();
  const top = g.createLinearGradient(x, y, x + w, y + 300); top.addColorStop(0, '#1f6fff'); top.addColorStop(.55, '#7a3ff2'); top.addColorStop(1, '#d9318f'); g.fillStyle = top; g.fillRect(x, y, w, 420);
  g.restore();
  const L = x + 64, IW = w - 128; g.textBaseline = 'alphabetic';
  F(750, 78); const tl_ = wrap(g, m.title.split(/\s[|]\s/)[0], IW, 3).length; g.fillStyle = '#ffffffd0'; F(550, 36); g.fillText(m.music ? 'We listened to' : 'We watched', L, y + 372 - tl_ * 84 + 4);
  g.fillStyle = '#fff'; F(750, 78); const tl = wrap(g, m.title.split(/\s[|]\s/)[0], IW, 3); tl.forEach((l, i) => g.fillText(l, L, y + 372 - (tl.length - 1 - i) * 84));
  // people
  let px = L, py = y + 500; F(700, 40);
  const names = [...m.names].slice(0, 5); names.forEach((n, i) => { g.beginPath(); g.arc(px + 48, py, 48, 0, 7); g.fillStyle = ids[n] || color(n); g.fill(); g.lineWidth = 7; g.strokeStyle = '#f7f5ff'; g.stroke(); g.fillStyle = '#fff'; F(700, 44); g.textAlign = 'center'; g.fillText([...n][0].toUpperCase(), px + 48, py + 16); g.textAlign = 'left'; px += 78; });
  g.fillStyle = '#171a2e'; F(700, 50); const nl = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]; wrap(g, nl, IW, 1).forEach(l => g.fillText(l, L, y + 625));
  const d = new Date(m.since); g.fillStyle = '#5d6280'; F(480, 38);
  g.fillText(d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), L, y + 682);
  // the line worth keeping
  const line = m.choices()[m.pick] || null; let cy = y + 790;
  if (line) { g.fillStyle = '#171a2e'; F(620, 52); const q = wrap(g, '“' + line.x + '”', IW, 2); q.forEach((l, i) => g.fillText(l, L, cy + i * 60)); g.fillStyle = '#5d6280'; F(480, 36); g.fillText(line.n + (line.at != null ? ', ' + mmss(line.at) + ' in' : ''), L, cy + q.length * 60 - 4); }
  else { g.fillStyle = '#5d6280'; F(480, 42); wrap(g, 'Different places, same scene, same second.', IW, 2).forEach((l, i) => g.fillText(l, L, cy + i * 52)); }
  g.setLineDash([14, 14]); g.lineWidth = 4; g.strokeStyle = '#c9c6e4'; g.beginPath(); g.moveTo(x + 56, cut); g.lineTo(x + w - 56, cut); g.stroke(); g.setLineDash([]);
  // reactions
  const t = m.top(); let ry = cut + 130;
  if (t.length) { let ex = L; for (const [e, n] of t) { F(500, 74); g.fillStyle = '#000'; g.fillText(e, ex, ry); const ew = g.measureText(e).width; g.fillStyle = '#171a2e'; F(700, 46); g.fillText(n, ex + ew + 12, ry - 8); ex += ew + 44 + g.measureText(String(n)).width + 26; } }
  else { g.fillStyle = '#171a2e'; F(600, 46); g.fillText('Too good to look away', L, ry - 10); }
  // when we reacted, along the movie
  const at = m.reacts.filter(q => q.at != null && dur > 0), by = cut + 300, n = 46, bw = IW / n, bins = Array(n).fill(0); at.forEach(q => bins[Math.min(n - 1, Math.floor(q.at / dur * n))]++); const mx = Math.max(1, ...bins);
  bins.forEach((b, i) => { const bh = 8 + b / mx * 92; g.fillStyle = b ? (b === mx ? '#d9318f' : '#7a3ff2') : '#d6d3ee'; g.fillRect(L + i * bw, by - bh, bw - 6, bh); });
  const lo = m.loudest(); g.fillStyle = '#5d6280'; F(480, 34); g.fillText(lo ? 'Loudest moment: ' + mmss(lo.t) : 'Start to end', L, by + 52); if (dur > 0) { g.textAlign = 'right'; g.fillText(mmss(dur), L + IW, by + 52); g.textAlign = 'left'; }
  g.fillStyle = '#fff'; F(750, 60); g.textAlign = 'center'; g.fillText('Balcony', W / 2, H - 150); g.fillStyle = '#b9bfe0'; F(450, 34); g.fillText('Watch movies with your favourite people', W / 2, H - 98); g.textAlign = 'left';
}
