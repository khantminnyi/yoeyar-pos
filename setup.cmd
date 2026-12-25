@echo off
rem sets up the shop laptop, needs nothing installed first. double click it on the usb stick.
rem running it again updates, the desktop icon does that by itself too. orders, menu and staff in data\ stay as they are.
setlocal
title yoeyar setup
set NODE=v26.15.1
set "FROM=%~dp0"
set "TO=C:\yoeyar-pos"
if not "%YY_TO%"=="" set "TO=%YY_TO%"
if "%PORT%"=="" set PORT=3000

if "%FROM:~3%"=="" (
  echo These files are loose on the stick. Put them in a folder on it, like yoeyar-usb, and run setup.cmd from there.
  goto failed
)
if exist "%TO%\.git" (
  echo %TO% is a git folder. Use scripts\update-shop.cmd in there instead.
  goto failed
)
if exist "%TO%" if not exist "%TO%\.setup" (
  echo There's already a folder called %TO% that isn't from this setup. Rename it and try again.
  goto failed
)

:running
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  if not "%YY_AUTO%"=="" (
    echo The server is still running, the update can't go in.
    goto failed
  )
  echo The shop is open right now. Close the small black server window, then press a key here.
  pause >nul
  goto running
)

echo [1/5] copying to %TO%
if not exist "%TO%" mkdir "%TO%" || goto failed
echo made by setup.cmd> "%TO%\.setup"
rem the old version stays in tools\previous until the new one works, so a failed update can put it back
set SNAP=
if not exist "%TO%\.next\BUILD_ID" goto snapped
if not exist "%TO%\node_modules" goto snapped
if exist "%TO%\tools\previous" rmdir /s /q "%TO%\tools\previous"
if exist "%TO%\tools\previous-modules" rmdir /s /q "%TO%\tools\previous-modules"
robocopy "%TO%" "%TO%\tools\previous" /MIR /XD "%TO%\data" "%TO%\tools" "%TO%\node_modules" /R:2 /W:2 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto failed
rem moved and not copied, pnpm links in there only work from where they were made
move "%TO%\node_modules" "%TO%\tools\previous-modules" >nul || goto failed
set SNAP=1
:snapped
if /i "%FROM%"=="%TO%\" goto copied
robocopy "%FROM%." "%TO%" /MIR /XD "%FROM%data" "%TO%\data" "%FROM%tools" "%TO%\tools" node_modules .next .git /XF .setup .usb .version .env* next-env.d.ts /R:2 /W:2 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto failed
:copied
cd /d "%TO%" || goto failed

echo [2/5] node
if exist tools\node\node.exe goto hasnode
if not exist tools mkdir tools
if exist tools\node rmdir /s /q tools\node
set "ZIP=%FROM%tools\node.zip"
if not exist "%ZIP%" (
  set "ZIP=%TO%\tools\node.zip"
  curl -fL -o "%TO%\tools\node.zip" https://nodejs.org/dist/%NODE%/node-%NODE%-win-x64.zip || goto failed
)
"%SystemRoot%\System32\tar.exe" -xf "%ZIP%" -C tools || goto failed
move /y tools\node-%NODE%-win-x64 tools\node >nul || goto failed
:hasnode
set "PATH=%TO%\tools\node;%PATH%"

node scripts\setup.mjs "%FROM%."
if errorlevel 1 goto failed
if exist "%TO%\tools\previous" rmdir /s /q "%TO%\tools\previous"
if exist "%TO%\tools\previous-modules" rmdir /s /q "%TO%\tools\previous-modules"
echo.
rem the icon's own update closes when it worked, nobody is watching it
if "%YY_AUTO%"=="" pause
exit /b 0

:failed
echo.
if "%SNAP%"=="1" (
  echo Putting the old version back.
  if exist "%TO%\node_modules" rmdir /s /q "%TO%\node_modules"
  move "%TO%\tools\previous-modules" "%TO%\node_modules" >nul
  robocopy "%TO%\tools\previous" "%TO%" /MIR /XD "%TO%\data" "%TO%\tools" "%TO%\node_modules" /R:2 /W:2 /NFL /NDL /NJH /NJS /NP >nul
)
if "%YY_AUTO%"=="" goto told
rem the icon won't try this version again, and the shop has to come back without anyone here
if not "%YY_VERSION%"=="" echo %YY_VERSION%> "%TO%\data\update-failed"
del "%TO%\data\updating" 2>nul
set "YY_NO_UPDATE=1"
if exist "%TO%\tools\node\node.exe" cd /d "%TO%" && "%TO%\tools\node\node.exe" scripts\open-shop.mjs
echo.
echo The update didn't work and the old version is open again. Send a photo of this window.
pause
exit /b 1
:told
echo Setup stopped, the reason is above. Fix it and run this again, orders and menu are kept.
pause
exit /b 1
