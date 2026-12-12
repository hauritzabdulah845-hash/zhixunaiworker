'use strict'
// 生成可双击安装的 Windows 安装包：使用本项目自带的干净 Electron 运行时，不读取任何第三方客户端。
// 用法：node scripts/build-installer.js [版本号]
// 产物：dist/ZhixunAIEmployeeSetup-<版本>-<随机号>.exe
//
// 构建时会：
//  1. 复制干净运行时并重新生成 app.asar（品牌、端点全部来自本项目）
//  2. 用 rcedit 重写主程序 PE 版本资源与图标，清除二进制里原厂商的产品名/公司名
//  3. 生成安装脚本、卸载脚本与 HKCU 卸载注册表项，使「程序和功能」里显示为智讯AI员工
//  4. 用 7-Zip 自解压包封装；官方 SFX 模块不自动执行脚本，解压后运行 install.cmd 完成安装
//
// 前置条件（必须在 Windows 上执行，见下方预检清单）：
//  - runtime/ZhixunAIEmployee.exe（被 .gitignore 的 *.exe 排除，需本机补入，三种获取方式见预检输出）
//  - 7-Zip：环境变量 ZX_7Z 指向 7z.exe，或装在默认位置 / PATH 里
//  - 依赖已安装：cd zhixun-delivery && npm install

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const VERSION = process.argv[2] || '1.0.0'
const RUNTIME_SRC = path.join(ROOT, 'runtime')
const MAIN_EXE = 'ZhixunAIEmployee.exe'
const ASAR_CLI = path.join(ROOT, 'node_modules', 'asar', 'bin', 'asar.js')
const BUILD = path.join(os.tmpdir(), 'zx-ai-employee-' + crypto.randomBytes(4).toString('hex'))
const APP = path.join(BUILD, 'app')
const ASAR_STAGE = path.join(BUILD, 'asarsrc')
const OUT_EXE = path.join(BUILD, 'output', 'ZhixunAIEmployeeSetup.exe')
const DIST = path.join(ROOT, 'dist')
const IS_WIN = process.platform === 'win32'

// 7-Zip 定位：原先写死 C:/Temp/dyre/7zipfull/7z.exe，换台机器就构建不了。
// 现在按 环境变量 → 历史路径（兼容旧机器）→ 常见安装位置 → PATH 依次找。
function findSevenZip() {
  const env = String(process.env.ZX_7Z || process.env.SEVENZIP || '').trim()
  if (env) return { cmd: env, where: '环境变量 ZX_7Z/SEVENZIP' }
  const legacy = 'C:/Temp/dyre/7zipfull/7z.exe'
  const candidates = [
    legacy,
    'C:/Program Files/7-Zip/7z.exe',
    'C:/Program Files (x86)/7-Zip/7z.exe',
    path.join(os.homedir(), 'scoop/apps/7zip/current/7z.exe')
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) return { cmd: c, where: c === legacy ? '历史路径（旧开发机）' : '默认安装位置' }
  }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    for (const name of ['7z.exe', '7z', '7za.exe', '7za']) {
      const p = path.join(dir, name)
      if (fs.existsSync(p)) return { cmd: p, where: 'PATH' }
    }
  }
  return { cmd: '', where: '' }
}
const SEVENZIP = findSevenZip()

function die(msg) { console.error('[构建失败] ' + msg); process.exit(1) }
function ensure(p) { fs.mkdirSync(p, { recursive: true }) }
function readJson(p, fallback = {}) { try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return fallback } }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') }
// 本环境下 fs.cpSync 处理中文源路径会异常退出，改用逐文件读写。
function copyDir(src, dest) {
  ensure(dest)
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name)
    const to = path.join(dest, name)
    if (fs.statSync(from).isDirectory()) copyDir(from, to)
    else fs.copyFileSync(from, to)
  }
}

console.log('[step0] 脚本启动')

