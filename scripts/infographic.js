// Text-first pin layouts (2026-12-05, owner-approved). Benchmarks 2026-11-11..11-27: the top search pins in our
// topics are diagrams and lists (saves median 420-1,816 vs 24.5 for photo pins), and this account's own
// impressions come almost entirely from the few infographic pins. So the daily plan rotates these layouts
// instead of repeating one photo template. Every word on the card must come from the linked guide (A writes it).
//
// A pin opts in with "layout": one of LAYOUTS below, plus the fields that layout reads:
//   eyebrow  small label above the headline (optional)
//   head     headline (required by check.js for every pin)
//   sub      one line under the headline
//   items    [[label, text], ...]   steps / checklist / tip / avoid / reference / photolist (text may be "")
//   cols     ["Left", "Right"] and rows [[label, left, right], ...]   compare
//   items    ["label", ...]         grid (2-3 words each)
//   kicker   footer call to action; brand footer name
// "photolist" also uses the hero photo (top 36%); the others are text-only and need no photo.
const LAYOUTS = ['steps', 'checklist', 'tip', 'avoid', 'reference', 'compare', 'grid', 'photolist'];
const NEEDS_PHOTO = new Set(['photolist']);

// One colour set per site so each brand stays recognisable while the shapes change.
const THEMES = {
  craft:   { band: '#2D2140', accent: '#E58A5C', soft: '#EDE4F7', chip: '#6B4FA0', ink: '#211B2B', cream: '#FBF7F0' },
  budget:  { band: '#1F3A36', accent: '#D9A441', soft: '#E3F0EC', chip: '#2F6B5F', ink: '#1C2826', cream: '#FBF7F0' },
  routine: { band: '#3A2A22', accent: '#C9805B', soft: '#F3E7DF', chip: '#8A5A44', ink: '#2A211C', cream: '#FBF7F0' },
};

