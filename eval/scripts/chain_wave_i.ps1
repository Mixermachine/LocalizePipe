param([int]$AfterPid)
# Wait for the running wave chain, then start wave i in its own visible console and wait for that too.
$ErrorActionPreference = 'Continue'
if ($AfterPid -and (Get-Process -Id $AfterPid -ErrorAction SilentlyContinue)) {
    Wait-Process -Id $AfterPid -ErrorAction SilentlyContinue
    Write-Output "chain $AfterPid closed"
}
Start-Process -FilePath cmd.exe -ArgumentList '/c', 'eval\scripts\run_wave_i.bat' -WindowStyle Normal
Write-Output 'wave i launched'
# Find the wave i console by its command line so the wait targets the real process, not a guessed id.
$i = 0
while ($i -lt 30) {
    $p = Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" |
        Where-Object { $_.CommandLine -like '*run_wave_i*' } |
        Select-Object -First 1
    if ($p) { Wait-Process -Id $p.ProcessId -ErrorAction SilentlyContinue; break }
    Start-Sleep -Seconds 2
    $i++
}
Write-Output 'wave i closed'
$f = 'eval/reports/steering_phase5i_decision_phase5i.json'
if (Test-Path $f) {
    $j = Get-Content $f -Raw | ConvertFrom-Json
    Write-Output ('phase5i accepted: ' + ($j.acceptedCellList -join ', '))
} else {
    Write-Output 'phase5i no decision'
}
