@echo off
chcp 65001 >nul
cd /d "%~dp0"
call npm run notes:preview
if errorlevel 1 (
  echo.
  echo 预览未启动，请查看上面的原因。
  pause
  exit /b 1
)
