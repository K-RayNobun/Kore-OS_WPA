const zlib = require('zlib');
const fs = require('fs');

function crc32(buf) {
  let c, table = crc32.table;
  if (!table) {
    table = crc32.table = [];
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makePng(size) {
  const bg = [11, 11, 15, 255];
  const ring = [124, 58, 237, 255];
  const core = [17, 17, 23, 255];
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) / 2, cy = (size - 1) / 2;
  const rOuter = size * 0.40;
  const rInner = size * 0.18;
  for (let y = 0; y < size; y++) {
    let pos = y * (size * 4 + 1);
    raw[pos++] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let col = bg;
      if (dist <= rOuter && dist >= rInner) col = ring;
      else if (dist < rInner) col = core;
      raw[pos++] = col[0]; raw[pos++] = col[1]; raw[pos++] = col[2]; raw[pos++] = col[3];
    }
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.writeFileSync('public/icon-192.png', makePng(192));
fs.writeFileSync('public/icon-512.png', makePng(512));
console.log('icons written');
