@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1
title TRINETRA - Disaster Intelligence Control Launcher

:: --- Enable Windows VT ANSI colors & capture ESC character ---
powershell -NoProfile -Command "$null" >nul 2>&1
for /F %%A in ('echo prompt $E ^| cmd') do set "ESC=%%A"

:: --- TRINETRA 6-Stop Palette + Status Colors ---
set "C_RESET=%ESC%[0m"
set "C_BOLD=%ESC%[1m"
set "C_DIM=%ESC%[2m"
set "C_CANARY=%ESC%[38;2;255;208;47m"
set "C_AMBER=%ESC%[38;2;255;175;0m"
set "C_TANGERINE=%ESC%[38;2;255;130;5m"
set "C_CORAL=%ESC%[38;2;250;80;15m"
set "C_CRIMSON=%ESC%[38;2;225;5;0m"
set "C_GREEN=%ESC%[38;2;46;204;113m"
set "C_CYAN=%ESC%[38;2;56;189;248m"
set "C_WHITE=%ESC%[38;2;250;245;235m"
set "C_GRAY=%ESC%[38;2;160;155;145m"
set "BG_DARK=%ESC%[48;2;20;20;20m"

:: --- Resolve TRINETRA Project Root ---
if exist "%~dp0apps\command-centre\package.json" (
    set "PROJECT_DIR=%~dp0"
    if "!PROJECT_DIR:~-1!"=="\" set "PROJECT_DIR=!PROJECT_DIR:~0,-1!"
) else (
    set "PROJECT_DIR=C:\Users\bhaskar\Desktop\Ignite-Trinetra"
)

if not exist "%PROJECT_DIR%\apps\command-centre\package.json" (
    echo %C_CRIMSON%[ERROR] Could not locate TRINETRA project directory at:%C_RESET% %PROJECT_DIR%
    pause
    exit /b 1
)

set "LOG_DIR=%PROJECT_DIR%\logs"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%" >nul 2>&1

:: --- Resolve Python (prefer Python 3.11 with FastAPI/Uvicorn) & Node ---
set "PYTHON_EXE="
if exist "C:\Users\bhaskar\AppData\Local\Programs\Python\Python311\python.exe" (
    set "PYTHON_EXE=C:\Users\bhaskar\AppData\Local\Programs\Python\Python311\python.exe"
) else (
    for /f "delims=" %%P in ('where python 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%P"
    )
)

set "NODE_EXE="
if exist "C:\Program Files\nodejs\node.exe" (
    set "NODE_EXE=C:\Program Files\nodejs\node.exe"
) else (
    for /f "delims=" %%N in ('where node 2^>nul') do (
        if not defined NODE_EXE set "NODE_EXE=%%N"
    )
)

set "TRINETRA_PORTS=5175 5176 5177 8010 8005 8006 8007"

:: --- Support CLI arguments: start | kill | stop | restart | status | open ---
if /I "%~1"=="start"   call :START_ALL & exit /b 0
if /I "%~1"=="kill"    call :KILL_ALL  & exit /b 0
if /I "%~1"=="stop"    call :KILL_ALL  & exit /b 0
if /I "%~1"=="restart" call :RESTART_ALL & exit /b 0
if /I "%~1"=="status"  call :SHOW_STATUS & exit /b 0
if /I "%~1"=="open"    call :OPEN_BROWSER & exit /b 0

