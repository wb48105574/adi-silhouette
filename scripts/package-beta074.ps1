# ADI Silhouette — prefixed release packaging (b0.7.4 / a0.7.3)
#
# Defaults to the beta b0.7.4; pass -Label a0.7.3 to build the alpha package
# from the same source tree. Produces, under release_<label>\ :
#   adi-silhouette-<label>-portable.7z   portable payload (includes uninstall.exe)
#   ADI-Silhouette-Setup-<label>.exe     NSIS-style bootstrap installer
#   SHA256SUMS-<label>.txt               versioned checksum index
#
# The portable payload embeds uninstall.exe so the bootstrap installer drops a
# working uninstaller (and the HKCU uninstall registry entry) beside the app.
#
# Local-only: never uploads, never touches the stable 0.1.0 release assets.

param(
  [string]$Label = "b0.7.4",
  [ValidateSet("beta", "alpha")]
  [string]$Channel = ""
)
$ErrorActionPreference = "Stop"

if ($Label -notmatch '^[ab]\d+\.\d+\.\d+$') {
  throw "Release label must look like b0.7.4 or a0.7.3: $Label"
}
if (-not $Channel) {
  $Channel = if ($Label.StartsWith("a")) { "alpha" } else { "beta" }
}

$root = Split-Path -Parent $PSScriptRoot
$distRoot = Join-Path $root "dist"
$appDir = Join-Path $distRoot "ADISilhouette"
$electronDist = Join-Path $root "node_modules\electron\dist"
$canvasReal = Join-Path $root "node_modules\.pnpm\@napi-rs+canvas@1.2.1\node_modules\@napi-rs\canvas"
$canvasNativeReal = Join-Path $root "node_modules\.pnpm\@napi-rs+canvas-win32-x64-msvc@1.2.1\node_modules\@napi-rs\canvas-win32-x64-msvc"
$ffmpeg = Join-Path $root "resources\ffmpeg.exe"

$version = $Label
$payloadName = "adi-silhouette-$Label-portable.7z"
$installerName = "ADI-Silhouette-Setup-$Label.exe"
$checksumsName = "SHA256SUMS-$Label.txt"

$releaseDir = Join-Path $root "release_$Label"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

if (-not (Test-Path -LiteralPath $electronDist)) { throw "Electron dist not found: $electronDist" }
if (-not (Test-Path -LiteralPath $canvasReal)) { throw "Canvas package not found: $canvasReal" }
if (-not (Test-Path -LiteralPath $canvasNativeReal)) { throw "Canvas native package not found: $canvasNativeReal" }
if (-not (Test-Path -LiteralPath $ffmpeg)) { throw "FFmpeg not found: $ffmpeg" }

