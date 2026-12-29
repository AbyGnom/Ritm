@echo off
setlocal
chcp 65001 >nul
title Ritm - local preview
where node.exe >nul 2>nul
if errorlevel 1 goto node_install
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 goto node_install
where docker.exe >nul 2>nul
if errorlevel 1 goto docker_install
rem Works from the repository OR as a standalone first-run download.
if exist "%~dp0tools\start-local.mjs" (
  set "RITM_DIR=%~dp0"
  goto run
)
set "RITM_DIR=%LOCALAPPDATA%\Ritm\ritm-phase1"
if exist "%RITM_DIR%\tools\start-local.mjs" goto run
if exist "%RITM_DIR%" goto incomplete
 echo Downloading the backend preview from AbyGnom/Ritm on GitHub...
 powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $target=$env:RITM_DIR; $parent=Split-Path -Parent $target; New-Item -ItemType Directory -Force -Path $parent | Out-Null; $stage=Join-Path $parent ('download-'+[Guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $stage | Out-Null; try { $zip=Join-Path $stage 'project.zip'; Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/AbyGnom/Ritm/archive/refs/heads/backend/phase-1.zip' -OutFile $zip; Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $stage 'src'); $dirs=@(Get-ChildItem -LiteralPath (Join-Path $stage 'src') -Directory); if ($dirs.Count -ne 1 -or -not (Test-Path -LiteralPath (Join-Path $dirs[0].FullName 'tools\start-local.mjs'))) { throw 'Unexpected archive contents.' }; if (Test-Path -LiteralPath $target) { throw 'Target already exists; nothing overwritten.' }; Move-Item -LiteralPath $dirs[0].FullName -Destination $target } finally { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }"
if errorlevel 1 goto failure
:run
 echo Project: "%RITM_DIR%"
 node.exe "%RITM_DIR%\tools\start-local.mjs"
if errorlevel 1 goto failure
 goto done
:node_install
 echo Node.js 22 or newer is required. Install an LTS Windows version, then run this file again.
 start "" "https://nodejs.org/en/download/"
 goto done
:docker_install
 echo Docker Desktop with Compose is required. Install it, finish WSL 2 setup if requested, then run this file again.
 start "" "https://docs.docker.com/desktop/setup/install/windows-install/"
 goto done
:incomplete
 echo The folder "%RITM_DIR%" already exists but does not contain the launcher. Nothing was overwritten.
 goto failure
:failure
 echo.
 echo Ritm could not start. Copy the error above or send a screenshot. No XAMPP files were changed.
 pause
 exit /b 1
:done
 pause
 exit /b 0
