@echo off
chcp 65001 >nul
setlocal
set "PKG=%~dp0..\01_作品与演示\AI投标技术方案生成工作台_面试作品包"
if not exist "%PKG%\skills\bid-proposal-local\scripts\bid-tool.mjs" (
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
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%i"
if not defined STAMP set "STAMP=manual"
echo 正在用模拟数据运行演示……
echo 输出目录：runs\local-demo-%STAMP%
echo.
node "skills\bid-proposal-local\scripts\bid-tool.mjs" demo --out ".\runs\local-demo-%STAMP%"
if errorlevel 1 (
  echo.
  echo [错误] 运行失败，请把上面的错误信息发给开发人员。
  pause
  exit /b 1
)
echo.
echo ------------------------------------------------------------
echo 演示完成。输出都是模拟数据，仅用于展示。
pause
