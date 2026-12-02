'use strict'
// 智讯AI员工客户端主进程：从本地交付中心拉取品牌/端点，校验租户授权，检查灰度更新。
// 业务界面始终来自本机独立服务，不连接任何外部业务后台。

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const crypto = require('node:crypto')
const http = require('node:http')
const https = require('node:https')

// 打包时可在 app.asar 根目录写入 runtime.json 固化交付中心地址；环境变量优先级更高。
let runtime = {}
try { runtime = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'runtime.json'), 'utf-8')) } catch {}
const CENTER = process.env.ZX_CENTER || runtime.center || 'http://127.0.0.1:8787'
const TENANT_ID = process.env.ZX_TENANT || runtime.tenant || ''
const CHANNEL = process.env.ZX_CHANNEL || runtime.channel || 'stable'
const USER_DATA = path.join(os.homedir(), '.zhixun-ai-employee')
fs.mkdirSync(USER_DATA, { recursive: true })

const STATE_FILE = path.join(USER_DATA, 'state.json')
let state = { token: '', deviceId: '', lastCheck: 0, brand: {}, endpoints: {} }
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) } } catch {}
function saveState() { fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2)) }

function machineId() {
  if (state.deviceId) return state.deviceId
  let id = ''
  try {
    const out = require('node:child_process')
      .execSync('wmic csproduct get uuid', { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] })
    id = out.split('\n').map(s => s.trim()).find(s => /^[0-9A-Fa-f-]{16,}$/.test(s)) || ''
  } catch {}
  if (!id) id = crypto.createHash('sha256').update(os.hostname() + os.userInfo().username).digest('hex').slice(0, 32)
  state.deviceId = id
  saveState()
  return id
}

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const mod = u.protocol === 'http:' ? http : https
    const body = options.body ? JSON.stringify(options.body) : null
    const req = mod.request(u, {
      method: options.method || 'GET',
      timeout: 15000,
      headers: {
        ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
      }
    }, (res) => {
      let data = ''
      res.setEncoding('utf-8')
      res.on('data', c => { data += c })
      res.on('end', () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(data) }) }
        catch { reject(new Error(`响应非 JSON: ${data.slice(0, 120)}`)) }
      })
    })
    req.on('timeout', () => req.destroy(new Error('请求超时')))
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

function showGate(title, detail) {
  const win = new BrowserWindow({
    width: 460, height: 300, frame: false, resizable: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  })
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;font-family:system-ui,'Microsoft YaHei';background:#f7f8fa;color:#1f2329;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;text-align:center">
  <div style="font-size:17px;font-weight:600;margin-bottom:10px">${escapeHtml(title)}</div>
  <div style="font-size:13px;color:#6b7280;max-width:340px">${escapeHtml(detail)}</div>
  <div style="margin-top:18px;font-size:12px;color:#9ca3af">智讯科技 · 数字员工</div></body>`
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  return win
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) }

async function bootstrap() {
  // 1. 品牌与端点
  try {
    const brand = await request(`${CENTER}/api/brand`)
    if (brand.json?.code === 0) {
      state.brand = brand.json.data
      state.endpoints = { rendererUrl: brand.json.data.rendererUrl, baseUrl: brand.json.data.baseUrl }
      saveState()
    }
  } catch (e) { console.warn('[zx] 品牌拉取失败，使用本地缓存', e.message) }

  // 2. 租户授权（未配置租户 ID 时不拦截，便于开发调试）
  if (TENANT_ID) {
    try {
      const res = await request(`${CENTER}/api/tenant/verify`, {
        method: 'POST',
        body: { tenantId: TENANT_ID, deviceId: machineId() }
      })
      if (res.json?.code !== 0) {
        showGate('授权未通过', res.json?.message || '请联系服务商确认账号与设备授权')
        return
      }
      state.token = res.json.data.token
      saveState()
    } catch (e) {
      showGate('无法连接交付中心', `授权校验失败：${e.message}。请检查网络后重试。`)
      return
    }
  }

  // 3. 灰度更新检查
  try {
    const res = await request(`${CENTER}/api/update/check`, {
      method: 'POST',
      token: state.token,
      body: {
        tenantId: TENANT_ID, deviceId: machineId(),
        currentVersion: app.getVersion(), channel: CHANNEL
      }
    })
    if (res.json?.code === 0 && res.json.data.available) {
      const m = res.json.data.manifest
      const choice = await dialog.showMessageBox({
        type: 'info',
        title: '发现新版本',
        message: `新版本 ${m.version} 已发布${m.notes ? '：' + m.notes : ''}`,
        detail: m.force ? '这是强制更新，安装完成后将自动重启。' : '现在更新需要短暂关闭客户端。',
        buttons: m.force ? ['立即更新'] : ['立即更新', '稍后'],
        defaultId: 0
      })
      if (choice.response === 0) {
        const helper = path.join(__dirname, '..', '..', 'updater', 'zx-updater.js')
        const child = require('node:child_process').spawn(process.execPath, [
          helper,
          `--manifest=${JSON.stringify(m)}`,
          `--center=${CENTER}`,
          `--app=${app.getPath('exe')}`,
          `--pid=${process.pid}`
        ], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
        child.unref()
        app.quit()
        return
      }
    }
  } catch (e) { console.warn('[zx] 更新检查失败（不阻塞启动）', e.message) }

  createWindow()
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800,
    title: state.brand.product || '智讯AI员工',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    }
  })
  const url = state.endpoints.rendererUrl || 'http://127.0.0.1:8791'
  win.loadURL(url).catch(() => {
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(
      '<body style="font-family:system-ui;text-align:center;padding-top:120px;color:#6b7280">业务系统暂时无法连接，请稍后重试</body>'
    )}`)
  })
}

ipcMain.handle('zx:state', () => ({ ...state, token: undefined }))
ipcMain.on('zx:open-external', (_e, url) => {
  if (/^https?:\/\//.test(url)) shell.openExternal(url)
})

app.whenReady().then(bootstrap)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