# 1. Rebuild the portable app folder from scratch (so it always reflects the
#    latest main.js / preload.js / renderer changes).
if (Test-Path -LiteralPath $appDir) {
  Remove-Item -LiteralPath $appDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $appDir | Out-Null

Copy-Item -Path (Join-Path $electronDist "*") -Destination $appDir -Recurse -Force
Rename-Item -LiteralPath (Join-Path $appDir "electron.exe") -NewName "ADI Silhouette.exe"

# Electron ships with its own atom icon. Embedded .exe resources need to be
# replaced explicitly so Explorer, the taskbar and shortcuts all show the
# redesigned ADI Silhouette mark (the installer/uninstaller get it via csc).
$appExe = Join-Path $appDir "ADI Silhouette.exe"
$rcedit = Join-Path $root "node_modules\.pnpm\electron-winstaller@5.4.0_supports-color@7.2.0\node_modules\electron-winstaller\vendor\rcedit.exe"
if (-not (Test-Path -LiteralPath $rcedit)) {
  $foundRcedit = Get-ChildItem -Path (Join-Path $root "node_modules") -Recurse -Filter "rcedit.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($foundRcedit) { $rcedit = $foundRcedit.FullName }
}
if (-not (Test-Path -LiteralPath $rcedit)) { throw "rcedit.exe not found under node_modules" }
& $rcedit $appExe --set-icon (Join-Path $root "build\icon.ico")
if ($LASTEXITCODE -ne 0) { throw "rcedit failed to embed the application icon (exit $LASTEXITCODE)" }

$appResources = Join-Path $appDir "resources\app"
New-Item -ItemType Directory -Force -Path $appResources | Out-Null
$appResourcesIcon = Join-Path $appDir "resources\icon.png"
Copy-Item -LiteralPath (Join-Path $root "build\icon.png") -Destination $appResourcesIcon -Force

foreach ($item in @("main.js", "preload.js", "package.json")) {
  Copy-Item -LiteralPath (Join-Path $root $item) -Destination (Join-Path $appResources $item) -Force
}
foreach ($dir in @("main", "renderer", "shared")) {
  Copy-Item -LiteralPath (Join-Path $root $dir) -Destination (Join-Path $appResources $dir) -Recurse -Force
}
# BUILD_VERSION / BUILD_CHANNEL are compiled into the renderer. Patch only the
# packaged copy so the same tree can produce both a0.7.3 and b0.7.4 builds.
$packagedAppJs = Join-Path $appResources "renderer\app.js"
$appJsSource = Get-Content -LiteralPath $packagedAppJs -Raw -Encoding UTF8
$appJsSource = [regex]::Replace(
  $appJsSource,
  "const BUILD_CHANNEL = '[^']*';",
  "const BUILD_CHANNEL = '$Channel';"
)
$appJsSource = [regex]::Replace(
  $appJsSource,
  "const BUILD_VERSION = '[^']*';",
  "const BUILD_VERSION = '$Label';"
)
Set-Content -LiteralPath $packagedAppJs -Value $appJsSource -NoNewline -Encoding UTF8
foreach ($doc in @("README.txt", "THIRD_PARTY_NOTICES.txt")) {
  $srcDoc = Join-Path $root "docs\$doc"
  if (Test-Path -LiteralPath $srcDoc) {
    Copy-Item -LiteralPath $srcDoc -Destination (Join-Path $appDir $doc) -Force
  }
}
$betaReadme = Join-Path $root "docs\README-$Label.txt"
if (Test-Path -LiteralPath $betaReadme) {
  Copy-Item -LiteralPath $betaReadme -Destination (Join-Path $appDir "README.txt") -Force
  Copy-Item -LiteralPath $betaReadme -Destination (Join-Path $releaseDir "README.txt") -Force
}
$sevenZipLicense = Join-Path $root "docs\7-Zip-License.txt"
if (Test-Path -LiteralPath $sevenZipLicense) {
  Copy-Item -LiteralPath $sevenZipLicense -Destination (Join-Path $releaseDir "7-Zip-License.txt") -Force
}
Set-Content -LiteralPath (Join-Path $appDir "version.txt") -Value $version -NoNewline -Encoding ASCII

$canvasTarget = Join-Path $appResources "node_modules\@napi-rs\canvas"
$canvasNativeTarget = Join-Path $appResources "node_modules\@napi-rs\canvas-win32-x64-msvc"
New-Item -ItemType Directory -Force -Path $canvasTarget | Out-Null
New-Item -ItemType Directory -Force -Path $canvasNativeTarget | Out-Null
Copy-Item -Path (Join-Path $canvasReal "*") -Destination $canvasTarget -Recurse -Force
Copy-Item -Path (Join-Path $canvasNativeReal "*") -Destination $canvasNativeTarget -Recurse -Force

Copy-Item -LiteralPath $ffmpeg -Destination (Join-Path $appDir "resources\ffmpeg.exe") -Force
Copy-Item -LiteralPath (Join-Path $root "resources\7zr.exe") -Destination (Join-Path $appDir "resources\7zr.exe") -Force
Copy-Item -LiteralPath (Join-Path $root "docs\7-Zip-License.txt") -Destination (Join-Path $appDir "7-Zip-License.txt") -Force

# 2. Compile the uninstaller and drop it into the app folder (payload).
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path -LiteralPath $csc)) { throw "C# compiler not found: $csc" }

$uninstallerSrc = Join-Path $root "scripts\uninstall.cs"
if (-not (Test-Path -LiteralPath $uninstallerSrc)) { throw "uninstall.cs not found" }
$uninstallerExe = Join-Path $appDir "uninstall.exe"
if (Test-Path -LiteralPath $uninstallerExe) { Remove-Item -LiteralPath $uninstallerExe -Force }
& $csc /nologo /target:winexe /codepage:65001 /out:$uninstallerExe `
  /win32icon:"$root\build\icon.ico" $uninstallerSrc `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
