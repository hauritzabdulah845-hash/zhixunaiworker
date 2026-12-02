@echo off
setlocal
set "DEST=%LOCALAPPDATA%\Programs\ZhixunAIEmployee"
if not exist "%DEST%" mkdir "%DEST%"
xcopy /E /I /Y /Q /H "%~dp0app\*" "%DEST%\" >nul
copy /Y "%~dp0uninstall.cmd" "%DEST%\uninstall.cmd" >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0register.ps1" >nul 2>&1
powershell -NoProfile -Command "$p=[Environment]::GetFolderPath('Desktop')+'\ZhixunAIEmployee.lnk'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); $s.TargetPath='%DEST%\ZhixunAIEmployee.exe'; $s.WorkingDirectory='%DEST%'; $s.IconLocation='%DEST%\resources\app-icon.ico'; $s.Save()" >nul 2>&1
start "" "%DEST%\ZhixunAIEmployee.exe"
endlocal
