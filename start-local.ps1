# Local development preview only; does not change GitHub Pages or deploy anything.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Random-Hex([int]$Length) {
    $bytes = New-Object byte[] $Length
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return (($bytes | ForEach-Object { $_.ToString('x2') }) -join '')
}
function Check-Exit([string]$Step) {
    if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit $LASTEXITCODE)." }
}
if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22+ first.' }
if (-not (Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Install and start Docker Desktop first.' }
$nodeMajor = [int]((node.exe -p "process.versions.node.split('.')[0]"))
if ($nodeMajor -lt 22) { throw 'Node.js 22+ is required.' }
docker.exe compose version
Check-Exit 'Docker Compose'
docker.exe info --format '{{.ServerVersion}}'
Check-Exit 'Docker Desktop'
$envPath = Join-Path $PSScriptRoot 'backend\.env'
if (-not (Test-Path $envPath)) {
    $db = Random-Hex 24
    $invite = Random-Hex 32
    @(
        "POSTGRES_PASSWORD=$db",
        "DATABASE_URL=postgresql://ritm:$db@127.0.0.1:5432/ritm",
        "INVITE_SECRET=$invite",
        "HOST=127.0.0.1",
        "PORT=3100"
    ) | Set-Content -Path $envPath -Encoding ASCII
    Write-Host 'Local secrets created in backend/.env (ignored by Git).'
}
docker.exe compose --env-file backend/.env up -d --wait db
Check-Exit 'PostgreSQL'
Push-Location backend
try {
    npm.cmd ci --no-audit --no-fund
    Check-Exit 'npm ci'
    npm.cmd run db:deploy
    Check-Exit 'Database migration'
    npm.cmd run build
    Check-Exit 'Backend build'
    Write-Host 'Open http://127.0.0.1:3100/ in your browser. Ctrl+C stops the web server.'
    npm.cmd start
    Check-Exit 'Backend'
} finally { Pop-Location }