:MENU
cls
call :BANNER
call :SHOW_STATUS_COMPACT
echo.
echo   %C_CANARY%%C_BOLD%CONTROL MENU%C_RESET%
echo   %C_GRAY%------------------------------------------------------------------------%C_RESET%
echo   %C_GREEN%[1]%C_RESET% %C_WHITE%Start TRINETRA%C_RESET%       %C_GRAY%(Backend FastAPI x3 + Frontend Node x2 + L7 LB)%C_RESET%
echo   %C_CRIMSON%[2]%C_RESET% %C_WHITE%Kill / Stop TRINETRA%C_RESET% %C_GRAY%(Stop all TRINETRA ports: 5175-5177, 8005-8010)%C_RESET%
echo   %C_AMBER%[3]%C_RESET% %C_WHITE%Restart TRINETRA%C_RESET%     %C_GRAY%(Kill existing instances and start fresh)%C_RESET%
echo   %C_CYAN%[4]%C_RESET% %C_WHITE%Check Live Status%C_RESET%    %C_GRAY%(Inspect ports, PIDs, and /api/health)%C_RESET%
echo   %C_TANGERINE%[5]%C_RESET% %C_WHITE%Open in Browser%C_RESET%      %C_GRAY%(Launch http://127.0.0.1:5175/landing/index.html)%C_RESET%
echo   %C_GRAY%[0] Exit%C_RESET%
echo   %C_GRAY%------------------------------------------------------------------------%C_RESET%
echo.
set "CHOICE="
set /p "CHOICE=  %C_CANARY%Select option [0-5]: %C_RESET%"

if "%CHOICE%"=="1" (
    call :START_ALL
    echo.
    pause
    goto MENU
)
if "%CHOICE%"=="2" (
    call :KILL_ALL
    echo.
    pause
    goto MENU
)
if "%CHOICE%"=="3" (
    call :RESTART_ALL
    echo.
    pause
    goto MENU
)
if "%CHOICE%"=="4" (
    cls
    call :BANNER
    call :SHOW_STATUS
    echo.
    pause
    goto MENU
)
if "%CHOICE%"=="5" (
    call :OPEN_BROWSER
    goto MENU
)
if "%CHOICE%"=="0" (
    echo.
    echo   %C_CANARY%Exiting TRINETRA Control Launcher.%C_RESET%
    exit /b 0
)

echo.
echo   %C_CRIMSON%Invalid selection "%CHOICE%". Please enter 0-5.%C_RESET%
ping -n 3 127.0.0.1 >nul
goto MENU

:: ============================================================================
:BANNER
echo.
echo   %C_CANARY%  ████████╗██████╗ ██╗███╗   ██╗███████╗████████╗██████╗  █████╗ %C_RESET%
echo   %C_AMBER%  ╚══██╔══╝██╔══██╗██║████╗  ██║██╔════╝╚══██╔══╝██╔══██╗██╔══██╗%C_RESET%
echo   %C_TANGERINE%     ██║   ██████╔╝██║██╔██╗ ██║█████╗     ██║   ██████╔╝███████║%C_RESET%
echo   %C_CORAL%     ██║   ██╔══██╗██║██║╚██╗██║██╔══╝     ██║   ██╔══██╗██╔══██║%C_RESET%
echo   %C_CRIMSON%     ██║   ██║  ██║██║██║ ╚████║███████╗   ██║   ██║  ██║██║  ██║%C_RESET%
echo   %C_GRAY%     ╚═╝   ╚═╝  ╚═╝╚═╝╚═╝  ╚═══╝╚══════╝   ╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝%C_RESET%
echo   %C_WHITE%%C_BOLD%  TRINETRA — Andhra Pradesh Multimodal Disaster Intelligence Platform%C_RESET%
echo   %C_GRAY%  Workspace:%C_RESET% %C_CYAN%%PROJECT_DIR%%C_RESET%
echo.
goto :eof

:: ============================================================================
:START_ALL
echo.
echo   %C_CANARY%%C_BOLD%[START] Launching TRINETRA Backend, Frontend ^& Load Balancer...%C_RESET%

if not defined PYTHON_EXE (
    echo   %C_CRIMSON%[ERROR] Python executable not found! Install Python 3.11+ and retry.%C_RESET%
    goto :eof
)
if not defined NODE_EXE (
    echo   %C_CRIMSON%[ERROR] Node.js executable not found! Install Node.js 20+ and retry.%C_RESET%
    goto :eof
)

:: Ensure frontend dist exists for vite preview
if not exist "%PROJECT_DIR%\apps\command-centre\dist\index.html" (
    echo   %C_AMBER%[BUILD] Building Command Centre production bundle...%C_RESET%
    pushd "%PROJECT_DIR%\apps\command-centre"
    "%NODE_EXE%" ".\node_modules\vite\bin\vite.js" build
    popd
)

:: Start 3 Fusion FastAPI backend workers (8005, 8006, 8007)
for %%P in (8005 8006 8007) do (
    call :IS_PORT_UP %%P
    if "!PORT_UP!"=="1" (
        echo   %C_AMBER%[SKIP]%C_RESET% Backend FastAPI worker already listening on %C_CYAN%127.0.0.1:%%P%C_RESET%
    ) else (
        echo   %C_GREEN%[BOOT]%C_RESET% Starting Fusion FastAPI worker on %C_CYAN%127.0.0.1:%%P%C_RESET% ...
        powershell -NoProfile -Command "Start-Process -FilePath '%PYTHON_EXE%' -ArgumentList '-m','uvicorn','backend.app.fusion:app','--host','127.0.0.1','--port','%%P' -WorkingDirectory '%PROJECT_DIR%' -WindowStyle Hidden -RedirectStandardOutput '%LOG_DIR%\backend-%%P.out.log' -RedirectStandardError '%LOG_DIR%\backend-%%P.err.log'"
    )
)

:: Start 2 Frontend Command Centre Node workers (5176, 5177) pointing at Backend LB (:8010)
for %%P in (5176 5177) do (
    call :IS_PORT_UP %%P
    if "!PORT_UP!"=="1" (
        echo   %C_AMBER%[SKIP]%C_RESET% Frontend Node worker already listening on %C_CYAN%127.0.0.1:%%P%C_RESET%
    ) else (
        echo   %C_GREEN%[BOOT]%C_RESET% Starting Command Centre Node worker on %C_CYAN%127.0.0.1:%%P%C_RESET% ...
        powershell -NoProfile -Command "$env:FUSION_API_URL='http://127.0.0.1:8010'; Start-Process -FilePath '%NODE_EXE%' -ArgumentList '.\node_modules\vite\bin\vite.js','preview','--host','127.0.0.1','--port','%%P','--strictPort' -WorkingDirectory '%PROJECT_DIR%\apps\command-centre' -WindowStyle Hidden -RedirectStandardOutput '%LOG_DIR%\frontend-%%P.out.log' -RedirectStandardError '%LOG_DIR%\frontend-%%P.err.log'"
    )
)

:: Wait briefly for workers before starting Load Balancer
ping -n 3 127.0.0.1 >nul

:: Start Local L7 Load Balancer (Frontend :5175, Backend :8010)
call :IS_PORT_UP 5175
if "!PORT_UP!"=="1" (
    echo   %C_AMBER%[SKIP]%C_RESET% Load Balancer already listening on %C_CYAN%127.0.0.1:5175%C_RESET%
) else (
    echo   %C_GREEN%[BOOT]%C_RESET% Starting TRINETRA L7 Load Balancer ^(%C_CYAN%:5175%C_RESET% ^& %C_CYAN%:8010%C_RESET%^) ...
    powershell -NoProfile -Command "Start-Process -FilePath '%NODE_EXE%' -ArgumentList 'scripts\local-lb.mjs' -WorkingDirectory '%PROJECT_DIR%' -WindowStyle Hidden -RedirectStandardOutput '%LOG_DIR%\lb.out.log' -RedirectStandardError '%LOG_DIR%\lb.err.log'"
)

ping -n 3 127.0.0.1 >nul
echo.
call :SHOW_STATUS
echo.
echo   %C_GREEN%%C_BOLD%TRINETRA is ready!%C_RESET%
echo   %C_WHITE%Landing Portal:%C_RESET%  %C_CYAN%http://127.0.0.1:5175/landing/index.html%C_RESET%
echo   %C_WHITE%Command Centre:%C_RESET%  %C_CYAN%http://127.0.0.1:5175/%C_RESET%
echo   %C_WHITE%3D GIS Viewer:%C_RESET%   %C_CYAN%http://127.0.0.1:5175/gis-3d/viewer.html%C_RESET%
echo   %C_WHITE%LB Pool Status:%C_RESET%  %C_CYAN%http://127.0.0.1:5175/_lb/status%C_RESET%
call :WAIT_AND_OPEN_LANDING
goto :eof

:: ============================================================================
:OPEN_BROWSER
call :IS_PORT_UP 5175
if "!PORT_UP!"=="1" (
    call :WAIT_AND_OPEN_LANDING
) else (
    echo.
    echo   %C_AMBER%[INFO]%C_RESET% TRINETRA is offline. Starting services first...
    call :START_ALL
)
goto :eof

:: ============================================================================
:WAIT_AND_OPEN_LANDING
set "LANDING_URL=http://127.0.0.1:5175/landing/index.html"
echo.
echo   %C_CYAN%[OPEN]%C_RESET% Verifying Landing Portal readiness at %C_CYAN%!LANDING_URL!%C_RESET% ...
powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(15); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -Uri '%LANDING_URL%' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1" >nul 2>&1
if errorlevel 1 (
    echo   %C_AMBER%[WARN]%C_RESET% Landing Portal did not return HTTP 200 within 15s; opening %C_CYAN%!LANDING_URL!%C_RESET% anyway...
) else (
    echo   %C_GREEN%[OPEN]%C_RESET% Opening %C_CYAN%!LANDING_URL!%C_RESET% in your browser...
)
start "" "!LANDING_URL!"
goto :eof

:: ============================================================================
:KILL_ALL
echo.
echo   %C_CRIMSON%%C_BOLD%[KILL] Stopping all TRINETRA processes on ports: %TRINETRA_PORTS% ...%C_RESET%
set "KILLED_ANY=0"
for %%P in (%TRINETRA_PORTS%) do (
    for /f "tokens=5" %%A in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%%P  *0\.0\.0\.0:0  *LISTENING" /C:":%%P  *\[::\]:0  *LISTENING"') do (
        if not "%%A"=="0" (
            echo   %C_CORAL%[STOP]%C_RESET% Port %C_CYAN%%%P%C_RESET% ^(PID %%A^)
            taskkill /F /T /PID %%A >nul 2>&1
            set "KILLED_ANY=1"
        )
    )
)
if "%KILLED_ANY%"=="0" (
    echo   %C_GRAY%No active TRINETRA processes were running.%C_RESET%
) else (
    echo   %C_GREEN%[DONE] All TRINETRA backend, frontend ^& load balancer processes stopped.%C_RESET%
)
goto :eof

