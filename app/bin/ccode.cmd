@echo off
rem ccode for Windows (cmd): runs bin\ccode.ps1 with the same arguments.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ccode.ps1" %*
