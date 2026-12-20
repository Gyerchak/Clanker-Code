@echo off
setlocal
powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "result=%ERRORLEVEL%"
rem Explorer closes its console immediately. Never block automation or a shell.
if /i "%~1"=="/quiet" goto done
if defined CI goto done
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "if ([Console]::IsInputRedirected) { exit 1 }; $cmdPid = (Get-CimInstance Win32_Process -Filter ('ProcessId=' + $PID)).ParentProcessId; $owner = (Get-CimInstance Win32_Process -Filter ('ProcessId=' + $cmdPid)).ParentProcessId; if ((Get-Process -Id $owner).Name -eq 'explorer') { exit 0 }; exit 1" >nul 2>&1
if not errorlevel 1 pause
:done
exit /b %result%
