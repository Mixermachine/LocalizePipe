#!/usr/bin/env node
/** Waits until both orphan-recovery verdicts exist, then exits 0. */
const fs = require('fs');
const path = require('path');
const DIR = path.resolve(__dirname, '..', '..', 'eval', 'steeredshipped_verdicts', 'translategemma-27b');
const NEED = ['mg.json', 'mn.json'];
(function w() {
  if (NEED.every(f => fs.existsSync(path.join(DIR, f)))) {
    console.log('both verdicts present');
    process.exit(0);
  }
  setTimeout(w, 10000);
})();
