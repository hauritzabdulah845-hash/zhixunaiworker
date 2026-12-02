@echo off
setlocal
set "ZXROOT="
for /d %%D in (E:\AI*) do if exist "%%D\zhixun-delivery\local-site\server.js" set "ZXROOT=%%D"
if not defined ZXROOT goto :eof
cd /d "%ZXROOT%"
rem Resolve node.exe explicitly: "node" is not always on PATH for non-interactive shells.
set "NODEEXE="
if exist "D:\Program Files\nodejs\node.exe" set "NODEEXE=D:\Program Files\nodejs\node.exe"
if not defined NODEEXE if exist "C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\node.exe" set "NODEEXE=C:\Users\Administrator\.workbuddy\binaries\node\versions\22.22.2-6\node.exe"
if not defined NODEEXE for /f "delims=" %%N in ('where node 2^>nul') do if not defined NODECMD set "NODEEXE=%%N" & set "NODECMD=1"
if not defined NODEEXE goto :eof
netstat -ano | findstr /c:"127.0.0.1:8791" | findstr /c:"LISTENING" >nul
if errorlevel 1 start "ZX-Business" /min "%NODEEXE%" zhixun-delivery\local-site\server.js
netstat -ano | findstr /c:"127.0.0.1:8787" | findstr /c:"LISTENING" >nul
if errorlevel 1 start "ZX-Center" /min "%NODEEXE%" zhixun-delivery\server\server.js
endlocal
