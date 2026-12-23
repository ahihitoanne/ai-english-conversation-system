@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ======================================================================
echo   VOCABTALK - 1-CLICK DOCKER SETUP [PostgreSQL + Core Backend + AI]
echo ======================================================================
echo.

echo [1/3] Kiem tra Docker Desktop...
call "%~dp0_ensure_docker.bat"
if errorlevel 1 (
    pause
    exit /b 1
)
echo   [OK] Docker Engine da san sang!
echo.

echo [2/3] Build va khoi chay PostgreSQL + Adminer + Core Backend + AI Engine...
docker compose up -d --build --wait --wait-timeout 120
if errorlevel 1 (
    echo [LOI] Khoi chay Docker that bai! Xem log bang lenh: docker logs vocabtalk_backend
    pause
    exit /b 1
)

echo.
echo [3/3] Tat ca dich vu Docker da san sang - healthy!
echo   - Backend API va AI Engine : http://localhost:8000
echo   - Swagger Docs [Test API]  : http://localhost:8000/docs
echo   - Health Check             : http://localhost:8000/health
echo   - Adminer [Xem DB Postgres]: http://localhost:8080
echo.
echo   * Xem log realtime   : docker logs -f vocabtalk_backend
echo   * Chay test Sprint 4 : docker exec -it vocabtalk_backend python /app/core_backend/test_sprint4.py
echo   * Chay test Sprint 3 : docker exec -it vocabtalk_backend python /app/core_backend/test_sprint3.py
echo   * Chay test Sprint1-2: docker exec -it vocabtalk_backend python /app/core_backend/test_sprint1_sprint2.py
echo.
pause
