# clanker for Windows (PowerShell): the same steps as bin/clanker — find Node.js 26.4+, build when needed, run.
$ErrorActionPreference = "Stop"
$Dir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

function Get-NodeVersion($node) {
  try { return [version](& $node -p "process.versions.node" 2>$null) } catch { return [version]"0.0" }
}

$candidates = @()
if ($env:CLANKER_NODE) { $candidates += $env:CLANKER_NODE }
if ($env:CCODE_NODE) { $candidates += $env:CCODE_NODE }
if ($env:ACODE_NODE) { $candidates += $env:ACODE_NODE }
$onPath = Get-Command node -ErrorAction SilentlyContinue
if ($onPath) { $candidates += $onPath.Source }
$candidates += Get-ChildItem "$env:APPDATA\nvm\v*\node.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | ForEach-Object { $_.FullName }
$candidates += "$env:ProgramFiles\nodejs\node.exe"

$Node = $null
foreach ($c in $candidates) {
  if ($c -and (Test-Path $c) -and ((Get-NodeVersion $c) -ge [version]"26.4")) { $Node = $c; break }
}
if (-not $Node -and $onPath -and $args.Count -gt 0 -and $args[0] -eq "--doctor") {
  & $onPath.Source (Join-Path $Dir "scripts/doctor.mjs")
  exit $LASTEXITCODE
}
if (-not $Node) {
  Write-Host "clanker needs Node.js 26.4 or newer. Install it from https://nodejs.org (or: winget install OpenJS.NodeJS) and run clanker again." -ForegroundColor Red
  exit 1
}

if ($args.Count -gt 0 -and $args[0] -in @("--doctor", "--version", "-v", "--help", "-h")) {
  & $Node (Join-Path $Dir "scripts/start.mjs") @args
  exit $LASTEXITCODE
}

# A fresh copy has no build yet, and an update leaves an old one: build here.
$dist = Join-Path $Dir "dist\index.js"
$stale = -not (Test-Path $dist) -or -not (Test-Path (Join-Path $Dir "dist/web/app.js")) -or -not (Test-Path (Join-Path $Dir "dist/live.json"))
if (-not $stale) {
  $built = (Get-Item $dist).LastWriteTime
  $inputs = @("src","web","phone","native","scripts","package.json") | ForEach-Object { Join-Path $Dir $_ }
  $stale = [bool](Get-ChildItem -LiteralPath $inputs -Recurse -File | Where-Object { $_.LastWriteTime -gt $built } | Select-Object -First 1)
}
if ($stale) {
  Write-Host "clanker: building..."
  Push-Location $Dir
  try {
    $env:Path = (Split-Path -Parent $Node) + ";" + $env:Path
    if (-not (Test-Path "node_modules")) { npm ci --include=dev --include=optional | Out-Host }
    npm run build | Out-Host
  } finally { Pop-Location }
  if (-not (Test-Path $dist)) { Write-Host "clanker: the build failed (run npm ci; npm run build in $Dir)." -ForegroundColor Red; exit 1 }
}

if ($args.Count -gt 0 -and $args[0] -eq "--clanker-web-launch") {
  $webArgs = @($args | Select-Object -Skip 1)
  & $Node (Join-Path $Dir "web/launch.mjs") @webArgs
} else {
  & $Node --experimental-ffi --no-warnings (Join-Path $Dir "scripts/start.mjs") @args
}
exit $LASTEXITCODE
