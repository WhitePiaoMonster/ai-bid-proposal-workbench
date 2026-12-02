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
set "BID_TEST_TMP=%TEMP%\bid-proposal-tests-%RANDOM%"
echo [1/2] Checking relative links...
node source\scripts\verify-links.js
if errorlevel 1 goto :failed
echo.
echo [2/2] Running CLI tests...
node --test skills\bid-proposal-local\tests\bid-tool.test.mjs
if errorlevel 1 goto :failed
echo.
echo All checks passed.
pause
exit /b 0

:failed
echo.
echo Checks FAILED. Review the output above.
pause
exit /b 1