// ---- 预检：一次性列出全部缺失项，避免「改一处、跑一次、只报第一个错」 ----
const problems = []
if (!IS_WIN) {
  problems.push(
    '当前平台是 ' + process.platform + '，安装包只能在 Windows 上构建：' +
    'sanitize 步骤要用 rcedit 改 PE 版本资源（Windows exe），' +
    '7-Zip 的 -sfx 也需要 Windows 自解压模块。')
}
const mainExe = path.join(RUNTIME_SRC, MAIN_EXE)
if (!fs.existsSync(mainExe)) {
  problems.push(
    '缺少干净运行时主程序：' + mainExe + '\n' +
    '      （.gitignore 的 *.exe 规则使它永不入库，必须在本机补入。三种获取方式任选其一：）\n' +
    '      A. 从已安装的客户端拷贝  %LOCALAPPDATA%\\Programs\\ZhixunAIEmployee\\' + MAIN_EXE + '\n' +
    '      B. 从旧安装包解出        7z x ZhixunAIEmployeeSetup-*.exe  →  app\\' + MAIN_EXE + '\n' +
    '      C. 最干净的做法：下载官方 electron-v<版本>-win32-x64.zip，把 electron.exe 改名为 ' + MAIN_EXE + '\n' +
    '         （品牌由 sanitize-runtime.mjs 用 rcedit 重写，不带任何第三方厂商信息）')
}
if (!SEVENZIP.cmd) {
  problems.push(
    '找不到 7-Zip。任选其一：设置环境变量 ZX_7Z 指向 7z.exe（如 set ZX_7Z=C:\\Program Files\\7-Zip\\7z.exe），' +
    '或安装 7-Zip 到默认位置，或把 7z 所在目录加进 PATH。')
}
if (!fs.existsSync(ASAR_CLI)) {
  problems.push('缺少 asar 依赖：在 zhixun-delivery 目录执行 npm install（或 npm i --no-save asar）。')
}
if (!fs.existsSync(path.join(ROOT, 'scripts', 'sanitize-runtime.mjs'))) {
  problems.push('缺少 scripts/sanitize-runtime.mjs（主程序资源清理脚本）。')
}
if (!fs.existsSync(path.join(ROOT, 'client', 'src', 'main', 'index.js')) ||
    !fs.existsSync(path.join(ROOT, 'client', 'src', 'preload', 'index.js'))) {
  problems.push('缺少 client/src/main 或 client/src/preload 下的客户端源码。')
}
if (!fs.existsSync(path.join(ROOT, 'updater', 'zx-updater.js'))) {
  problems.push('缺少 updater/zx-updater.js（更新器，会打进 app.asar）。')
}
if (!fs.existsSync(path.join(RUNTIME_SRC, 'resources', 'app-icon.ico'))) {
  problems.push('缺少 runtime/resources/app-icon.ico（品牌图标，sanitize 与桌面快捷方式都要用）。')
}
if (!fs.existsSync(path.join(DIST, 'brand-config.json'))) {
  problems.push('缺少 dist/brand-config.json：先跑 node scripts/pack.js ' + VERSION + ' dist')
}

if (problems.length) {
  console.error('[构建失败] 预检未通过，需先补齐以下 ' + problems.length + ' 项：\n')
  problems.forEach((p, i) => console.error('  ' + (i + 1) + '. ' + p + '\n'))
  console.error('补齐后重新执行：node scripts/build-installer.js ' + VERSION)
  process.exit(1)
}
console.log('[step0] 预检通过 ｜ 7-Zip：' + SEVENZIP.cmd + '（' + SEVENZIP.where + '）')

ensure(APP); ensure(ASAR_STAGE); ensure(path.dirname(OUT_EXE)); ensure(DIST)

// 1. 复制干净运行时
copyDir(RUNTIME_SRC, APP)
console.log('[step1] 运行时复制完成')

// 1.5 清理主程序内嵌的 PE 版本资源与图标，确保二进制里没有原厂商信息
const sanitize = spawnSync(process.execPath,
  ['scripts/sanitize-runtime.mjs', path.join(APP, MAIN_EXE), VERSION],
  { encoding: 'utf-8', cwd: ROOT, windowsHide: true, timeout: 300000 })
if (sanitize.status !== 0) die('主程序资源清理失败：' + (sanitize.stderr || sanitize.stdout))
console.log('[step1.5] 主程序 PE 版本资源与图标已清理')

