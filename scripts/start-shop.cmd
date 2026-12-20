@echo off
rem runs the shop server and starts it again 5 seconds after it stops.
rem port 3000, or set PORT first for another one
setlocal
cd /d "%~dp0.."
rem setup.cmd puts its own node here
if exist tools\node\node.exe set "PATH=%CD%\tools\node;%PATH%"
if "%PORT%"=="" set PORT=3000
title yoeyar server, port %PORT%

if not exist .next\BUILD_ID (
  echo There's no build yet. Run scripts\update-shop.cmd or pnpm build first.
  pause
  exit /b 1
)
node -e "require('net').connect(%PORT%,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"
if not errorlevel 1 (
  echo Something is already running on port %PORT%. The server is probably open in another window.
  pause
  exit /b 1
)

if not exist data mkdir data
node scripts\open-shop.mjs --icon
echo yoeyar server on port %PORT%. Keep this window open. Log: data\server.log
node scripts\address.mjs

:again
rem keep one old log so it doesn't grow forever
if exist data\server.log for %%f in (data\server.log) do if %%~zf GTR 5000000 move /y data\server.log data\server.old.log >nul
echo %date% %time% starting on port %PORT%>> data\server.log
call pnpm start -p %PORT% -H 0.0.0.0 >> data\server.log 2>&1
echo %date% %time% stopped with code %errorlevel%, starting again in 5 seconds>> data\server.log
echo %time% server stopped, starting again in 5 seconds
rem timeout won't wait when there's no keyboard (started from a service or a pipe), ping always does
ping -n 6 127.0.0.1 >nul
goto again
