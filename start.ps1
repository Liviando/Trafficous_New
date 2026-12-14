# Starts Trafficous (backend + built frontend) and opens the browser.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)

if (-not (Test-Path "frontend\dist\index.html")) {
    Write-Host "Frontend build not found - building it first..."
    Push-Location frontend
    npm install
    npm run build
    Pop-Location
}

Start-Process "http://127.0.0.1:8000"
Write-Host "Trafficous is starting on http://127.0.0.1:8000 (press Ctrl+C to stop)"
Push-Location backend
try {
    ..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
}
finally {
    Pop-Location
}
