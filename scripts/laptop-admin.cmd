@echo off
rem the part of setup that needs the windows "yes" box
set PORT=%1
if "%PORT%"=="" set PORT=3000

rem tablets on the same wifi may reach the server, nobody else
netsh advfirewall firewall delete rule name="yoeyar pos" >nul
netsh advfirewall firewall add rule name="yoeyar pos" dir=in action=allow protocol=TCP localport=%PORT% remoteip=localsubnet
if errorlevel 1 exit /b 1

rem never sleep, closing the lid does nothing
powercfg /change standby-timeout-ac 0
powercfg /change standby-timeout-dc 0
powercfg /change hibernate-timeout-ac 0
powercfg /change hibernate-timeout-dc 0
powercfg /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
powercfg /setdcvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
rem wifi card at full power, saving it makes tablets drop
powercfg /setacvalueindex SCHEME_CURRENT 19cbb8fa-5279-450e-9fac-8a3d5fedd0c1 12bbebe6-58d6-4636-95bb-3217ef867c1a 0
powercfg /setdcvalueindex SCHEME_CURRENT 19cbb8fa-5279-450e-9fac-8a3d5fedd0c1 12bbebe6-58d6-4636-95bb-3217ef867c1a 0
powercfg /setactive SCHEME_CURRENT
exit /b 0
