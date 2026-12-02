$ErrorActionPreference = 'SilentlyContinue'
$dest = Join-Path $env:LOCALAPPDATA 'Programs\ZhixunAIEmployee'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhixunAIEmployee'
New-Item -Path $key -Force | Out-Null
New-ItemProperty -Path $key -Name 'DisplayName' -Value '智讯AI员工' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'DisplayVersion' -Value '1.0.0' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'Publisher' -Value '智讯科技' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'InstallLocation' -Value $dest -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'DisplayIcon' -Value (Join-Path $dest 'ZhixunAIEmployee.exe') -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'UninstallString' -Value ('cmd.exe /d /c ""' + (Join-Path $dest 'uninstall.cmd') + '""') -PropertyType String -Force | Out-Null
New-ItemProperty -Path $key -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $key -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null
