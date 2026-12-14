<#
.SYNOPSIS
Builds a signed Tauri release and writes its updater manifest (latest.json).

.DESCRIPTION
Run once with -Setup to record the private key's path and its password. Both are stored under
%APPDATA%\TauriSigning\<productName>, never in the repo. The password is encrypted with Windows DPAPI,
so only this Windows user on this machine can decrypt it.

Every later run decrypts the password, sets the two signing variables for this process only, runs
`npm run tauri build` and `npm run release:manifest`, then clears the variables.

Expects the script in <repo>\scripts and the config in <repo>\src-tauri\tauri.conf.json.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\release-build.ps1 -Setup

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\release-build.ps1
#>
param([switch]$Setup)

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

# Set-Content ends the file with a newline, which ConvertTo-SecureString rejects.
$secure = (Get-Content -LiteralPath $secretPath -Raw).Trim() | ConvertTo-SecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)

Push-Location $repo
try {
    $env:TAURI_SIGNING_PRIVATE_KEY = $config.keyPath
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)

    npm run tauri build
    if ($LASTEXITCODE -ne 0) { throw "npm run tauri build failed (exit $LASTEXITCODE)." }

    npm run release:manifest
    if ($LASTEXITCODE -ne 0) { throw "npm run release:manifest failed (exit $LASTEXITCODE)." }
}
finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    Pop-Location
}

$version = $conf.version
$bundle = 'src-tauri/target/release/bundle'
$setupExe = "$bundle/nsis/${product}_${version}_x64-setup.exe"
$msi = "$bundle/msi/${product}_${version}_x64_en-US.msi"
$manifest = "$bundle/nsis/latest.json"

Write-Host ''
Write-Host "Built and signed $product $version."
Write-Host 'Once RELEASE_NOTES.md is final and the release commit is pushed, publish with:'
Write-Host "  gh release create v$version `"$setupExe`" `"$msi`" `"$manifest`" --title `"$product $version`" --notes-file RELEASE_NOTES.md"
