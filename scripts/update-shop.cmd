@echo off
rem gets the latest code and builds it. the server has to be closed first.
rem data\ is never touched.
setlocal
cd /d "%~dp0.."
rem setup.cmd puts its own node here
if exist tools\node\node.exe set "PATH=%CD%\tools\node;%PATH%"
if "%PORT%"=="" set PORT=3000

node -e "require('net').connect(%PORT%,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"
if not errorlevel 1 (
  echo The server is still running on port %PORT%. Close its window first, then run this again.
  pause
  exit /b 1
)

git pull --ff-only || goto failed
call pnpm install --frozen-lockfile || goto failed
call pnpm build || goto failed

node scripts\open-shop.mjs --icon
echo.
echo Updated. Now open the shop again with the Yoe Yar icon on the desktop.
pause
exit /b 0

:failed
echo.
echo The update stopped, the error is above. Don't start the server until it's sorted. data\ wasn't touched.
pause
exit /b 1
