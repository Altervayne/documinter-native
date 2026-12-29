<#
.SYNOPSIS
Builds a signed Tauri release and writes its updater manifest (latest.json).

.DESCRIPTION
Run once with -Setup to record the private key's path and its password. Both are stored under
%APPDATA%\TauriSigning\<productName>, never in the repo. The password is encrypted with Windows DPAPI,
so only this Windows user on this machine can decrypt it.

Every later run decrypts the password, sets the two signing variables for this process only, runs
`npm run tauri build`, then clears the variables. The release lands in
src-tauri\target\release\bundle\<version>\: both installers, the setup's signature, SHA256SUMS.txt and
latest.json. A version whose folder already exists is refused, so a published release is never
overwritten by mistake; -Force builds it again over that folder. If only latest.json failed (the
release notes, say), run `npm run release:manifest`, not this again.

`cargo clean` deletes these folders with everything else; `cargo clean --profile dev` keeps them.

Expects the script in <repo>\scripts and the config in <repo>\src-tauri\tauri.conf.json.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\release-build.ps1 -Setup

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\release-build.ps1

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\release-build.ps1 -Force
#>
param([switch]$Setup, [switch]$Force)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
$conf = Get-Content -LiteralPath (Join-Path $repo 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$product = $conf.productName
if (-not $product) { throw 'tauri.conf.json has no productName.' }

$store = Join-Path $env:APPDATA "TauriSigning\$product"
$configPath = Join-Path $store 'config.json'
$secretPath = Join-Path $store 'password.dpapi'

if ($Setup) {
    New-Item -ItemType Directory -Force -Path $store | Out-Null
    $keyPath = (Read-Host "Path to the private key file for $product").Trim().Trim('"')
    if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf)) {
        throw "No file at $keyPath"
    }
    $secure = Read-Host 'Key password' -AsSecureString
    # ConvertFrom-SecureString with no -Key uses DPAPI under the current user.
    $secure | ConvertFrom-SecureString | Set-Content -LiteralPath $secretPath -Encoding ASCII
    @{ keyPath = (Resolve-Path -LiteralPath $keyPath).Path } |
        ConvertTo-Json | Set-Content -LiteralPath $configPath -Encoding UTF8
    Write-Host "Saved. The password is encrypted for this Windows user only ($secretPath)."
    return
}

if (-not (Test-Path -LiteralPath $configPath) -or -not (Test-Path -LiteralPath $secretPath)) {
    throw 'Signing is not set up yet. Run this script once with -Setup.'
}
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
if (-not (Test-Path -LiteralPath $config.keyPath -PathType Leaf)) {
    throw "The key file is gone or moved: $($config.keyPath). Run with -Setup again."
}

$version = $conf.version
if (-not $version) { throw 'tauri.conf.json has no version.' }
$bundleRoot = Join-Path $repo 'src-tauri\target\release\bundle'
$bundle = Join-Path $bundleRoot $version
if ((Test-Path -LiteralPath $bundle) -and -not $Force) {
    throw "$bundle already exists: bump the version, or pass -Force to build $version again over it."
}

# The one file Tauri just built that matches, or a stop: an older build's file is never taken for this one.
function Get-BuiltFile([string]$Folder, [string]$Pattern, [datetime]$Since) {
    $found = @(Get-ChildItem -LiteralPath (Join-Path $bundleRoot $Folder) -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like $Pattern -and $_.LastWriteTime -ge $Since })
    if ($found.Count -ne 1) { throw "Expected one new $Pattern in $bundleRoot\$Folder, found $($found.Count)." }
    return $found[0]
}

# An MSI version is digits only, so 3.0.0-rc.1 is packaged as 3.0.0.0, the number 3.0.0 gets too. Tauri lets an MSI
# replace one of the same version, so the release still installs over its candidates.
$msiVersion = "$(($version -split '-')[0]).0"
$overlayPath = Join-Path ([System.IO.Path]::GetTempPath()) "$product-msi-version.json"
$overlay = @{ bundle = @{ windows = @{ wix = @{ version = $msiVersion } } } } | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($overlayPath, $overlay)

# Set-Content ends the file with a newline, which ConvertTo-SecureString rejects.
$secure = (Get-Content -LiteralPath $secretPath -Raw).Trim() | ConvertTo-SecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)

Push-Location $repo
try {
    $env:TAURI_SIGNING_PRIVATE_KEY = $config.keyPath
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)

    $started = Get-Date
    # npm.cmd: PowerShell drops the -- on its way to npm.ps1.
    npm.cmd run tauri build '--' --config $overlayPath
    if ($LASTEXITCODE -ne 0) { throw "npm run tauri build failed (exit $LASTEXITCODE)." }
}
finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    Remove-Item -LiteralPath $overlayPath -ErrorAction SilentlyContinue
    Pop-Location
}

# All three are found before the version's folder is touched.
$builtSetup = Get-BuiltFile 'nsis' "${product}_${version}_x64-setup.exe" $started
$builtSignature = Get-BuiltFile 'nsis' "${product}_${version}_x64-setup.exe.sig" $started
$builtMsi = Get-BuiltFile 'msi' "${product}_*_x64_en-US.msi" $started

New-Item -ItemType Directory -Force -Path $bundle | Out-Null
# Neither is true of the build about to land here.
foreach ($name in 'latest.json', 'SHA256SUMS.txt') {
    $stale = Join-Path $bundle $name
    if (Test-Path -LiteralPath $stale) { Remove-Item -LiteralPath $stale -Force }
}
foreach ($file in $builtSetup, $builtSignature, $builtMsi) {
    Move-Item -LiteralPath $file.FullName -Destination (Join-Path $bundle $file.Name) -Force
}
# The updater only takes the setup, so the MSI's own signature is not kept.
Remove-Item -LiteralPath "$($builtMsi.FullName).sig" -Force -ErrorAction SilentlyContinue

$sums = foreach ($file in $builtSetup, $builtMsi) {
    '{0}  {1}' -f (Get-FileHash -LiteralPath (Join-Path $bundle $file.Name) -Algorithm SHA256).Hash.ToUpperInvariant(), $file.Name
}
[System.IO.File]::WriteAllText((Join-Path $bundle 'SHA256SUMS.txt'), (($sums -join "`n") + "`n"), [System.Text.Encoding]::ASCII)

Push-Location $repo
try {
    npm run release:manifest
    if ($LASTEXITCODE -ne 0) {
        throw 'latest.json was not written, the installers are ready. Fix what it names, then run: npm run release:manifest'
    }
}
finally { Pop-Location }

$folder = "src-tauri/target/release/bundle/$version"
$assets = ($builtSetup.Name, $builtMsi.Name, 'latest.json' | ForEach-Object { "`"$folder/$_`"" }) -join ' '
# A version like 3.0.0-rc.1 is a pre-release: the updater, which reads the latest full release, offers it to nobody.
$prerelease = if ($version -like '*-*') { ' --prerelease' } else { '' }

Write-Host ''
Write-Host "Built and signed $product $version, in $folder"
$sums | ForEach-Object { Write-Host "  $_" }
Write-Host 'Once RELEASE_NOTES.md is final and the release commit is pushed, publish with:'
Write-Host "  gh release create v$version $assets --title `"$product $version`" --notes-file RELEASE_NOTES.md$prerelease"