// 2. 组装客户端 asar 源码
ensure(path.join(ASAR_STAGE, 'src', 'main'))
ensure(path.join(ASAR_STAGE, 'src', 'preload'))
ensure(path.join(ASAR_STAGE, 'updater'))
for (const rel of ['src/main/index.js', 'src/preload/index.js']) {
  fs.writeFileSync(path.join(ASAR_STAGE, rel), fs.readFileSync(path.join(ROOT, 'client', rel)))
}
fs.writeFileSync(path.join(ASAR_STAGE, 'updater', 'zx-updater.js'),
  fs.readFileSync(path.join(ROOT, 'updater', 'zx-updater.js')))
const config = readJson(path.join(ROOT, 'server', 'data', 'config.json'))
const center = config.updateEndpoint || 'http://127.0.0.1:8787'
fs.writeFileSync(path.join(ASAR_STAGE, 'package.json'), JSON.stringify({
  name: 'zhixun-ai-employee', version: VERSION, productName: '智讯AI员工',
  author: '智讯科技', main: 'src/main/index.js'
}, null, 2) + '\n')
fs.writeFileSync(path.join(ASAR_STAGE, 'runtime.json'), JSON.stringify({
  center, tenant: process.env.ZX_TENANT || '', channel: 'stable',
  builtAt: new Date().toISOString(), buildId: crypto.randomBytes(3).toString('hex')
}, null, 2) + '\n')

console.log('[step2] asar 源码就绪，开始打包')
const asar = spawnSync(process.execPath,
  ['node_modules/asar/bin/asar.js', 'pack', ASAR_STAGE, path.join(APP, 'resources', 'app.asar')],
  { encoding: 'utf-8', cwd: ROOT })
if (asar.status !== 0) die('asar 打包失败：' + (asar.stderr || asar.stdout))

// 3. 品牌与版本信息
fs.copyFileSync(path.join(DIST, 'brand-config.json'), path.join(APP, 'resources', 'brand-config.json'))
fs.writeFileSync(path.join(APP, 'resources', 'asar-version.json'), JSON.stringify({
  version: VERSION, buildTime: new Date().toISOString(), center
}, null, 2))
fs.writeFileSync(path.join(APP, 'resources', 'exe-version.json'), JSON.stringify({
  version: VERSION, productName: '智讯AI员工', company: '智讯科技'
}, null, 2))

// 4. 安装脚本（ASCII 内容，避免编码问题）
fs.writeFileSync(path.join(BUILD, 'install.cmd'), [
  '@echo off',
  'setlocal',
  'set "DEST=%LOCALAPPDATA%\\Programs\\ZhixunAIEmployee"',
  'if not exist "%DEST%" mkdir "%DEST%"',
  'xcopy /E /I /Y /Q /H "%~dp0app\\*" "%DEST%\\" >nul',
  'copy /Y "%~dp0uninstall.cmd" "%DEST%\\uninstall.cmd" >nul',
  'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0register.ps1" >nul 2>&1',
  'powershell -NoProfile -Command "$p=[Environment]::GetFolderPath(\'Desktop\')+\'\\ZhixunAIEmployee.lnk\'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); $s.TargetPath=\'%DEST%\\' + MAIN_EXE + '\'; $s.WorkingDirectory=\'%DEST%\'; $s.IconLocation=\'%DEST%\\resources\\app-icon.ico\'; $s.Save()" >nul 2>&1',
  'start "" "%DEST%\\' + MAIN_EXE + '"',
  'endlocal'
].join('\r\n') + '\r\n', 'ascii')

