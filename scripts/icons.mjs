// Renders the extension icon (rounded gradient square with "form" bars) to public/icons/*.png.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const SIZES = [16, 32, 48, 64, 96, 128, 256, 512];
const SS = 4; // supersampling per axis

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const TEAL = hex('#14b8a6');
const INDIGO = hex('#6366f1');
const WHITE = [255, 255, 255];
const AMBER = hex('#fbbf24');

// Signed distance to a rounded rectangle centred at (cx, cy).
function roundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function bar(px, py, y, x0, x1) {
  const h = 0.05;
  return roundRect(px, py, (x0 + x1) / 2, y, (x1 - x0) / 2, h, h);
}

// Colour of the icon at a point in unit coordinates, or null when outside.
function sample(x, y) {
  if (roundRect(x, y, 0.5, 0.5, 0.46, 0.46, 0.2) > 0) return null;
  if (Math.hypot(x - 0.69, y - 0.67) < 0.075) return AMBER;
  if (bar(x, y, 0.33, 0.24, 0.76) < 0 || bar(x, y, 0.5, 0.24, 0.7) < 0 || bar(x, y, 0.67, 0.24, 0.54) < 0) return WHITE;
  const t = (x + y) / 2;
  return TEAL.map((c, i) => c + (INDIGO[i] - c) * t);
}

function render(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const o = py * (size * 4 + 1) + 1 + px * 4;
      if (a) {
        raw[o] = Math.round(r / a);
        raw[o + 1] = Math.round(g / a);
        raw[o + 2] = Math.round(b / a);
        raw[o + 3] = Math.round((a / (SS * SS)) * 255);
      }
    }
  }
  return raw;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(render(size))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
for (const size of SIZES) writeFileSync(`public/icons/${size}.png`, png(size));
console.log('icons written:', SIZES.join(', '));
