param(
  [string]$AppDir = "",
  [string]$Version = ""
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $root "package.json") -Raw | ConvertFrom-Json
if (-not $Version) { $Version = $package.version }
if (-not $AppDir) { $AppDir = Join-Path $root "dist\ADISilhouette" }
if (-not (Test-Path -LiteralPath $AppDir)) {
  throw "App directory not found: $AppDir. Build the official release folder first."
}

$appVersionPath = Join-Path $AppDir "version.txt"
if (-not (Test-Path -LiteralPath $appVersionPath)) { throw "version.txt not found in $AppDir" }
$appVersion = (Get-Content -LiteralPath $appVersionPath -Raw).Trim()
if ($appVersion -ne $Version) {
  throw "Version mismatch: app version.txt is '$appVersion', package.json is '$Version'."
}
if ($Version -match "-beta") {
  throw "Beta builds must not be published through the official release script."
}
if (-not (Test-Path -LiteralPath (Join-Path $AppDir "ADI Silhouette.exe"))) {
  throw "ADI Silhouette.exe not found in $AppDir"
}

$releaseDir = Join-Path $root "release"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$buildRoot = Join-Path $releaseDir "_release_build"
if (Test-Path -LiteralPath $buildRoot) { Remove-Item -LiteralPath $buildRoot -Recurse -Force }
$stage = Join-Path $buildRoot "staging"
$stageApp = Join-Path $stage "ADISilhouette"
New-Item -ItemType Directory -Force -Path $stage | Out-Null

& robocopy $AppDir $stageApp /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }

# The Electron binary is the dominant size; keep only the UI languages that
# this app ships. This trims roughly 6 MB from the portable 7z.
$locales = Join-Path $stageApp "locales"
$keepLocales = @("en-US.pak", "zh-CN.pak", "zh-TW.pak")
Get-ChildItem -LiteralPath $locales -File |
  Where-Object { $_.Name -notin $keepLocales } |
  Remove-Item -Force

$portable = Join-Path $releaseDir "adi-silhouette-portable.7z"
if (Test-Path -LiteralPath $portable) { Remove-Item -LiteralPath $portable -Force }

$bz = "C:\Program Files\Bandizip\bz.exe"
$sevenZip = "C:\Program Files\7-Zip\7z.exe"
if (Test-Path -LiteralPath $bz) {
  & $bz c -y -l:9 -fmt:7z $portable $stageApp
  if ($LASTEXITCODE -ne 0) { throw "Bandizip failed: $LASTEXITCODE" }
} elseif (Test-Path -LiteralPath $sevenZip) {
  & $sevenZip a -t7z -mx=9 $portable $stageApp
  if ($LASTEXITCODE -ne 0) { throw "7-Zip failed: $LASTEXITCODE" }
} else {
  throw "Bandizip bz.exe or 7-Zip 7z.exe is required to create the 7z portable."
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path -LiteralPath $csc)) {
  throw "C# compiler not found: $csc"
}
$installer = Join-Path $releaseDir "ADI-Silhouette-Setup.exe"
if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer -Force }
& $csc /nologo /target:winexe /codepage:65001 /out:$installer `
  /win32icon:"$root\build\icon.ico" "$root\scripts\bootstrap-installer.cs" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
if ($LASTEXITCODE -ne 0) { throw "Installer build failed: $LASTEXITCODE" }

$portableHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $portable).Hash.ToLower()
$installerHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLower()
$checksums = @(
  "$portableHash  adi-silhouette-portable.7z",
  "$installerHash  ADI-Silhouette-Setup.exe"
)
$checksumsPath = Join-Path $releaseDir "SHA256SUMS.txt"
$checksums | Set-Content -LiteralPath $checksumsPath -Encoding ASCII

Remove-Item -LiteralPath $buildRoot -Recurse -Force

Write-Output "Release $Version built."
Write-Output ("Portable 7z : {0} ({1:N2} MiB)" -f $portable, ((Get-Item -LiteralPath $portable).Length / 1MB))
Write-Output ("Installer   : {0} ({1:N1} KiB)" -f $installer, ((Get-Item -LiteralPath $installer).Length / 1KB))
Write-Output ("Checksums   : {0}" -f $checksumsPath)
Write-Output ""
Write-Output "Upload these three fixed-name assets to the GitHub Release for v${Version}:"
Write-Output "  adi-silhouette-portable.7z"
Write-Output "  ADI-Silhouette-Setup.exe"
Write-Output "  SHA256SUMS.txt"
