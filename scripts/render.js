// Compose 1024x1536 pin images ("A안" spec) from hero photos + plan JSON.
// Usage: node scripts/render.js [YYYY-MM-DD]   (defaults to the newest plan in pins/)
const { createCanvas, loadImage, registerFont } = require('canvas');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const info = require('./infographic');

registerFont(path.join(__dirname, '../fonts/Montserrat-Black.ttf'), { family: 'Montserrat', weight: '900' });
registerFont(path.join(__dirname, '../fonts/Inter-Medium.ttf'), { family: 'Inter', weight: '500' });
registerFont(path.join(__dirname, '../fonts/Inter-Bold.ttf'), { family: 'Inter', weight: '700' });

// Pin size. Default 1024x1536 (2:3). "size": "tall" renders 1000x1778 (9:16) - benchmark 2026-10-29:
// 56% of the top search pins in our topics were 9:16, and the fastest-growing small accounts post 9:16 only.
// Both layouts (default and "full") work at either size; the loop sets these per pin before rendering.
const SIZES = { std: [1024, 1536, 610], tall: [1000, 1778, 700] };
let W, H, PHOTO_TOP;
// Text-first layouts (scripts/infographic.js) default to 9:16 unless the pin says "size": "std".
function setSize(pin) { const tall = pin.size === 'tall' || (info.LAYOUTS.includes(pin.layout) && pin.size !== 'std'); [W, H, PHOTO_TOP] = SIZES[tall ? 'tall' : 'std']; }
setSize({});

// --- IPTC Gen-AI provenance -------------------------------------------------
// The hero photos are generated with Gemini and composited with our own typography,
// so every pin is "composite with trained algorithmic media" under the IPTC
// DigitalSourceType vocabulary. Pinterest reads this metadata to apply its Gen AI
// label; the pin description is NOT where that disclosure belongs.
const XMP = '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>'
  + '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
  + '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/">'
  + '<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>'
  + '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';

const CRC_TABLE = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// Insert the XMP packet as an iTXt chunk. The chunk MUST go before IDAT - placed
// after it the file is still valid but readers do not pick the metadata up.
// Nothing is re-encoded, so the pixels are bit-identical and the file grows ~490 bytes.
function withXmp(png) {
  if (png.includes(Buffer.from('XML:com.adobe.xmp', 'latin1'))) return png; // already tagged
  const body = Buffer.concat([
    Buffer.from('XML:com.adobe.xmp', 'latin1'),
    Buffer.from([0, 0, 0, 0, 0]), // null separator, compression flag, compression method, empty language, empty translated keyword
    Buffer.from(XMP, 'utf8'),
  ]);
  const type = Buffer.from('iTXt', 'latin1');
  const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([type, body])));
  const at = 8 + 25; // PNG signature (8) + IHDR chunk (4 length + 4 type + 13 data + 4 crc)
  return Buffer.concat([png.subarray(0, at), len, type, body, crc, png.subarray(at)]);
}
// ---------------------------------------------------------------------------

function latestPlanDate() {
  const files = fs.readdirSync('pins').filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  if (!files.length) throw new Error('no plan files in pins/');
  return files.pop().replace('.json', '');
}

