@echo off
chcp 65001 >nul
REM Kif wallet frontend (port 3100). Qatreh stays on 3000, so both can run together.
cd /d "%~dp0"
if not exist "node_modules" (
  echo Installing packages, first run only...
  call npm install || (pause & exit /b 1)
)
start "" cmd /c "timeout /t 8 >nul & start http://localhost:3100"
call npm run dev
