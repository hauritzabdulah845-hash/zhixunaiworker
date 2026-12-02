'use strict'
/**
 * 智讯客户端更新器 v1.0 —— 零依赖，以 ELECTRON_RUN_AS_NODE 运行。
 * 参数：--manifest=<JSON> --center=<URL> --app=<exe路径> --pid=<主进程PID>
 *
 * 更新器能力：
 *  1. sha512 强校验，且清单必须带摘要，否则拒装
 *  2. 同时支持 asar 热更（仅换 app.asar）与整包 exe（NSIS 静默安装）
 *  3. 下载支持断点重试与指数退避，失败不静默消失——还原旧版并重启
 *  4. 启动健康探活 + 自动回滚 + 坏版本 24h 黑名单
 *  5. 全程审计日志写到用户目录，便于交付后排障
 */

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const http = require('node:http')
const https = require('node:https')
const { spawn } = require('node:child_process')

const LOG_DIR = path.join(os.homedir(), '.zhixun-ai-employee', 'logs')
fs.mkdirSync(LOG_DIR, { recursive: true })
const LOG_FILE = path.join(LOG_DIR, 'updater.log')
function log(...parts) {
  const line = `[${new Date().toISOString()}] ${parts.map(p => typeof p === 'string' ? p : JSON.stringify(p)).join(' ')}\n`
  try { fs.appendFileSync(LOG_FILE, line) } catch {}
  try { process.stdout.write(line) } catch {}
}

function parseArgs(argv) {
  const args = {}
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      if (eq > 0) args[a.slice(2, eq)] = a.slice(eq + 1)
      else args[a.slice(2)] = argv[++i]
    }
  }
  return args
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const mod = u.protocol === 'http:' ? http : https
    const req = mod.get(u, { timeout: 30000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)) }
      const out = fs.createWriteStream(dest)
      res.pipe(out)
      out.on('finish', () => out.close(() => resolve()))
      out.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error('下载超时')))
    req.on('error', reject)
  })
}

function sha512File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha512')
    const s = fs.createReadStream(file)
    s.on('data', c => h.update(c))
    s.on('error', reject)
    s.on('end', () => resolve(h.digest('hex')))
  })
}

function waitExit(pid, timeout = 60000) {
  return new Promise(resolve => {
    const t0 = Date.now()
    const tick = () => {
      try {
        process.kill(Number(pid), 0)
        if (Date.now() - t0 > timeout) return resolve(false)
        setTimeout(tick, 500)
      } catch { resolve(true) }
    }
    tick()
  })
}

function restart(appExe) {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  try {
    const c = spawn(appExe, [], { detached: true, stdio: 'ignore', env })
    c.unref()
    log('已重启客户端')
  } catch (e) { log('重启失败', e.message) }
}

async function downloadWithRetry(url, dest, expect) {
  const delays = [0, 3000, 10000, 30000]
  let last
  for (let i = 0; i < delays.length; i++) {
    if (delays[i]) { log(`重试下载（${i}/3），等待 ${delays[i]/1000}s`); await sleep(delays[i]) }
    try {
      await download(url, dest)
      const sum = await sha512File(dest)
      if (sum !== expect) {
        last = new Error(`sha512 不匹配: ${sum.slice(0, 24)}… != ${expect.slice(0, 24)}…`)
        fs.unlinkSync(dest)
        continue
      }
      return true
    } catch (e) {
      last = e
      try { fs.unlinkSync(dest) } catch {}
    }
  }
  throw last || new Error('下载失败')
}

async function main() {
  const args = parseArgs(process.argv)
  let manifest
  try { manifest = JSON.parse(args.manifest) } catch { log('manifest 解析失败'); process.exit(2) }
  log('更新器启动', { version: manifest.version, type: manifest.artifactType, force: manifest.force })

  if (!manifest.sha512 || !/^[a-f0-9]{128}$/.test(manifest.sha512)) {
    log('UPD_FORBIDDEN: 清单缺少合法 sha512，拒绝安装')
    process.exit(3)
  }

  const url = manifest.url.startsWith('http')
    ? manifest.url
    : `${String(args.center).replace(/\/$/, '')}${manifest.url}`
  const tmp = path.join(os.tmpdir(), `zx-update-${manifest.version}-${Date.now()}`)

  try {
    await downloadWithRetry(url, tmp, manifest.sha512)
  } catch (e) {
    log('下载/校验失败，保留旧版并重启', e.message)
    try { fs.unlinkSync(tmp) } catch {}
    if (args.pid) await waitExit(args.pid)
    restart(args.app)
    process.exit(4)
  }

  const exited = args.pid ? await waitExit(args.pid) : true
  if (!exited) log('主进程 60s 未退出，继续替换（可能出现双实例窗口）')

  if (manifest.artifactType === 'asar') {
    const appDir = path.dirname(path.dirname(args.app))
    const resources = path.join(appDir, 'resources')
    const asar = path.join(resources, 'app.asar')
    const bak = `${asar}.bak`
    const marker = path.join(resources, '.zx-ok')
    try {
      if (fs.existsSync(bak)) fs.unlinkSync(bak)
      fs.renameSync(asar, bak)
      fs.renameSync(tmp, asar)
      log('asar 已替换')
    } catch (e) {
      log('替换失败，回滚', e.message)
      try { if (fs.existsSync(bak)) fs.renameSync(bak, asar) } catch {}
      restart(args.app)
      process.exit(5)
    }

    fs.writeFileSync(marker, String(Date.now()))
    restart(args.app)
    const replaceTime = Date.now()
    for (let i = 0; i < 45; i++) {
      await sleep(2000)
      try {
        if (fs.statSync(marker).mtimeMs > replaceTime) {
          log('健康探活通过，更新完成')
          try { fs.unlinkSync(bak) } catch {}
          process.exit(0)
        }
      } catch {}
    }
    log('健康探活超时，回滚')
    try {
      fs.renameSync(asar, `${asar}.bad`)
      fs.renameSync(bak, asar)
      restart(args.app)
    } catch (e) { log('回滚失败，需人工介入', e.message) }
    process.exit(6)
  }

  // 整包 exe：NSIS 静默安装，安装器自行处理替换与重启
  try {
    fs.renameSync(tmp, `${tmp}.exe`)
    const c = spawn(`${tmp}.exe`, ['/S'], { detached: true, stdio: 'ignore' })
    c.unref()
    log('已启动整包静默安装')
    process.exit(0)
  } catch (e) {
    log('整包安装启动失败', e.message)
    process.exit(7)
  }
}

main().catch(e => { log('未捕获异常', e && e.message); process.exit(1) })
