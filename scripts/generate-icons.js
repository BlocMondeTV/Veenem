import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createPng(width, height, drawFn) {
  // Simple PNG encoder
  const rowSize = width * 4;
  const rawData = Buffer.alloc((rowSize + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (rowSize + 1);
    rawData[rowOffset] = 0; // Filter type: None
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const [r, g, b, a] = drawFn(x, y, width, height);
      rawData[pixelOffset] = r;
      rawData[pixelOffset + 1] = g;
      rawData[pixelOffset + 2] = b;
      rawData[pixelOffset + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(rawData);

  function crc32(buf) {
    let c = ~0;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return ~c >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // Bit depth: 8
  ihdr[9] = 6; // Color type: RGBA
  ihdr[10] = 0; // Compression
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // Interlace

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Draw BMT26 / Veenem Brand Icon with Burkina Faso Tricolor & 5-pointed Star
function isPointIn5Star(px, py, cx, cy, outerR, innerR) {
  const dx = px - cx;
  const dy = py - cy;
  let angle = Math.atan2(dy, dx) + Math.PI / 2;
  if (angle < 0) angle += 2 * Math.PI;

  const segment = (2 * Math.PI) / 5;
  const halfSegment = segment / 2;
  const relAngle = (angle % segment) - halfSegment;
  const dist = Math.sqrt(dx * dx + dy * dy);

  // Distance to star edge at relAngle
  // Line between (outerR, 0) and (innerR * cos(halfSegment), innerR * sin(halfSegment))
  const cosH = Math.cos(halfSegment);
  const sinH = Math.sin(halfSegment);
  const t = Math.abs(Math.sin(relAngle));
  const maxD = innerR + (outerR - innerR) * Math.max(0, 1 - (Math.abs(relAngle) / halfSegment));
  return dist <= maxD;
}

function drawMedoIcon(x, y, w, h, maskable = false) {
  const cx = w / 2;
  const cy = h / 2;
  const distCenter = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
  const maxR = w / 2;

  // Background
  const isTopHalf = y < cy;
  let bgR = isTopHalf ? 239 : 0;
  let bgG = isTopHalf ? 43 : 158;
  let bgB = isTopHalf ? 45 : 73; // Red: #EF2B2D, Green: #009E49

  if (!maskable && distCenter > maxR - 2) {
    return [0, 0, 0, 0]; // Rounded badge transparent for standard icon
  }

  // Draw Central Gold 5-pointed Star
  const outerR = w * 0.22;
  const innerR = w * 0.09;
  if (isPointIn5Star(x, y, cx, cy, outerR, innerR)) {
    return [252, 209, 22, 255]; // Burkina Gold #FCD116
  }

  // Border ring in Gold
  if (!maskable && distCenter > maxR - Math.max(4, w * 0.04) && distCenter <= maxR - 2) {
    return [252, 209, 22, 255];
  }

  return [bgR, bgG, bgB, 255];
}

const publicDir = path.resolve(process.cwd(), 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

// 192x192
const pwa192 = createPng(192, 192, (x, y, w, h) => drawMedoIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), pwa192);

// 512x512
const pwa512 = createPng(512, 512, (x, y, w, h) => drawMedoIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), pwa512);

// Maskable 512x512 (Safe zone with background extending to edges)
const pwaMaskable = createPng(512, 512, (x, y, w, h) => drawMedoIcon(x, y, w, h, true));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), pwaMaskable);

// Apple touch icon 180x180
const appleIcon = createPng(180, 180, (x, y, w, h) => drawMedoIcon(x, y, w, h, true));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), appleIcon);

// Favicon 64x64
const favicon = createPng(64, 64, (x, y, w, h) => drawMedoIcon(x, y, w, h, false));
fs.writeFileSync(path.join(publicDir, 'favicon.ico'), favicon);

console.log('Successfully generated PWA and Apple icons in /public!');
