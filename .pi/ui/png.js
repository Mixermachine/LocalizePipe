/**
 * Minimal PNG codec — no dependencies.
 *
 * Why hand-rolled: the UI previews live in build/tmp and the repo has no image library, but the
 * tooling needs to crop, diff and measure them. `zlib` gives us the compression; PNG's chunk format
 * and filters are small enough to implement properly.
 *
 * Supported: 8-bit greyscale / RGB / RGBA / grey+alpha, non-interlaced. That covers everything
 * ImageIO writes for our previews. Anything else throws rather than guessing.
 */
const fs = require('fs');
const zlib = require('zlib');

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Returns { width, height, data } where data is RGBA, 4 bytes per pixel. */
function decode(file) {
  const buffer = fs.readFileSync(file);
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error(`${file}: not a PNG`);

  let offset = 8;
  let header = null;
  const dataChunks = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        bitDepth: body[8],
        colorType: body[9],
        interlace: body[12],
      };
    } else if (type === 'IDAT') {
      dataChunks.push(body);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (!header) throw new Error(`${file}: missing IHDR`);
  if (header.bitDepth !== 8) throw new Error(`${file}: only 8-bit PNGs are supported`);
  if (header.interlace !== 0) throw new Error(`${file}: interlaced PNGs are not supported`);

  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colorType];
  if (!channels) throw new Error(`${file}: unsupported colour type ${header.colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(dataChunks));
  const { width, height } = header;
  const stride = width * channels;
  const pixels = Buffer.alloc(height * stride);

  let position = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[position++];
    const rowStart = y * stride;
    const previousStart = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[position++];
      const left = x >= channels ? pixels[rowStart + x - channels] : 0;
      const up = y > 0 ? pixels[previousStart + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[previousStart + x - channels] : 0;
      let result;
      switch (filter) {
        case 0: result = value; break;
        case 1: result = value + left; break;
        case 2: result = value + up; break;
        case 3: result = value + ((left + up) >> 1); break;
        case 4: result = value + paeth(left, up, upLeft); break;
        default: throw new Error(`${file}: unknown filter ${filter}`);
      }
      pixels[rowStart + x] = result & 0xff;
    }
  }

  // Expand to RGBA so every consumer has one shape to reason about.
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++) {
    const s = i * channels;
    if (channels === 4) {
      data[p++] = pixels[s]; data[p++] = pixels[s + 1]; data[p++] = pixels[s + 2]; data[p++] = pixels[s + 3];
    } else if (channels === 3) {
      data[p++] = pixels[s]; data[p++] = pixels[s + 1]; data[p++] = pixels[s + 2]; data[p++] = 255;
    } else if (channels === 2) {
      data[p++] = pixels[s]; data[p++] = pixels[s]; data[p++] = pixels[s]; data[p++] = pixels[s + 1];
    } else {
      data[p++] = pixels[s]; data[p++] = pixels[s]; data[p++] = pixels[s]; data[p++] = 255;
    }
  }
  return { width, height, data };
}

function chunk(type, body) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const typeAndBody = Buffer.concat([Buffer.from(type, 'ascii'), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndBody));
  return Buffer.concat([length, typeAndBody, crc]);
}

/** Writes RGBA data as a PNG (colour type 6). */
function encode(file, width, height, data) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  fs.writeFileSync(
    file,
    Buffer.concat([
      SIGNATURE,
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

/** Nearest-neighbour scale, so pixel edges stay sharp when zooming into small text. */
function scale(image, factor) {
  const { width, height, data } = image;
  const outWidth = Math.round(width * factor);
  const outHeight = Math.round(height * factor);
  const out = Buffer.alloc(outWidth * outHeight * 4);
  for (let y = 0; y < outHeight; y++) {
    const sourceY = Math.min(height - 1, Math.floor(y / factor));
    for (let x = 0; x < outWidth; x++) {
      const sourceX = Math.min(width - 1, Math.floor(x / factor));
      const s = (sourceY * width + sourceX) * 4;
      const d = (y * outWidth + x) * 4;
      out[d] = data[s]; out[d + 1] = data[s + 1]; out[d + 2] = data[s + 2]; out[d + 3] = data[s + 3];
    }
  }
  return { width: outWidth, height: outHeight, data: out };
}

function crop(image, x, y, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) {
    const sourceStart = ((y + row) * image.width + x) * 4;
    image.data.copy(out, row * w * 4, sourceStart, sourceStart + w * 4);
  }
  return { width: w, height: h, data: out };
}

module.exports = { decode, encode, scale, crop };
