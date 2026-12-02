@echo off
chcp 65001 >nul
setlocal
set "PKG=%~dp0..\01_作品与演示\AI投标技术方案生成工作台_面试作品包"
if not exist "%PKG%\source\scripts\verify-links.js" (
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
set "BID_TEST_TMP=%TEMP%\bid-proposal-tests-%RANDOM%"
echo [1/2] 检查相对链接……
node source\scripts\verify-links.js
if errorlevel 1 goto :failed
echo.
echo [2/2] 运行全部 CLI 测试……
node --test skills\bid-proposal-local\tests\bid-tool.test.mjs skills\bid-proposal-local\tests\llm-run.test.mjs
if errorlevel 1 goto :failed
echo.
echo 全部检查通过。
pause
exit /b 0

:failed
echo.
echo 检查失败，请查看上面的错误信息。
pause
exit /b 1
