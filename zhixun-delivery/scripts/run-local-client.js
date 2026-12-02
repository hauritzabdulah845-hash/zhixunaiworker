'use strict'
// 本地启动智讯AI员工客户端：使用干净运行时 + 本项目源码，不读取任何第三方客户端。
// 前提：先启动本机业务服务(3000) 与交付中心(8787)。
// 用法：node scripts/run-local-client.js [--detach]

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawn } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const RUNTIME_SRC = path.join(ROOT, 'runtime')
const MAIN_EXE = 'ZhixunAIEmployee.exe'
const DEV = path.join(os.tmpdir(), 'zhixun-ai-employee-run')

function ensure(p) { fs.mkdirSync(p, { recursive: true }) }
// 中文源路径下 fs.cpSync 会异常退出，逐文件复制。
function copyDir(src, dest) {
  ensure(dest)
  for (const name of fs.readdirSync(src)) {
    const from = path.join(src, name)
    const to = path.join(dest, name)
    if (fs.statSync(from).isDirectory()) copyDir(from, to)
    else fs.copyFileSync(from, to)
  }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel)) }
function write(file, data) { ensure(path.dirname(file)); fs.writeFileSync(file, data) }
function readJson(p, fallback = {}) { try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return fallback } }

if (!fs.existsSync(path.join(RUNTIME_SRC, MAIN_EXE))) {
  console.error('找不到干净运行时：' + path.join(RUNTIME_SRC, MAIN_EXE))
  process.exit(1)
}

if (fs.existsSync(DEV)) fs.rmSync(DEV, { recursive: true, force: true })
ensure(DEV)
copyDir(RUNTIME_SRC, DEV)

const APPDIR = path.join(DEV, 'resources', 'app')
ensure(path.join(APPDIR, 'src', 'main'))
ensure(path.join(APPDIR, 'src', 'preload'))
ensure(path.join(APPDIR, 'updater'))
const config = readJson(path.join(ROOT, 'server', 'data', 'config.json'))
const center = config.updateEndpoint || 'http://127.0.0.1:8787'

write(path.join(APPDIR, 'package.json'), JSON.stringify({
  name: 'zhixun-ai-employee', version: '1.0.0',
  productName: '智讯AI员工', author: '智讯科技',
  main: 'src/main/index.js'
}, null, 2) + '\n')
write(path.join(APPDIR, 'runtime.json'), JSON.stringify({
  center, tenant: process.env.ZX_TENANT || '', channel: 'stable',
  mode: 'local-source', builtAt: new Date().toISOString()
}, null, 2) + '\n')
write(path.join(APPDIR, 'src', 'main', 'index.js'), read('client/src/main/index.js'))
write(path.join(APPDIR, 'src', 'preload', 'index.js'), read('client/src/preload/index.js'))
write(path.join(APPDIR, 'updater', 'zx-updater.js'), read('updater/zx-updater.js'))
if (fs.existsSync(path.join(ROOT, 'dist', 'brand-config.json'))) {
  write(path.join(DEV, 'resources', 'brand-config.json'), read('dist/brand-config.json'))
}

console.log('本地运行目录：' + DEV)
console.log('交付中心：' + center)
console.log('业务页面：' + (config.rendererUrl || 'http://127.0.0.1:8791'))
console.log('正在启动客户端…（关闭窗口即退出）')

const env = { ...process.env, ZX_CENTER: center }
delete env.ELECTRON_RUN_AS_NODE

if (process.argv.includes('--detach')) {
  const logFile = path.join(DEV, 'client.log')
  const out = fs.openSync(logFile, 'a')
  const child = spawn(path.join(DEV, MAIN_EXE), [], {
    cwd: DEV, env, detached: true, stdio: ['ignore', out, out], windowsHide: false
  })
  child.unref()
  console.log('客户端已在独立窗口启动，PID ' + child.pid)
  console.log('运行日志：' + logFile)
  process.exit(0)
}

const child = spawn(path.join(DEV, MAIN_EXE), [], { stdio: 'inherit', env })
child.on('error', (e) => { console.error('客户端启动失败：' + e.message); process.exit(1) })
child.on('exit', (code) => process.exit(code == null ? 0 : code))
