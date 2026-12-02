@echo off
chcp 65001 >nul
setlocal
set "DEMO=%~dp0..\01_作品与演示\AI投标技术方案生成工作台_面试作品包\demo.html"
if not exist "%DEMO%" (
  echo [错误] 找不到交互演示文件。
  echo 预期位置：01_作品与演示\AI投标技术方案生成工作台_面试作品包\demo.html
  echo 请确认 01_作品与演示 文件夹没有被移动或改名。
  pause
  exit /b 1
)
echo 正在用默认浏览器打开交互演示……
start "" "%DEMO%"
