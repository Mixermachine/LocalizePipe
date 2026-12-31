#!/usr/bin/env node
/**
 * What counts as a complete translated cell, in one place.
 *
 * Two scripts ask this question — the one that writes rows and the one that stages them for judging — and when
 * they disagreed, a cell could be carried as complete and then refuse to stage, or stage with an empty answer
 * that the judge would grade as a real translation.
 */

const corpus = require('./corpus.js');

/** Rows that exist but carry no answer are not progress: they are a failed generation to retry. */
function isEmptyRow(row) {
  return !row || !String(row.normalized_translation || '').trim();
}

/**
 * @param {object} rows   index-keyed rows as stored on disk
 * @returns {{complete: boolean, why: string|null, count: number}}
 */
function cellShape(rows) {
  // Two on-disk shapes exist: an index-keyed object (steering rounds) and a bare array of 44 rows (the ms waves and
  // the legacy trees). Only the first could be staged, so a complete array-form cell was refused as "0/44 rows" and
  // could never be re-judged - which blocks settlement of exactly the cells that need a second draw.
  if (Array.isArray(rows)) {
    const asObject = {};
    rows.forEach((r, i) => { asObject[i] = r; });
    rows = asObject;
  }
  const indices = Object.keys(rows || {}).map(Number).sort((a, b) => a - b);
  if (indices.length !== corpus.length) {
    return { complete: false, why: `not row-complete (${indices.length}/${corpus.length} rows)`, count: indices.length };
  }
  for (let i = 0; i < corpus.length; i++) {
    if (indices[i] !== i) return { complete: false, why: `row ${i + 1}: index gap`, count: indices.length };
    const row = rows[i];
    if (!row || row.id !== corpus[i].id) return { complete: false, why: `row ${i + 1}: id does not match the corpus`, count: indices.length };
    if (row.source_text !== corpus[i].text) return { complete: false, why: `row ${i + 1}: source does not match the corpus`, count: indices.length };
    if (isEmptyRow(row)) return { complete: false, why: `row ${i + 1}: empty translation`, count: indices.length };
  }
  return { complete: true, why: null, count: indices.length };
}

module.exports = { cellShape, isEmptyRow, corpus };
