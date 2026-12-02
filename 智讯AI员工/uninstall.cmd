@echo off
setlocal
set "DEST=%LOCALAPPDATA%\Programs\ZhixunAIEmployee"
taskkill /F /IM ZhixunAIEmployee.exe >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhixunAIEmployee" /f >nul 2>&1
powershell -NoProfile -Command "$p=[Environment]::GetFolderPath('Desktop')+'\ZhixunAIEmployee.lnk'; if(Test-Path $p){Remove-Item $p -Force}" >nul 2>&1
rmdir /S /Q "%DEST%" >nul 2>&1
endlocal
