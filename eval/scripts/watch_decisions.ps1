param([int]$BatPid)
# Wait for a wave chain, then report each wave's accepted cells. JSON is parsed by node, not by PowerShell:
# ConvertFrom-Json rejects the ladder's H map, whose keys are 'M' and 'm' (case-insensitive duplicate keys).
$ErrorActionPreference = 'Continue'
if ($BatPid -and (Get-Process -Id $BatPid -ErrorAction SilentlyContinue)) {
    Wait-Process -Id $BatPid -ErrorAction SilentlyContinue
    Write-Output "bat $BatPid closed"
} else {
    Write-Output "bat $BatPid not running"
}

$script = @'
const fs = require('fs');
for (const r of process.argv.slice(1)) {
  const p = `eval/reports/steering_${r}_decision_${r}.json`;
  if (!fs.existsSync(p)) { console.log(`${r}: no decision`); continue; }
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  const acc = (j.acceptedCellList || []).join(', ') || '(none)';
  console.log(`${r}: ${acc}`);
}
'@
$script | Out-File -Encoding utf8 build\tmp\_report_decisions.js
node build\tmp\_report_decisions.js phase5e phase5f phase5g phase5h phase5i