:: ============================================================================
:RESTART_ALL
echo.
echo   %C_AMBER%%C_BOLD%[RESTART] Cycling TRINETRA stack...%C_RESET%
call :KILL_ALL
ping -n 3 127.0.0.1 >nul
call :START_ALL
goto :eof

:: ============================================================================
:IS_PORT_UP
set "PORT_UP=0"
netstat -ano -p TCP 2>nul | findstr /R /C:":%~1  *0\.0\.0\.0:0  *LISTENING" /C:":%~1  *\[::\]:0  *LISTENING" >nul 2>&1
if not errorlevel 1 set "PORT_UP=1"
goto :eof

:: ============================================================================
:SHOW_STATUS_COMPACT
set "UP_COUNT=0"
for %%P in (%TRINETRA_PORTS%) do (
    call :IS_PORT_UP %%P
    if "!PORT_UP!"=="1" set /a UP_COUNT+=1
)
if "%UP_COUNT%"=="7" (
    echo   %C_GREEN%● STATUS: ALL 7 SERVICES ONLINE%C_RESET%  %C_GRAY%^(http://127.0.0.1:5175/landing/index.html^)%C_RESET%
    goto :eof
)
if "%UP_COUNT%"=="0" (
    echo   %C_CRIMSON%○ STATUS: OFFLINE ^(0/7 services running^)%C_RESET%
    goto :eof
)
echo   %C_AMBER%◐ STATUS: PARTIAL ^(%UP_COUNT%/7 services running^)%C_RESET%
goto :eof

:: ============================================================================
:SHOW_STATUS
echo   %C_CANARY%%C_BOLD%SERVICE PORT STATUS%C_RESET%
echo   %C_GRAY%------------------------------------------------------------------------%C_RESET%
call :PRINT_PORT 5175 "Frontend L7 Load Balancer   (Entrypoint)"
call :PRINT_PORT 5176 "Command Centre Node Worker 1 (vite preview)"
call :PRINT_PORT 5177 "Command Centre Node Worker 2 (vite preview)"
call :PRINT_PORT 8010 "Backend L7 Load Balancer    (Fusion Proxy)"
call :PRINT_PORT 8005 "Fusion FastAPI Worker 1     (uvicorn)"
call :PRINT_PORT 8006 "Fusion FastAPI Worker 2     (uvicorn)"
call :PRINT_PORT 8007 "Fusion FastAPI Worker 3     (uvicorn)"
echo   %C_GRAY%------------------------------------------------------------------------%C_RESET%
goto :eof

:PRINT_PORT
set "P_NUM=%~1"
set "P_LABEL=%~2"
set "P_PID="
for /f "tokens=5" %%A in ('netstat -ano -p TCP 2^>nul ^| findstr /R /C:":%P_NUM%  *0\.0\.0\.0:0  *LISTENING" /C:":%P_NUM%  *\[::\]:0  *LISTENING"') do (
    if not defined P_PID set "P_PID=%%A"
)
if defined P_PID (
    echo   %C_GREEN%[ONLINE ]%C_RESET%  :!P_NUM!  %C_WHITE%!P_LABEL!%C_RESET%  %C_GRAY%^(PID !P_PID!^)%C_RESET%
) else (
    echo   %C_CRIMSON%[OFFLINE]%C_RESET%  :!P_NUM!  %C_GRAY%!P_LABEL!%C_RESET%
)
goto :eof
