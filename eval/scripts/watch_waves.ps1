# Wait for the wave chain and report each wave's accepted cells.
$ErrorActionPreference = 'Continue'
$bat = Get-Process -Id 27568 -ErrorAction SilentlyContinue
if ($bat) { Wait-Process -Id 27568 -ErrorAction SilentlyContinue; Write-Output 'all waves closed' }
else { Write-Output 'waves bat already exited' }

foreach ($r in @('phase5e', 'phase5f', 'phase5g', 'phase5h')) {
    $f = "eval/reports/steering_${r}_decision_${r}.json"
    if (Test-Path $f) {
        $j = Get-Content $f -Raw | ConvertFrom-Json
        $accepted = ($j.acceptedCellList -join ', ')
        Write-Output "$r accepted: $accepted"
    } else {
        Write-Output "$r no decision"
    }
}
