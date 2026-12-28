# Installs the official pinned Ollama binary (no models/tensors) for Windows x64 CI.
param(
    [string]$Version = "0.40.7"
)

$ErrorActionPreference = "Stop"
if (-not [Environment]::Is64BitOperatingSystem) {
    throw "This CI installer targets Windows x64"
}

$asset = "ollama-windows-amd64.zip"
$work = Join-Path $env:RUNNER_TEMP "ollama-ci-v$Version-windows"
New-Item -ItemType Directory -Force -Path $work | Out-Null
$base = "https://github.com/ollama/ollama/releases/download/v$Version"

function Download-File([string]$Url, [string]$Destination) {
    & curl.exe --fail --silent --show-error --location --retry 3 --retry-delay 2 --output $Destination $Url
    if ($LASTEXITCODE -ne 0) {
        throw "Download failed for $Url (exit $LASTEXITCODE)"
    }
}

$shaFile = Join-Path $work "sha256sum.txt"
Download-File "$base/sha256sum.txt" $shaFile
$archive = Join-Path $work $asset
Download-File "$base/$asset" $archive

$expectedLine = Get-Content -Path $shaFile |
    Where-Object { $_ -match ("\./" + [regex]::Escape($asset) + "\s*$") } |
    Select-Object -First 1
if (-not $expectedLine) {
    throw "Checksum for $asset was not found in sha256sum.txt"
}
$expected = (($expectedLine -split '\s+')[0]).ToLowerInvariant()
$actual = (Get-FileHash -Algorithm SHA256 -Path $archive).Hash.ToLowerInvariant()
if ($actual -ne $expected) {
    throw "SHA256 mismatch for ${asset}: expected $expected, got $actual"
}

$extracted = Join-Path $work "extracted"
if (Test-Path $extracted) {
    Remove-Item -Recurse -Force $extracted
}
New-Item -ItemType Directory -Force -Path $extracted | Out-Null
& tar.exe -xf $archive -C $extracted
if ($LASTEXITCODE -ne 0) {
    throw "Extraction failed for $archive (exit $LASTEXITCODE)"
}

$exe = Get-ChildItem -Path $extracted -Filter "ollama.exe" -Recurse -File |
    Select-Object -First 1
if (-not $exe) {
    throw "ollama.exe was not found after extracting $asset"
}
$binDir = $exe.Directory.FullName
if ($env:GITHUB_PATH) {
    Add-Content -Path $env:GITHUB_PATH -Value $binDir
} else {
    Write-Host "Add to PATH manually: $binDir"
}
Write-Host "Installed official Ollama v$Version for Windows x64 at $($exe.FullName)"