if ($LASTEXITCODE -ne 0) { throw "uninstall.exe build failed: $LASTEXITCODE" }

# 3. Stage (trim locales) and create the versioned 7z payload.
$buildRoot = Join-Path $releaseDir "_release_build"
if (Test-Path -LiteralPath $buildRoot) { Remove-Item -LiteralPath $buildRoot -Recurse -Force }
$stage = Join-Path $buildRoot "staging"
$stageApp = Join-Path $stage "ADISilhouette"
New-Item -ItemType Directory -Force -Path $stage | Out-Null

& robocopy $appDir $stageApp /E /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }

$locales = Join-Path $stageApp "locales"
$keepLocales = @("en-US.pak", "zh-CN.pak", "zh-TW.pak")
Get-ChildItem -LiteralPath $locales -File |
  Where-Object { $_.Name -notin $keepLocales } |
  Remove-Item -Force

$portable = Join-Path $releaseDir $payloadName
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

# 4. Compile the versioned bootstrap installer.
$installer = Join-Path $releaseDir $installerName
if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer -Force }
$sevenZipTool = Join-Path $root "resources\7zr.exe"
if (-not (Test-Path -LiteralPath $sevenZipTool)) { throw "7-Zip 7zr.exe not found: $sevenZipTool" }
# The payload is rebuilt on every run (timestamps change its hash), so inject
# its actual SHA-256 and length into the installer source instead of relying
# on a stale hand-copied constant. The build copy lives in _beta_build, which
# is removed below.
$installerSourcePath = Join-Path $root "scripts\bootstrap-installer-$Label.cs"
$installerSource = Get-Content -LiteralPath $installerSourcePath -Raw -Encoding UTF8
$portableSizeForInstaller = (Get-Item -LiteralPath $portable).Length
$portableHashForInstaller = (Get-FileHash -Algorithm SHA256 -LiteralPath $portable).Hash.ToLower()
$installerSource = [regex]::Replace(
  $installerSource,
  '(private const string DefaultPayloadSha256\s*=\s*\r?\n\s*")[0-9a-fA-F]+(")',
  ('${1}' + $portableHashForInstaller + '${2}')
)
$installerSource = [regex]::Replace(
  $installerSource,
  '(private const long DefaultPayloadSize\s*=\s*)[0-9]+L',
  ('${1}' + $portableSizeForInstaller + 'L')
)
$installerBuildSource = Join-Path $buildRoot "bootstrap-installer-$Label.build.cs"
Set-Content -LiteralPath $installerBuildSource -Value $installerSource -Encoding UTF8
& $csc /nologo /target:winexe /codepage:65001 /out:$installer `
  /win32icon:"$root\build\icon.ico" "$installerBuildSource" `
  "/resource:$sevenZipTool,7zr.exe" `
  /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll
if ($LASTEXITCODE -ne 0) { throw "Installer build failed: $LASTEXITCODE" }

# 5. Versioned checksums.
$portableHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $portable).Hash.ToLower()
$installerHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLower()
$checksums = @(
  "$portableHash  $payloadName",
  "$installerHash  $installerName"
)
$checksumsPath = Join-Path $releaseDir $checksumsName
$checksums | Set-Content -LiteralPath $checksumsPath -Encoding ASCII

Remove-Item -LiteralPath $buildRoot -Recurse -Force

Write-Output "$version ($Channel) built."
Write-Output ("Portable 7z : {0} ({1:N2} MiB)" -f $portable, ((Get-Item -LiteralPath $portable).Length / 1MB))
Write-Output ("Installer   : {0} ({1:N1} KiB)" -f $installer, ((Get-Item -LiteralPath $installer).Length / 1KB))
Write-Output ("Checksums   : {0}" -f $checksumsPath)
Write-Output ("Uninstaller : {0}" -f $uninstallerExe)
Write-Output ""
Write-Output "Local-only assets (do NOT upload; do NOT touch stable 0.1.0 releases):"
Write-Output "  $payloadName"
Write-Output "  $installerName"
Write-Output "  $checksumsName"
