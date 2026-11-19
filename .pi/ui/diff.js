#!/usr/bin/env node
/**
 * ui-diff.js — what changed between two renders?
 *
 * The reason this exists: a change like "pin the tree band to 170px" is easy to describe and hard to
 * confirm. Comparing before/after renders gives a changed-pixel count and the bounding box of the
 * change, which either matches what was intended or proves the change did nothing.
 *
 * Usage: node .pi/ui/diff.js <a.png> <b.png>
 */
const png = require('./png');

const [aArg, bArg] = process.argv.slice(2);
if (!aArg || !bArg) {
  console.error('usage: node .pi/ui/diff.js <a.png> <b.png>');
  process.exit(2);
}

const a = png.decode(aArg);
const b = png.decode(bArg);
if (a.width !== b.width || a.height !== b.height) {
  console.log(`size differs: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  process.exit(1);
}

let changed = 0, minX = a.width, maxX = -1, minY = a.height, maxY = -1;
const rows = new Set();
for (let y = 0; y < a.height; y++) {
  for (let x = 0; x < a.width; x++) {
    const p = (y * a.width + x) * 4;
    if (a.data[p] !== b.data[p] || a.data[p + 1] !== b.data[p + 1] ||
        a.data[p + 2] !== b.data[p + 2] || a.data[p + 3] !== b.data[p + 3]) {
      changed++;
      rows.add(y);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}

const total = a.width * a.height;
console.log(`changed pixels: ${changed} of ${total} (${(changed / total * 100).toFixed(2)}%)`);
if (changed > 0) {
  console.log(`changed bbox: ${maxX - minX + 1}x${maxY - minY + 1} at (${minX},${minY})`);
  console.log(`changed rows: ${rows.size} (${Math.min(...rows)}..${Math.max(...rows)})`);
} else {
  console.log('identical');
}
