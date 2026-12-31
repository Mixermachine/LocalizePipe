// The 44-row corpus, loaded once. Both the runner and the stager must agree on it or their completeness tests
// disagree about the same cell.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
module.exports = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'dataset', 'mobile_ui_strings_44.json'), 'utf8'));
