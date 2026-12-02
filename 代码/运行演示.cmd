@echo off
setlocal
set "PKG="
for /f "usebackq delims=" %%P in (`powershell -NoProfile -Command "$m = Get-ChildItem -LiteralPath '%~dp0..' -Recurse -Filter 'verify-links.js' -ErrorAction SilentlyContinue | Sort-Object {$_.FullName.Length} | Select-Object -First 1; if ($m) { $m.Directory.Parent.Parent.FullName }"`) do set "PKG=%%P"
if not defined PKG (
  echo [ERROR] Package folder not found.
  echo Expected a package folder containing source\scripts\verify-links.js
  pause
  exit /b 1
)
cd /d "%PKG%"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%i"
if not defined STAMP set "STAMP=manual"
echo Running demo with mock data. Output: runs\local-demo-%STAMP%
echo.
node "skills\bid-proposal-local\scripts\bid-tool.mjs" demo --out ".\runs\local-demo-%STAMP%"
echo.
echo ------------------------------------------------------------
echo Demo finished. Outputs are mock-only and labelled as such.
pause
