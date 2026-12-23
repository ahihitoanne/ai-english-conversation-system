@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === VocabTalk - Starting Local Dev Stack [PostgreSQL Docker + Local Python/Next] ===

echo [1/3] Dam bao Docker Desktop chay va bat PostgreSQL + Adminer...
call "%~dp0_ensure_docker.bat"
if errorlevel 1 (
    pause
    exit /b 1
)
docker compose stop backend >nul 2>&1
docker compose up -d --wait db adminer
if errorlevel 1 (
    echo [LOI] Khong bat duoc PostgreSQL tren Docker!
    pause
    exit /b 1
)

docker compose up -d languagetool
if errorlevel 1 echo [WARN] LanguageTool unavailable. Local grammar rules still work.
echo [2/3] Starting FastAPI Backend + AI Engine locally on port 8000...
core_backend\.venv\Scripts\python.exe core_backend\setup_speaker.py
if errorlevel 1 echo [WARN] Speaker filter unavailable.
start "VocabTalk Backend" cmd /k "core_backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir core_backend --reload --port 8000"

echo [3/3] Starting Next.js Frontend locally on port 3000...
start "VocabTalk Frontend" cmd /k "npm --prefix frontend run dev"

echo.
echo === All services started! ===
echo   Frontend : http://localhost:3000
echo   Backend  : http://localhost:8000
echo   API Docs : http://localhost:8000/docs
echo   DB Admin : http://localhost:8080
echo.
pause
