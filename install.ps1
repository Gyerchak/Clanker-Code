# Clanker-Code for Windows PowerShell 5.1 and PowerShell 7+.
# Run install.cmd from the extracted ZIP or paste into PowerShell:
# Invoke-RestMethod https://raw.githubusercontent.com/Gyerchak/Clanker-Code/main/install.ps1 | Invoke-Expression
# Optional environment: CLANKER_HOME, CLANKER_REPO, CLANKER_BROWSER, CLANKER_HARNESS.
# Keep functions and preferences local when run via Invoke-Expression.
& {
  param($SourceRoot)
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  foreach ($setting in @('HOME','REPO','HARNESS','BROWSER','NODE')) {
    if (-not [Environment]::GetEnvironmentVariable("CLANKER_$setting")) {
      $previous = [Environment]::GetEnvironmentVariable("CCODE_$setting")
      if (-not $previous) { $previous = [Environment]::GetEnvironmentVariable("ACODE_$setting") }
      [Environment]::SetEnvironmentVariable("CLANKER_$setting", $previous, 'Process')
    }
  }
  $Repo = if ($env:CLANKER_REPO) { $env:CLANKER_REPO } else { 'Gyerchak/Clanker-Code' }
  $HomeDir = if ($env:CLANKER_HOME) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($env:CLANKER_HOME) } else { Join-Path $env:LOCALAPPDATA 'clanker' }
  $Browser = if ($env:CLANKER_BROWSER) { $env:CLANKER_BROWSER.Trim().ToLowerInvariant() } else { 'auto' }
  $Harness = if ($env:CLANKER_HARNESS) { $env:CLANKER_HARNESS.Trim().ToLowerInvariant() } else { 'none' }
  $AppDir = Join-Path $HomeDir 'app'
  $BinDir = Join-Path $HomeDir 'bin'

  function Show-Step($Text) { Write-Host $Text -ForegroundColor Cyan }
  function Find-Program($Name) {
    $cmd = Get-Command -Name $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { return $cmd.Source }
  }
  function Read-Manifest($Folder) {
    $file = Join-Path $Folder 'package.json'
    if (Test-Path -LiteralPath $file -PathType Leaf) {
      return (Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json)
    }
  }
  function Add-CommandPath($Folder) {
    $old = [string][Environment]::GetEnvironmentVariable('Path', 'User')
    if (($old -split ';') -notcontains $Folder) {
      try {
        $updated = if ($old) { $old.TrimEnd(';') + ';' + $Folder } else { $Folder }
        [Environment]::SetEnvironmentVariable('Path', $updated, 'User')
        Write-Host "Added $Folder to your user PATH. Reopen other terminals to pick up the change."
      } catch {
        Write-Warning "Add $Folder to your user PATH manually. The installation is ready."
      }
    }
    if (($env:Path -split ';') -notcontains $Folder) { $env:Path = "$Folder;$env:Path" }
  }

  Show-Step "Clanker-Code installer for Windows"
  if ($Browser -notin @('auto','chromium','firefox','none')) { throw 'Set CLANKER_BROWSER to auto, chromium, firefox or none.' }
  if ($Harness -notin @('none','codex','claude','opencode','dsh')) { throw 'Set CLANKER_HARNESS to none, codex, claude, opencode or dsh.' }
  if ($Repo -notmatch '^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$') { throw 'CLANKER_REPO must be a GitHub owner/repository.' }
  if ($HomeDir.Contains(';')) { throw 'Choose a CLANKER_HOME without semicolons so it can be added to PATH.' }

  # Prefer npm.cmd over the npm.ps1 shim, which can require a policy change.
  $NodeExe = Find-Program 'node.exe'
  $NpmCmd = Find-Program 'npm.cmd'
  if (-not $NpmCmd) { $NpmCmd = Find-Program 'npm.exe' }
  $needNode = 'Install Node.js 26.4.0 or newer with npm from https://nodejs.org, reopen PowerShell and run this installer again.'
  if (-not $NodeExe) { throw $needNode }
  $nodeVersion = & $NodeExe -p 'process.versions.node'
  if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^\d+\.\d+\.\d+$' -or [version]$nodeVersion -lt [version]'26.4.0') {
    throw "Found Node.js $nodeVersion at $NodeExe. $needNode"
  }
  if (-not $NpmCmd) { throw "npm was not found on PATH. $needNode" }
  $npmVersion = & $NpmCmd --version
  if ($LASTEXITCODE -ne 0 -or -not $npmVersion) { throw "Cannot start npm at $NpmCmd. $needNode" }
  Write-Host "Node.js $nodeVersion and npm $npmVersion. Destination $HomeDir"
  if (Test-Path -LiteralPath $AppDir) {
    $oldApp = Get-Item -LiteralPath $AppDir -Force
    if (($oldApp.Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Read-Manifest $AppDir).name -ne 'clanker-code') {
      throw "Refusing to replace an unrelated folder or link at $AppDir. Choose a different CLANKER_HOME."
    }
  }
  $launchers = @('clanker','clanker-connect','clanker-web')
  foreach ($name in $launchers) {
    $shim = Join-Path $BinDir "$name.cmd"
    if (Test-Path -LiteralPath $shim) {
      $old = [string](Get-Content -LiteralPath $shim -Raw)
      $relative = '@"%~dp0..\app\bin\' + $name + '.cmd" %*'
      $legacy = 'call "' + $AppDir + '\bin\' + $name + '.cmd" %*'
      # Versions through v5.53 launched the browser entry directly.
      $oldWeb = 'node "' + $AppDir + '\web\launch.mjs" %*'
      $owned = $old.Trim() -eq $relative -or $old.TrimEnd().EndsWith($legacy) -or
        ($name -eq 'clanker-web' -and $old.TrimEnd().EndsWith($oldWeb))
      if (-not $owned) {
        throw "$shim belongs to another installation. Choose a different CLANKER_HOME."
      }
    }
  }

  # Stage next to the destination so activation is a same-volume rename.
  $id = [Guid]::NewGuid().ToString('N')
  $work = Join-Path $HomeDir ".install-$id"
  $staging = Join-Path $work 'app'
  $previous = Join-Path $HomeDir ".previous-$id"
  [IO.Directory]::CreateDirectory($staging) | Out-Null
  $npmBin = $null
  try {
    if ($SourceRoot -and (Test-Path -LiteralPath (Join-Path $SourceRoot 'app\package.json') -PathType Leaf)) {
      $source = Join-Path $SourceRoot 'app'
      Show-Step "Using the extracted copy at $source"
    } else {
      Show-Step "Downloading Clanker-Code from github.com/$Repo"
      $zip = Join-Path $work 'clanker-code.zip'
      Invoke-WebRequest -UseBasicParsing -Uri "https://codeload.github.com/$Repo/zip/refs/heads/main" -OutFile $zip
      $unpack = Join-Path $work 'source'
      Expand-Archive -LiteralPath $zip -DestinationPath $unpack
      $root = Get-ChildItem -LiteralPath $unpack -Directory | Select-Object -First 1
      if (-not $root) { throw 'The downloaded ZIP does not contain an application.' }
      $source = Join-Path $root.FullName 'app'
    }
    $manifest = Read-Manifest $source
    if ($manifest.name -ne 'clanker-code' -or -not $manifest.version) { throw "Cannot find the Clanker-Code application in $source." }
    $version = $manifest.version
    # Copy runtime inputs only, even when installing from a working checkout.
    $inputs = @('bin','scripts','src','web','phone','native','agents','voice','box-template','test','docs',
      'package.json','package-lock.json','LICENSE','NOTICE','OPENCODE-LICENSE','README.md','jsconfig.json')
    foreach ($item in $inputs) {
      $file = Join-Path $source $item
      if (Test-Path -LiteralPath $file) {
        if ($work.StartsWith("$file\", [StringComparison]::OrdinalIgnoreCase)) { throw "Choose CLANKER_HOME outside $file." }
        Copy-Item -LiteralPath $file -Destination $staging -Recurse -Force
      }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $staging 'package-lock.json') -PathType Leaf)) { throw 'Missing app/package-lock.json.' }

    Show-Step "Building Clanker-Code $version"
    Push-Location -LiteralPath $staging
    try {
      & $NpmCmd ci '--include=dev' '--include=optional' --no-audit --no-fund '--loglevel=error'
      if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. Check the npm output above.' }
      & $NpmCmd run build --silent
      if ($LASTEXITCODE -ne 0) { throw 'The build failed. Check the output above.' }
      foreach ($file in @('dist/index.js','dist/web/app.js','dist/web/index.html','dist/live.json','bin/clanker.cmd','bin/clanker.ps1','bin/clanker-web.cmd','bin/clanker-connect.cmd')) {
        if (-not (Get-Item -LiteralPath $file -ErrorAction SilentlyContinue).Length) { throw "Missing or empty build file $file." }
      }
      $built = Get-Content -LiteralPath 'dist/live.json' -Raw -Encoding UTF8 | ConvertFrom-Json
      $check = & $NodeExe --experimental-ffi --no-warnings scripts/start.mjs --version
      if ($LASTEXITCODE -ne 0 -or $check -ne $version -or $built.version -ne $version) { throw "Could not verify Clanker-Code $version." }
      Show-Step "Verified Clanker-Code $version"

      # Only a requested harness can add global packages. Codex needs both commands.
      $commands = @{
        codex = @{ codex = '@openai/codex'; 'codex-acp' = '@agentclientprotocol/codex-acp' }
        claude = @{ claude = '@anthropic-ai/claude-code' }
        opencode = @{ opencode = 'opencode-ai' }
        dsh = @{ dsh = '@deepseek-ai/dsh' }
      }
      if ($Harness -ne 'none') {
        $wanted = $commands[$Harness]
        $missing = @($wanted.Keys | Where-Object { -not (Find-Program $_) })
        if ($missing.Count) {
          $prefix = & $NpmCmd prefix --global
          if ($LASTEXITCODE -ne 0 -or -not $prefix) { throw 'Cannot determine the npm global command directory.' }
          $npmBin = [string]$prefix
          $packages = @($missing | Where-Object {
            -not (Test-Path -LiteralPath (Join-Path $npmBin "$_.cmd")) -and -not (Test-Path -LiteralPath (Join-Path $npmBin "$_.exe"))
          } | ForEach-Object { $wanted[$_] })
          if ($packages.Count) {
            Show-Step "Installing missing harness packages globally with npm: $($packages -join ', ')"
            & $NpmCmd install --global '--registry=https://registry.npmjs.org/' --no-audit --no-fund @packages
            if ($LASTEXITCODE -ne 0) { throw "Could not install $Harness. Check npm permissions for $npmBin or retry with CLANKER_HARNESS=none." }
          }
          foreach ($cmd in $missing) {
            if (-not (Test-Path -LiteralPath (Join-Path $npmBin "$cmd.cmd")) -and -not (Test-Path -LiteralPath (Join-Path $npmBin "$cmd.exe"))) {
              throw "npm did not provide the $cmd command in $npmBin."
            }
          }
        } else { Write-Host "The requested $Harness commands are already installed." }
      }
    } finally { Pop-Location }

    # Relative wrappers also work with non-ASCII usernames and spaces.
    [IO.Directory]::CreateDirectory($BinDir) | Out-Null
    foreach ($name in $launchers) {
      $shim = Join-Path $BinDir "$name.cmd"
      if (-not (Test-Path -LiteralPath $shim) -or $name -eq 'clanker-web') {
        $line = '@"%~dp0..\app\bin\' + $name + '.cmd" %*'
        Set-Content -LiteralPath $shim -Value $line -Encoding Ascii
      }
    }
    if (Test-Path -LiteralPath $AppDir) { [IO.Directory]::Move($AppDir, $previous) }
    try {
      [IO.Directory]::Move($staging, $AppDir)
    } catch {
      if (Test-Path -LiteralPath $previous) { [IO.Directory]::Move($previous, $AppDir) }
      throw
    }
    if (Test-Path -LiteralPath $previous) {
      try { Remove-Item -LiteralPath $previous -Recurse -Force }
      catch { Write-Warning "Close old Clanker-Code windows before removing $previous." }
    }
  } finally {
    if (Test-Path -LiteralPath $work) {
      try { Remove-Item -LiteralPath $work -Recurse -Force }
      catch { Write-Warning "Temporary installer files remain at $work." }
    }
  }

  Add-CommandPath $BinDir
  if ($npmBin) { Add-CommandPath $npmBin }
  Show-Step "Installed Clanker-Code $version at $BinDir\clanker.cmd"

  # Never install a browser or overwrite existing web preferences.
  if ($Browser -ne 'none') {
    try {
      $chrome = (Find-Program 'chrome.exe') -or (Find-Program 'msedge.exe') -or (Find-Program 'brave.exe') -or (Find-Program 'chromium.exe') -or
        (Test-Path -LiteralPath "$env:ProgramFiles\Google\Chrome\Application\chrome.exe") -or
        (Test-Path -LiteralPath "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe") -or
        (Test-Path -LiteralPath "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe")
      $firefox = (Find-Program 'firefox.exe') -or (Test-Path -LiteralPath "$env:ProgramFiles\Mozilla Firefox\firefox.exe")
      if ($Browser -eq 'auto') {
        $Browser = if ($chrome) { 'chromium' } elseif ($firefox) { 'firefox' } else { 'none' }
      }
      if (($Browser -eq 'chromium' -and $chrome) -or ($Browser -eq 'firefox' -and $firefox)) {
        $conf = Join-Path $env:APPDATA 'clanker-code'
        [IO.Directory]::CreateDirectory($conf) | Out-Null
        $webJson = Join-Path $conf 'web.json'
        if (-not (Test-Path -LiteralPath $webJson)) {
          [IO.File]::WriteAllText($webJson, (@{ engine = $Browser } | ConvertTo-Json -Compress))
        }
        $programs = [Environment]::GetFolderPath('Programs')
        $shell = New-Object -ComObject WScript.Shell
        $lnk = $shell.CreateShortcut((Join-Path $programs 'Clanker-Code.lnk'))
        $lnk.TargetPath = Join-Path $BinDir 'clanker-web.cmd'
        $lnk.WorkingDirectory = $env:USERPROFILE
        $lnk.WindowStyle = 7
        $lnk.Save()
        Write-Host 'Web app ready. Launch clanker-web or choose Clanker-Code in the Start menu.'
      } else {
        Write-Warning 'No matching browser found. You can still use clanker or clanker-web --no-window.'
      }
    } catch { Write-Warning "Optional browser setup skipped. $($_.Exception.Message)" }
  }
  if ($Harness -eq 'none') {
    Write-Host 'Use an existing harness or install one from the README. To add Codex, run:'
    Write-Host '  npm.cmd install -g @openai/codex @agentclientprotocol/codex-acp'
  }
  Write-Host 'Check your setup with clanker --doctor. From a project folder, run clanker and use /models to choose a model.'
  if ($Harness -ne 'dsh') { Write-Host 'Use /login to sign in or /connect for provider keys.' }
  if ($Harness -eq 'dsh') { Write-Host 'For DeepSeek, add your key with /connect.' }
} $PSScriptRoot
