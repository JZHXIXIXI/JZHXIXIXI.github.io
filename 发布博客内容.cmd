@echo off
chcp 65001 >nul
set "SITE_DIR=%~dp0"
cd /d "%SITE_DIR%"
if "%~1"=="" (
  call npm run blog:publish
) else (
  call npm run blog:publish -- --blog-scope "%~1"
)
if errorlevel 1 (
  echo.
  echo 博客发布未完成，请查看上面的原因。笔记仍保存在源目录中。
  pause
  exit /b 1
)
echo.
echo 博客内容已推送。GitHub Actions 部署成功后即可打开网页查看。
pause
