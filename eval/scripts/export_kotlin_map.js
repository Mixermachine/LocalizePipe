const fs = require('fs');
const reg = JSON.parse(fs.readFileSync('eval/dataset/custom_steering_instructions.json', 'utf8'));

const entries = [];
for (const [tag, item] of Object.entries(reg)) {
  const normTag = tag.trim().replace('_', '-').toLowerCase();
  const escaped = item.instruction.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\$/g, '\\$');
  entries.push(`        "${normTag}" to "${escaped}",`);
}

console.log('Total entries:', entries.length);
fs.writeFileSync('eval/dataset/kotlin_steering_map.txt', entries.join('\n'), 'utf8');
console.log('Wrote to eval/dataset/kotlin_steering_map.txt');
