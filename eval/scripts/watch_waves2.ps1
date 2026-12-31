param([int]$BatPid)
# Wait for the wave chain and report each wave's accepted cells.
$ErrorActionPreference = 'Continue'
if ($BatPid -and (Get-Process -Id $BatPid -ErrorAction SilentlyContinue)) {
    Wait-Process -Id $BatPid -ErrorAction SilentlyContinue
    Write-Output "waves bat $BatPid closed"
} else {
    Write-Output "waves bat $BatPid not running"
}

foreach ($r in @('phase5e', 'phase5f', 'phase5g', 'phase5h')) {
    $f = "eval/reports/steering_${r}_decision_${r}.json"
    if (Test-Path $f) {
        $j = Get-Content $f -Raw | ConvertFrom-Json
        Write-Output ("$r accepted: " + ($j.acceptedCellList -join ', '))
    } else {
        Write-Output "$r no decision"
    }
}
