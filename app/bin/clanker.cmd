@echo off
rem clanker for Windows (cmd): runs bin\clanker.ps1 with the same arguments.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0clanker.ps1" %*
