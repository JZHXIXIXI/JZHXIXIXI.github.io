@echo off
chcp 65001 >nul
set "SITE_DIR=%~dp0"
cd /d "%SITE_DIR%"
if "%~1"=="" (
  call npm run blog:sync
) else (
  call node scripts/sync-blog.mjs --scope "%~1"
)
if errorlevel 1 (
  echo.
  echo 博客同步未完成，请查看上面的原因。
  pause
  exit /b 1
)
call npm run docs:dev -- --open /blog/
