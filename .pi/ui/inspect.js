#!/usr/bin/env node
/**
 * ui-inspect.js — what is actually in this render?
 *
 * Prints size, ink coverage, bounding box, edge clipping and a coarse profile of which rows carry
 * content. That profile is the cheap way to notice "the toolbar is missing" or "the tree band is one
 * row tall" without opening the image.
 *
 * Usage: node .pi/ui/inspect.js <png...>
 */
const { decode } = require('./png');

function analyse(file) {
  const image = decode(file);
  const { width, height, data } = image;

  // Background = the most common colour; everything else counts as ink.
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const background = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;

  const rows = new Array(height).fill(0);
  let ink = 0, minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      if (data[p + 3] === 0) continue;
      const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2];
      if (key === background) continue;
      ink++;
      rows[y]++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  // Row bands with content, collapsed to "first..last (count)" so tall gaps are visible.
  const bands = [];
  let start = -1;
  for (let y = 0; y <= height; y++) {
    const busy = y < height && rows[y] > 0;
    if (busy && start < 0) start = y;
    if (!busy && start >= 0) {
      bands.push(`${start}-${y - 1}`);
      start = -1;
    }
  }

  return {
    file, width, height,
    background: '#' + background.toString(16).padStart(6, '0'),
    distinctColours: counts.size,
    ink,
    inkRatio: +(ink / (width * height)).toFixed(3),
    bbox: `${maxX - minX + 1}x${maxY - minY + 1} at (${minX},${minY})`,
    clipsRight: maxX >= width - 1,
    clipsBottom: maxY >= height - 1,
    contentBands: bands.length,
    bands: bands.slice(0, 24).join(' '),
  };
}

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: node .pi/ui/inspect.js <png...>');
  process.exit(2);
}
for (const file of files) {
  const r = analyse(file);
  console.log(`${file}`);
  console.log(`  ${r.width}x${r.height}  bg=${r.background}  colours=${r.distinctColours}`);
  console.log(`  ink=${r.ink} (${(r.inkRatio * 100).toFixed(1)}%)  bbox=${r.bbox}`);
  console.log(`  clipping: right=${r.clipsRight} bottom=${r.clipsBottom}`);
  console.log(`  content bands (${r.contentBands}): ${r.bands}`);
}
