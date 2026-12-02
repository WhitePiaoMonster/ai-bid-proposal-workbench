@echo off
chcp 65001 >nul
setlocal
set "PKG=%~dp0..\01_作品与演示\AI投标技术方案生成工作台_面试作品包"
if not exist "%PKG%\source\scripts\verify-release.js" (
  echo [错误] 找不到作品包。
  echo 请确认 01_作品与演示 文件夹还在，并且没有被改名。
  pause
  exit /b 1
)
node -v >nul 2>nul
if errorlevel 1 (
  echo [错误] 没有检测到 Node.js。
  echo 请先安装 Node.js 18 或更高版本：https://nodejs.org/
  echo 安装完成后，重新双击本文件。
  pause
  exit /b 1
)
cd /d "%PKG%"
echo 正在运行完整复验。
echo 需要 Node.js、Playwright 和本机 Edge/Chrome。
echo 输出目录：.review\validation
echo.
node source\scripts\verify-release.js --out .\.review\validation
echo.
echo 退出码：%ERRORLEVEL%
echo 如果浏览器无法启动，请记录为环境阻塞，而不是通过。
pause
