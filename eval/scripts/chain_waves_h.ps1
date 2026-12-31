# Chain: wait for the current wave chain to finish, then run wave h, then report both.
$ErrorActionPreference = 'Continue'
$existing = Get-Process -Id 4960 -ErrorAction SilentlyContinue
if ($existing) {
    Wait-Process -Id 4960 -ErrorAction SilentlyContinue
    Write-Output 'waves e/f/g closed'
} else {
    Write-Output 'waves e/f/g process already gone'
}

$h = Start-Process -FilePath cmd.exe -ArgumentList '/c','eval\scripts\run_wave_h.bat' -PassThru -WindowStyle Normal
Write-Output ("wave h PID " + $h.Id)
Wait-Process -Id $h.Id -ErrorAction SilentlyContinue
Write-Output 'wave h closed'
