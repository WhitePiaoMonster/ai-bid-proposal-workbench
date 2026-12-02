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
echo Running full release verification.
echo Requires Node.js, Playwright and an installed Edge/Chrome.
echo Output: .review\validation
echo.
node source\scripts\verify-release.js --out .\.review\validation
echo.
echo Exit code: %ERRORLEVEL%
echo If the browser cannot start, record it as an environment block, not a pass.
pause
