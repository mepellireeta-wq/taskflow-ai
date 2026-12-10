# Cleanly restart TaskFlow Backend (8001) and Frontend (5173)
$ErrorActionPreference = "SilentlyContinue"

foreach ($port in 8001, 5173) {
    Get-NetTCPConnection -LocalPort $port | ForEach-Object {
        if ($_.OwningProcess -gt 0) {
            Stop-Process -Id $_.OwningProcess -Force
        }
    }
}

Start-Sleep -Milliseconds 500

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8001"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"

Write-Host "TaskFlow Backend (http://127.0.0.1:8001) and Frontend (http://localhost:5173) starting..."
