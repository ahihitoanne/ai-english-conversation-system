@echo off
docker info >nul 2>&1
if not errorlevel 1 exit /b 0

if exist "C:\Program Files\Docker\Docker\Docker Desktop.exe" (
    echo   -- Docker Desktop chua mo. Dang tu dong khoi dong Docker Desktop...
    start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
) else (
    echo [LOI] Khong tim thay Docker Desktop. Hay cai hoac mo Docker Desktop thu cong!
    exit /b 1
)

set /a WAIT_DOCKER=0
:wait_docker_loop
docker info >nul 2>&1
if not errorlevel 1 exit /b 0
set /a WAIT_DOCKER+=1
if %WAIT_DOCKER% GEQ 45 (
    echo [LOI] Cho Docker Desktop qua lau - 90 giay. Hay mo Docker Desktop va thu lai.
    exit /b 1
)
echo   -- Dang cho Docker Engine san sang %WAIT_DOCKER%/45...
timeout /t 2 /nobreak >nul
goto wait_docker_loop

