@echo off
rem the desktop icon points here. starts the server if needed and opens the browser as the owner
setlocal
cd /d "%~dp0.."
rem setup.cmd puts its own node here
if exist tools\node\node.exe set "PATH=%CD%\tools\node;%PATH%"
title yoeyar

where node >nul 2>nul
if errorlevel 1 (
  echo Node isn't installed on this laptop, see docs\shop-setup.md
  pause
  exit /b 1
)
where pnpm >nul 2>nul
if errorlevel 1 (
  echo pnpm isn't installed on this laptop. Run: npm install -g pnpm@10
  pause
  exit /b 1
)
if exist .next\BUILD_ID goto open

echo First time here, getting things ready. This takes a few minutes and needs internet.
call pnpm install --frozen-lockfile
if errorlevel 1 goto failed
call pnpm build
if errorlevel 1 goto failed

:open
node scripts\open-shop.mjs
if errorlevel 1 goto failed
exit /b 0

:failed
echo.
echo It didn't open, the reason is above.
pause
exit /b 1