function wrap(x, text, max) {
  const words = String(text).split(/\s+/).filter(Boolean); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
function fit(x, text, font, max, maxLines, start, min) {
  for (let s = start; s >= min; s -= 2) { x.font = font(s); const l = wrap(x, text, max); if (l.length <= maxLines) return { size: s, lines: l }; }
  x.font = font(min); return { size: min, lines: wrap(x, text, max) };
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }

// Dark headline band. Returns the y where the body starts.
function header(x, pin, T, W, top = 0) {
  const pad = 64; let y = top + 92;
  x.textAlign = 'left';
  x.fillStyle = T.accent; x.fillRect(pad, top + 58, 56, 6);
  if (pin.eyebrow) { x.font = '700 36px Inter'; x.fillStyle = T.accent; y += 10; x.fillText(String(pin.eyebrow).toUpperCase(), pad, y + 26); y += 54; }
  const h = fit(x, String(pin.head).toUpperCase(), s => `900 ${s}px Montserrat`, W - pad * 2, 3, 104, 58);
  x.fillStyle = '#FFF8EE';
  for (const l of h.lines) { y += h.size * 0.95; x.font = `900 ${h.size}px Montserrat`; x.fillText(l, pad, y); y += h.size * 0.1; }
  if (pin.sub) { const s = fit(x, pin.sub, z => `500 ${z}px Inter`, W - pad * 2, 2, 40, 30); x.fillStyle = 'rgba(255,248,238,0.86)'; for (const l of s.lines) { y += s.size * 1.35; x.font = `500 ${s.size}px Inter`; x.fillText(l, pad, y); } }
  y += 52;
  // draw band behind (caller paints band first via measure pass)
  return y;
}
function paintHeader(x, pin, T, W, top = 0) {
  // measure pass on a throwaway state, then paint band, then real pass
  x.save(); x.globalAlpha = 0; const end = header(x, pin, T, W, top); x.restore();
  x.fillStyle = T.band; x.fillRect(0, top, W, end - top);
  header(x, pin, T, W, top);
  return end;
}
function footer(x, pin, T, W, H) {
  const y = H - 118;
  x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 2; x.beginPath(); x.moveTo(64, y); x.lineTo(W - 64, y); x.stroke();
  x.textAlign = 'left'; x.font = '700 30px Inter'; x.fillStyle = T.ink; x.fillText(pin.brand || 'Budget Small-Space Living', 64, H - 56);
  x.textAlign = 'right'; x.font = '700 30px Inter'; x.fillStyle = T.chip; x.fillText(`${pin.kicker} →`, W - 64, H - 56);
  x.textAlign = 'left';
}

// Generic row list used by steps / checklist / tip / avoid / reference / photolist.
function rows(x, pin, T, W, top, bottom, mark) {
  const items = pin.items || []; const n = items.length; if (!n) return;
  const pad = 64, gap = 18, rowH = (bottom - top - gap * (n - 1)) / n;
  const tx = pad + (mark === 'bar' ? 40 : 118), tw = W - tx - pad - 10;
  items.forEach((it, i) => {
    const [label, text] = Array.isArray(it) ? it : [it, ''];
    const Y = top + i * (rowH + gap), cy = Y + rowH / 2;
    const last = mark === 'tip' && i === n - 1;
    x.fillStyle = last ? T.soft : (i % 2 ? T.cream : '#FFFFFF'); rr(x, pad - 16, Y, W - (pad - 16) * 2, rowH, 22); x.fill();
    const L = fit(x, String(label), s => `900 ${s}px Montserrat`, tw, 2, 46, 30);
    const D = text ? fit(x, String(text), s => `500 ${s}px Inter`, tw, 3, 34, 24) : { size: 0, lines: [] };
    const bh = L.lines.length * L.size * 1.08 + (D.lines.length ? 12 + D.lines.length * D.size * 1.28 : 0);
    // marker
    if (mark === 'num' || mark === 'tip') { const r = Math.min(38, Math.floor(rowH * 0.32)), fs = Math.round(r * 40 / 38); x.fillStyle = T.chip; x.beginPath(); x.arc(pad + 46, cy, r, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = `900 ${fs}px Montserrat`; x.textAlign = 'center'; x.fillText(String(i + 1).padStart(2, '0'), pad + 46, cy + fs * 0.35); }
    if (mark === 'check') { x.strokeStyle = T.chip; x.lineWidth = 6; rr(x, pad + 12, cy - 34, 68, 68, 14); x.stroke(); x.beginPath(); x.moveTo(pad + 28, cy); x.lineTo(pad + 42, cy + 16); x.lineTo(pad + 66, cy - 16); x.stroke(); }
    if (mark === 'x') { x.fillStyle = T.accent; x.beginPath(); x.arc(pad + 46, cy, 38, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 8; x.beginPath(); x.moveTo(pad + 32, cy - 14); x.lineTo(pad + 60, cy + 14); x.moveTo(pad + 60, cy - 14); x.lineTo(pad + 32, cy + 14); x.stroke(); }
    if (mark === 'bar') { x.fillStyle = i % 2 ? T.chip : T.accent; x.fillRect(pad, cy - bh / 2, 10, bh); }
    x.textAlign = 'left'; let ty = cy - bh / 2 + L.size * 0.84;
    x.fillStyle = mark === 'bar' ? (i % 2 ? T.chip : T.accent) : T.ink;
    for (const l of L.lines) { x.font = `900 ${L.size}px Montserrat`; x.fillText(l, tx, ty); ty += L.size * 1.08; }
    if (D.lines.length) { ty += 12 - L.size * 0.08 + D.size * 0.16; x.fillStyle = '#3D3A44'; for (const l of D.lines) { x.font = `500 ${D.size}px Inter`; x.fillText(l, tx, ty); ty += D.size * 1.28; } }
  });
}

function compare(x, pin, T, W, top, bottom) {
  const pad = 64, [A, B] = pin.cols || ['A', 'B'], R = pin.rows || [];
  const colW = (W - pad * 2 - 20) / 2; const hh = 86;
  [[A, T.chip], [B, T.accent]].forEach(([t, c], k) => { x.fillStyle = c; x.fillRect(pad + k * (colW + 20), top, colW, hh); x.fillStyle = '#fff'; x.textAlign = 'center'; const f = fit(x, String(t).toUpperCase(), s => `900 ${s}px Montserrat`, colW - 30, 1, 44, 28); x.font = `900 ${f.size}px Montserrat`; x.fillText(f.lines[0], pad + k * (colW + 20) + colW / 2, top + hh / 2 + f.size * 0.35); });
  const n = R.length; if (!n) return; const y0 = top + hh + 24, rowH = (bottom - y0) / n;
  R.forEach(([label, a, b], i) => {
    const Y = y0 + i * rowH;
    x.fillStyle = T.soft; x.fillRect(pad, Y, W - pad * 2, 48); x.fillStyle = T.ink; x.textAlign = 'left'; x.font = '700 30px Inter'; x.fillText(label, pad + 16, Y + 34);
    [a, b].forEach((v, k) => { const f = fit(x, String(v), s => `500 ${s}px Inter`, colW - 40, 3, 36, 26); let ty = Y + 48 + 22 + f.size; x.fillStyle = '#2E2B33'; for (const l of f.lines) { x.font = `500 ${f.size}px Inter`; x.fillText(l, pad + 16 + k * (colW + 20), ty); ty += f.size * 1.25; } });
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 2; x.beginPath(); x.moveTo(pad + colW + 10, Y + 62); x.lineTo(pad + colW + 10, Y + rowH - 14); x.stroke();
  });
}

function grid(x, pin, T, W, top, bottom) {
  const items = (pin.items || []).map(i => Array.isArray(i) ? i[0] : i); const n = items.length; if (!n) return;
  const cols = n <= 4 ? 2 : 2, rowsN = Math.ceil(n / cols), pad = 64, gap = 24;
  const cw = (W - pad * 2 - gap * (cols - 1)) / cols, ch = (bottom - top - gap * (rowsN - 1)) / rowsN;
  items.forEach((t, i) => {
    const c = i % cols, r = Math.floor(i / cols), X = pad + c * (cw + gap), Y = top + r * (ch + gap);
    x.fillStyle = (r + c) % 2 ? T.soft : '#FFFFFF'; rr(x, X, Y, cw, ch, 26); x.fill();
    x.strokeStyle = 'rgba(0,0,0,0.08)'; x.lineWidth = 2; rr(x, X, Y, cw, ch, 26); x.stroke();
    x.fillStyle = T.chip; x.beginPath(); x.arc(X + cw / 2, Y + ch * 0.36, Math.min(cw, ch) * 0.16, 0, 7); x.fill();
    x.fillStyle = '#fff'; x.font = '900 46px Montserrat'; x.textAlign = 'center'; x.fillText(String(i + 1), X + cw / 2, Y + ch * 0.36 + 16);
    const f = fit(x, String(t), s => `900 ${s}px Montserrat`, cw - 48, 2, 40, 26); let ty = Y + ch * 0.66;
    x.fillStyle = T.ink; for (const l of f.lines) { x.font = `900 ${f.size}px Montserrat`; x.fillText(l, X + cw / 2, ty); ty += f.size * 1.1; }
  });
  x.textAlign = 'left';
}

// Draw a text-first pin. img (hero) is only used by "photolist".
// Each layout also gets its own band/marker colour so a day of six pins never looks like one template.
const LAYOUT_TONE = {
  steps: ['#2D2140', '#6B4FA0'], checklist: ['#173F45', '#2B7A78'], tip: ['#4A1F3D', '#A2457C'], avoid: ['#4B2418', '#C0563A'],
  reference: ['#1C2E4A', '#3D6AA8'], compare: ['#1F3A2E', '#3E7B5A'], grid: ['#5A2E1E', '#B4683E'], photolist: ['#1F3A36', '#2F6B5F'],
};
function renderInfo(pin, x, W, H, img) {
  const base = THEMES[pin.site] || THEMES.budget, tone = LAYOUT_TONE[pin.layout];
  const T = tone ? { ...base, band: tone[0], chip: tone[1] } : base;
  x.fillStyle = T.cream; x.fillRect(0, 0, W, H);
  let top = 0;
  if (pin.layout === 'photolist' && img) {
    const ph = Math.round(H * 0.36); const s = Math.max(W / img.width, ph / img.height), dw = img.width * s, dh = img.height * s;
    const cropX = typeof pin.cropX === 'number' ? pin.cropX : 0.5;
    x.drawImage(img, (W - dw) * cropX, (ph - dh) / 2, dw, dh); top = ph;
  }
  const bodyTop = paintHeader(x, pin, T, W, top) + 36, bodyBottom = H - 150;
  const L = pin.layout;
  if (L === 'compare') compare(x, pin, T, W, bodyTop, bodyBottom);
  else if (L === 'grid') grid(x, pin, T, W, bodyTop, bodyBottom);
  else rows(x, pin, T, W, bodyTop, bodyBottom, { steps: 'num', photolist: 'num', checklist: 'check', tip: 'tip', avoid: 'x', reference: 'bar' }[L]);
  footer(x, pin, T, W, H);
}

module.exports = { LAYOUTS, NEEDS_PHOTO, renderInfo };