function wrap(ctx, text, max) {
  const words = text.split(' ');
  const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

// pin.png pins the file name. Without it the name comes from the pin's position in the plan, so
// removing a pin from an already-rendered plan would shift every later pin onto another pin's image
// (2026-10-28). dispatch.js uses the same rule. Keep the two in sync.
function outputName(date, index, pin) {
  return `outputs/${date}/${pin.png || `${String(index + 1).padStart(2, '0')}-${pin.slug}.png`}`;
}

// Layout B ("full", 2026-09-23 experiment). The default layout gives the top 40% of the pin to a
// cream headline band, so the photo is a strip. The pins that actually earned distribution on this
// account (2026-08-29 batch, 93% of 30-day impressions) were full-bleed colour with the headline
// sitting on the art. This renders that shape from the same hero photo: photo covers the whole pin,
// a navy scrim carries the headline, a gold rule and the bottom ribbon stay for brand continuity.
// Pins opt in per pin with "layout": "full"; anything else renders the original layout unchanged.
async function renderFull(pin, img, c, x) {
  const cropX = typeof pin.cropX === 'number' ? pin.cropX : 0.5;
  const s = Math.max(W / img.width, H / img.height);
  const dw = img.width * s, dh = img.height * s;
  x.drawImage(img, (W - dw) * cropX, (H - dh) * 0.5, dw, dh);

  // top scrim: navy, opaque at the top so white type always clears the photo
  let g = x.createLinearGradient(0, 0, 0, 860);
  g.addColorStop(0, 'rgba(26,32,56,0.92)'); g.addColorStop(0.62, 'rgba(26,32,56,0.78)'); g.addColorStop(1, 'rgba(26,32,56,0)');
  x.fillStyle = g; x.fillRect(0, 0, W, 860);

  let size = 112, lines;
  x.textAlign = 'center';
  for (;;) {
    x.font = `900 ${size}px Montserrat`;
    lines = wrap(x, pin.head.toUpperCase(), 880);
    if (lines.length <= 3 || size <= 62) break;
    size -= 4;
  }
  const lh = size * 1.04;
  let y = 150 + size * 0.82;
  // last line in coral so the headline reads as designed type, not a caption
  lines.forEach((ln, i) => {
    x.fillStyle = (lines.length > 1 && i === lines.length - 1) ? '#F07A4B' : '#FFF8EE';
    x.fillText(ln, W / 2, y); y += lh;
  });

  const divY = y - lh + size * 0.30 + 40;
  x.strokeStyle = '#E8C46A'; x.lineWidth = 3; x.beginPath();
  x.moveTo(W / 2 - 170, divY); x.lineTo(W / 2 + 170, divY); x.stroke();

  x.font = 'italic 500 42px Inter'; x.fillStyle = 'rgba(255,248,238,0.92)';
  x.fillText(pin.sub, W / 2, divY + 74);

  // bottom ribbon
  x.fillStyle = 'rgba(26,32,56,0.94)'; x.fillRect(0, H - 150, W, 150);
  x.strokeStyle = '#E8C46A'; x.lineWidth = 2; x.beginPath();
  x.moveTo(0, H - 150); x.lineTo(W, H - 150); x.stroke();
  x.font = '700 36px Inter'; x.fillStyle = '#FFF8EE'; x.fillText(pin.kicker, W / 2, H - 88);
  x.font = '500 28px Inter'; x.fillStyle = '#E8C46A';
  x.fillText((pin.brand || 'Budget Small-Space Living').toUpperCase(), W / 2, H - 42);
}

async function renderPin(pin, heroPath) {
  const img = await loadImage(await sharp(heroPath).png().toBuffer()); // webp/jpg -> png for node-canvas
  const c = createCanvas(W, H);
  const x = c.getContext('2d');
  x.fillStyle = '#F6F1E8'; x.fillRect(0, 0, W, H);

  if (pin.layout === 'full') { await renderFull(pin, img, c, x); return withXmp(c.toBuffer('image/png')); }

  // photo: cover-crop into the lower band
  const ph = H - PHOTO_TOP;
  const s = Math.max(W / img.width, ph / img.height);
  const dw = img.width * s, dh = img.height * s;
  const cropX = typeof pin.cropX === 'number' ? pin.cropX : 0.5;
  x.drawImage(img, (W - dw) * cropX, PHOTO_TOP + (ph - dh) / 2, dw, dh);
  let g = x.createLinearGradient(0, PHOTO_TOP, 0, PHOTO_TOP + 90);
  g.addColorStop(0, 'rgba(246,241,232,1)'); g.addColorStop(1, 'rgba(246,241,232,0)');
  x.fillStyle = g; x.fillRect(0, PHOTO_TOP, W, 90);

  // headline
  let size = 108, lines;
  x.textAlign = 'center'; x.fillStyle = '#2B2B2B';
  for (;;) {
    x.font = `900 ${size}px Montserrat`;
    lines = wrap(x, pin.head.toUpperCase(), 850) // browser canvas kerning measures ~2% narrower; 850 keeps the same line breaks;
    if (lines.length <= 3 || size <= 60) break;
    size -= 4;
  }
  const lh = size * 1.02;
  let y = 96 + size * 0.82;
  for (const ln of lines) { x.fillText(ln, W / 2, y); y += lh; }
  const blockBottom = y - lh + size * 0.18;
  const divY = blockBottom + 46;

  // divider
  x.strokeStyle = '#C4A67E'; x.lineWidth = 2; x.beginPath();
  x.moveTo(W / 2 - 210, divY); x.lineTo(W / 2 - 16, divY);
  x.moveTo(W / 2 + 16, divY); x.lineTo(W / 2 + 210, divY); x.stroke();
  x.fillStyle = '#C4A67E'; x.beginPath(); x.arc(W / 2, divY, 4.5, 0, Math.PI * 2); x.fill();

  // subtitle
  x.font = '500 40px Inter'; x.fillStyle = '#4A4A4A';
  x.fillText(pin.sub, W / 2, divY + 92);

  // bottom band
  g = x.createLinearGradient(0, H - 190, 0, H);
  g.addColorStop(0, 'rgba(20,18,16,0)'); g.addColorStop(1, 'rgba(20,18,16,0.82)');
  x.fillStyle = g; x.fillRect(0, H - 190, W, 190);
  x.font = '700 34px Inter'; x.fillStyle = '#FFFFFF'; x.fillText(pin.kicker, W / 2, H - 84);
  x.font = '500 27px Inter'; x.fillStyle = 'rgba(255,255,255,0.72)';
  x.fillText(pin.brand || 'Budget Small-Space Living', W / 2, H - 40);

  return withXmp(c.toBuffer('image/png'));
}

(async () => {
  const date = process.argv[2] || latestPlanDate();
  const plan = JSON.parse(fs.readFileSync(`pins/${date}.json`, 'utf8'));
  fs.mkdirSync(`outputs/${date}`, { recursive: true });
  let made = 0, missing = [];
  for (const [i, pin] of plan.pins.entries()) {
    const out = outputName(date, i, pin);
    if (fs.existsSync(out)) continue;
    setSize(pin);
    if (pin.art) {
      // A finished image (infographic, gift list) made outside the template: resize to the pin size, no text added.
      const art = `art/${pin.art}`;
      if (!fs.existsSync(art)) { missing.push(art); continue; }
      fs.writeFileSync(out, withXmp(await sharp(art).resize(W, H, { fit: 'contain', background: '#FAF6EF' }).png().toBuffer()));
      made++; console.log('copied art', out); continue;
    }
    if (info.LAYOUTS.includes(pin.layout)) {
      let img = null;
      if (info.NEEDS_PHOTO.has(pin.layout)) {
        const hp = `hero/${pin.site}/${pin.hero || pin.slug}.webp`;
        if (!fs.existsSync(hp)) { missing.push(hp); continue; }
        img = await loadImage(await sharp(hp).png().toBuffer());
      }
      const c = createCanvas(W, H); info.renderInfo(pin, c.getContext('2d'), W, H, img);
      fs.writeFileSync(out, withXmp(c.toBuffer('image/png')));
      made++; console.log('rendered info', pin.layout, out); continue;
    }
    const hero = `hero/${pin.site}/${pin.hero || pin.slug}.webp`;
    if (!fs.existsSync(hero)) { missing.push(hero); continue; }
    fs.writeFileSync(out, await renderPin(pin, hero));
    made++;
    console.log('rendered', out);
  }
  console.log(`done: ${made} rendered`);
  if (missing.length) {
    console.error('MISSING HERO PHOTOS (pins skipped):\n  ' + missing.join('\n  '));
    process.exitCode = 2;
  }
})();
