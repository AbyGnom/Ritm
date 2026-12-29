# Local development preview only. Use Ritm-Start.cmd for first-time Windows setup.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
    throw 'Install Node.js 22+ first: https://nodejs.org/en/download/'
}
& node.exe (Join-Path $PSScriptRoot 'tools/start-local.mjs')
exit $LASTEXITCODE