// 4.1 注册 HKCU 卸载项（UTF-8 BOM，保证 PowerShell 5.1 正确读取中文）
fs.writeFileSync(path.join(BUILD, 'register.ps1'), '\uFEFF' + [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "$dest = Join-Path $env:LOCALAPPDATA 'Programs\\ZhixunAIEmployee'",
  "$key = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ZhixunAIEmployee'",
  'New-Item -Path $key -Force | Out-Null',
  "New-ItemProperty -Path $key -Name 'DisplayName' -Value '智讯AI员工' -PropertyType String -Force | Out-Null",
  `New-ItemProperty -Path $key -Name 'DisplayVersion' -Value '${VERSION}' -PropertyType String -Force | Out-Null`,
  "New-ItemProperty -Path $key -Name 'Publisher' -Value '智讯科技' -PropertyType String -Force | Out-Null",
  "New-ItemProperty -Path $key -Name 'InstallLocation' -Value $dest -PropertyType String -Force | Out-Null",
  "New-ItemProperty -Path $key -Name 'DisplayIcon' -Value (Join-Path $dest 'ZhixunAIEmployee.exe') -PropertyType String -Force | Out-Null",
  "New-ItemProperty -Path $key -Name 'UninstallString' -Value ('cmd.exe /d /c \"\"' + (Join-Path $dest 'uninstall.cmd') + '\"\"') -PropertyType String -Force | Out-Null",
  "New-ItemProperty -Path $key -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null",
  "New-ItemProperty -Path $key -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null"
].join('\r\n') + '\r\n', 'utf-8')

// 4.2 卸载脚本
fs.writeFileSync(path.join(BUILD, 'uninstall.cmd'), [
  '@echo off',
  'setlocal',
  'set "DEST=%LOCALAPPDATA%\\Programs\\ZhixunAIEmployee"',
  'taskkill /F /IM ZhixunAIEmployee.exe >nul 2>&1',
  'reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ZhixunAIEmployee" /f >nul 2>&1',
  'powershell -NoProfile -Command "$p=[Environment]::GetFolderPath(\'Desktop\')+\'\\ZhixunAIEmployee.lnk\'; if(Test-Path $p){Remove-Item $p -Force}" >nul 2>&1',
  'rmdir /S /Q "%DEST%" >nul 2>&1',
  'endlocal'
].join('\r\n') + '\r\n', 'ascii')

// 5. 7-Zip SFX 配置（保留目录结构；RunProgram 使双击后自动安装）
const sfxConf = path.join(BUILD, '7zsfx.conf')
fs.writeFileSync(sfxConf, [
  ';!@Install@!UTF-8!',
  `Title="Zhixun AI Employee ${VERSION}"`,
  'Progress="yes"',
  'GUIMode="2"',
  'RunProgram="install.cmd"',
  ';!@InstallEnd@!'
].join('\r\n') + '\r\n', 'utf-8')

// 6. 构建自解压安装包
const r = spawnSync(SEVENZIP.cmd,
  ['a', '-sfx', '-y', '-mx=5', OUT_EXE, 'install.cmd', '7zsfx.conf', 'register.ps1', 'uninstall.cmd', 'app'],
  { encoding: 'utf-8', cwd: BUILD, windowsHide: true, timeout: 600000 })
if (!fs.existsSync(OUT_EXE)) {
  const detail = r.error ? String(r.error.message) : (r.stderr || r.stdout || 'exit=' + r.status)
  die('7-Zip 未生成安装包（命令：' + SEVENZIP.cmd + '）：' + detail +
      '\n  若命令不对，用 set ZX_7Z=C:\\Program Files\\7-Zip\\7z.exe 指定后重跑。')
}

// 7. 交付到 dist，并写指纹
const buildId = crypto.randomBytes(3).toString('hex')
const finalName = `ZhixunAIEmployeeSetup-${VERSION}-${buildId}.exe`
const finalExe = path.join(DIST, finalName)
fs.copyFileSync(OUT_EXE, finalExe)
fs.writeFileSync(path.join(DIST, 'installer-info.json'), JSON.stringify({
  file: finalName, version: VERSION, center,
  size: fs.statSync(finalExe).size, sha256: sha256(finalExe),
  builtAt: new Date().toISOString(),
  note: '先启动本机业务服务与交付中心；双击安装包解压后，运行解压目录中的 install.cmd 完成自动安装。'
}, null, 2) + '\n')

console.log('安装包已生成：' + finalExe)
console.log('大小：' + (fs.statSync(finalExe).size / 1048576).toFixed(1) + ' MB')
console.log('交付中心：' + center)
console.log('SHA256：' + sha256(finalExe))
console.log('临时构建目录：' + BUILD)
