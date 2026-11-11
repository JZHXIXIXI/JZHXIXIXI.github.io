@echo off
chcp 65001 >nul
cd /d "%~dp0"
call npm run notes:publish
if errorlevel 1 (
  echo.
  echo 发布未完成，请查看上面的原因。笔记仍保存在本地。
  pause
  exit /b 1
)
echo.
echo 已推送。GitHub Actions 部署成功后即可打开网页查看。
pause
