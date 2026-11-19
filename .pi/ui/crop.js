#!/usr/bin/env node
/**
 * ui-crop.js — crop and zoom so small text becomes readable.
 *
 * The model-plan tree is 20px rows and 11px text; at full panel width it is legible but fiddly. A
 * 3x nearest-neighbour crop of one band is the difference between "looks fine" and "that label is
 * clipped".
 *
 * Usage: node .pi/ui/crop.js <in.png> <x> <y> <w> <h> [scale=1] [out.png]
 */
const path = require('path');
const png = require('./png');

const [file, xArg, yArg, wArg, hArg, scaleArg, outArg] = process.argv.slice(2);
if (!file || xArg === undefined || yArg === undefined || wArg === undefined || hArg === undefined) {
  console.error('usage: node .pi/ui/crop.js <in.png> <x> <y> <w> <h> [scale=1] [out.png]');
  process.exit(2);
}

const image = png.decode(file);
const x = Math.max(0, Number(xArg));
const y = Math.max(0, Number(yArg));
const w = Math.min(image.width - x, Number(wArg));
const h = Math.min(image.height - y, Number(hArg));
const scale = Number(scaleArg || 1);

if (!(w > 0 && h > 0)) {
  console.error(`empty crop: ${w}x${h} from ${image.width}x${image.height}`);
  process.exit(2);
}

let result = png.crop(image, x, y, w, h);
if (scale !== 1) result = png.scale(result, scale);

const out = outArg || file.replace(/\.png$/i, '') + `.crop${scale !== 1 ? '@' + scale + 'x' : ''}.png`;
png.encode(out, result.width, result.height, result.data);
console.log(`${out}  ${result.width}x${result.height}  (from ${x},${y} ${w}x${h} of ${path.basename(file)})`);
