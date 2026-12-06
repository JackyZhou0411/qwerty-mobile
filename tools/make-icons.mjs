// 產生 PWA 圖示（不依賴外部套件）。用法：node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'icons'), { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

// 圖案：深色底、一個 Q 形圓環加上打字游標。scale 控制圖案佔比（maskable 要留安全邊）
function draw(size, scale) {
  const bg = [24, 30, 46], ring = [129, 140, 248], cur = [250, 204, 21];
  const px = Buffer.alloc(size * (size * 4 + 1));
  const S = 4; // 超取樣抗鋸齒
  for (let y = 0; y < size; y++) {
    px[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const u = (((x + (sx + 0.5) / S) / size) - 0.5) / scale;
        const v = (((y + (sy + 0.5) / S) / size) - 0.5) / scale;
        let c = bg;
        const dx = u + 0.09, dy = v;
        const d = Math.hypot(dx, dy);
        if (d > 0.2 && d < 0.3) c = ring;
        // Q 的尾巴
        const t = (dx - 0.1) * 0.7071 + (dy - 0.1) * 0.7071;
        const n = Math.abs(-(dx - 0.1) * 0.7071 + (dy - 0.1) * 0.7071);
        if (t > 0 && t < 0.26 && n < 0.05) c = ring;
        // 游標
        if (u > 0.3 && u < 0.37 && v > -0.3 && v < 0.3) c = cur;
        r += c[0]; g += c[1]; b += c[2];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      px[o] = r / (S * S); px[o + 1] = g / (S * S); px[o + 2] = b / (S * S); px[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(join(root, 'icons', 'icon-192.png'), draw(192, 1));
writeFileSync(join(root, 'icons', 'icon-512.png'), draw(512, 1));
writeFileSync(join(root, 'icons', 'icon-maskable-512.png'), draw(512, 0.72));
console.log('icons written');
