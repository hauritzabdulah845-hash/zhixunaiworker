'use strict'
// 智讯科技交付中心：零第三方依赖，Node.js 18+ 直接运行。
// 监听 127.0.0.1:8787，公网部署请在前面套 HTTPS 反向代理。

const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { URL } = require('node:url')
const store = require('./lib/store')
const auth = require('./lib/auth')
const releases = require('./lib/releases')

const HOST = process.env.ZX_HOST || '127.0.0.1'
const PORT = Number(process.env.ZX_PORT || 8787)
// 历史上推出的硬编码弱口令：仅用于「仍在使用默认口令」告警与拒绝重复设置，
// 不再作为登录兜底哈希。首次启动的初始口令见 ensureInitialPassword()。
const DEFAULT_ADMIN_PASSWORD = 'zhixun@2026'
const PUBLIC_DIR = path.join(__dirname, 'public')
const RELEASE_DIR = path.join(store.DATA_DIR, 'releases')

store.ensure()

// 控制台主界面挂在 http://127.0.0.1:8791，「版本与更新 → 检查更新」要跨源调本服务，
// 浏览器会先发 OPTIONS 预检；不开 CORS 时按钮永远提示「无法连接」。
// 只放行无凭据请求（不返回 Access-Control-Allow-Credentials），管理台 Cookie 仍是同源使用。
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-secret'
}

function json(res, code, body) {
  const payload = JSON.stringify(body)
  res.writeHead(code, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store'
  })
  res.end(payload)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > 8 * 1024 * 1024) {
        reject(httpError(413, '请求体过大'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

// 带 status 的错误会被顶层 catch 映射成对应状态码，
// 否则「客户端发了坏 JSON」会被当成服务端 500 上报。
function httpError(status, message) {
  const e = new Error(message)
  e.status = status
  return e
}

async function bodyJson(req) {
  const text = await readBody(req)
  if (!text) return {}
  try { return JSON.parse(text) } catch { throw httpError(400, 'JSON 格式错误') }
}

function adminSession(req) {
  const cookie = req.headers.cookie || ''
  const m = /(?:^|;\s*)zx_admin=([^;]+)/.exec(cookie)
  if (!m) return false
  const payload = auth.verify(m[1])
  if (!payload || payload.role !== 'admin') return false
  // 会话代次：改口令时递增 admin.sessionEpoch，旧 token 一律失效。
  return (payload.ep || 0) === (store.collection('admin').sessionEpoch || 0)
}

// 登录失败限流：同一 IP 15 分钟内失败 5 次锁定 15 分钟（对标客户 lky 站标准）
const LOGIN_FAILS = new Map() // ip -> { count, firstAt, lockedUntil }
const LOGIN_MAX_FAILS = 5
const LOGIN_WINDOW_MS = 15 * 60 * 1000

function clientIp(req) {
  if (process.env.TRUST_PROXY !== '0') {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    if (xff) return xff
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown'
}

function loginLockedMinutes(ip) {
  const rec = LOGIN_FAILS.get(ip)
  if (!rec || !rec.lockedUntil) return 0
  const remain = rec.lockedUntil - Date.now()
  return remain > 0 ? Math.ceil(remain / 60000) : 0
}

function recordLoginFail(ip) {
  const now = Date.now()
  let rec = LOGIN_FAILS.get(ip)
  if (!rec || now - rec.firstAt > LOGIN_WINDOW_MS) rec = { count: 0, firstAt: now, lockedUntil: 0 }
  rec.count += 1
  if (rec.count >= LOGIN_MAX_FAILS) rec.lockedUntil = now + LOGIN_WINDOW_MS
  LOGIN_FAILS.set(ip, rec)
}

// 是否仍在使用默认口令（未设置哈希，或哈希与默认口令匹配）。
// checkPassword 走 scrypt，按哈希值缓存结果，避免每次查状态都重算。
let defaultPwdCache = { hash: null, value: true }
function isDefaultPassword() {
  const hash = store.collection('admin').passwordHash || ''
  if (defaultPwdCache.hash !== hash) {
    defaultPwdCache = { hash, value: !hash || auth.checkPassword(DEFAULT_ADMIN_PASSWORD, hash) }
  }
  return defaultPwdCache.value
}

// 首次启动（无管理员密码哈希时）：
//  - 若设置了 ZX_ADMIN_INITIAL_PASSWORD（≥10 位、含字母和数字）——用它作初始口令
//  - 否则——生成随机初始口令，启动时只显示一次
// 返回 { password, source: 'env' | 'random' }；已有哈希时返回 null。
function ensureInitialPassword() {
  const admin = store.collection('admin')
  if (admin.passwordHash) return null
  const envVal = String(process.env.ZX_ADMIN_INITIAL_PASSWORD || '').trim()
  let password, source
  if (envVal) {
    if (envVal.length < 10 || !/[A-Za-z]/.test(envVal) || !/\d/.test(envVal)) {
      throw new Error('ZX_ADMIN_INITIAL_PASSWORD 至少 10 位，且需包含字母和数字')
    }
    password = envVal
    source = 'env'
  } else {
    password = crypto.randomBytes(16).toString('base64url')
    source = 'random'
  }
  admin.passwordHash = auth.hashPassword(password)
  store.save('admin')
  return { password, source }
}

function requireAdmin(req, res) {
  if (!adminSession(req)) {
    json(res, 401, { code: 401, message: '需要管理员登录' })
    return false
  }
  return true
}

function safeFileName(name) {
  return /^[A-Za-z0-9._-]+$/.test(String(name || '')) && !name.includes('..')
}

function serveStatic(res, file, contentType) {
  if (!fs.existsSync(file)) {
    json(res, 404, { code: 404, message: '文件不存在' })
    return
  }
  const stat = fs.statSync(file)
  res.writeHead(200, {
    ...CORS_HEADERS,
    'Content-Type': contentType || 'application/octet-stream',
    'Content-Length': stat.size
  })
  fs.createReadStream(file).pipe(res)
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
}

async function route(req, res) {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const p = u.pathname
  const method = req.method

  // 跨源预检：控制台（8791）与客户端页面调用本服务时浏览器先发 OPTIONS
  // 204 按 RFC 7230 不允许带 Content-Length，所以这里只写 CORS 头
  if (method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS)
    return res.end()
  }

  // ---------- 客户端接口 ----------
  if (p === '/api/brand' && method === 'GET') {
    return json(res, 200, { code: 0, data: store.collection('config') })
  }

  if (p === '/api/tenant/verify' && method === 'POST') {
    const b = await bodyJson(req)
    if (!b.tenantId || !b.deviceId) return json(res, 400, { code: 400, message: '缺少 tenantId/deviceId' })
    const result = auth.verifyTenant(b)
    if (!result.ok) {
      store.addAudit('tenant.deny', { tenantId: b.tenantId, deviceId: b.deviceId, reason: result.reason })
      return json(res, 403, { code: result.reason, message: result.message })
    }
    const token = auth.sign({
      sub: b.tenantId,
      dev: b.deviceId,
      feat: result.tenant.features,
      exp: result.tenant.expiresAt || 0,
      iat: Date.now()
    })
    return json(res, 200, { code: 0, data: { ...result, token } })
  }

  if (p === '/api/update/check' && method === 'POST') {
    const b = await bodyJson(req)
    const tokenPayload = auth.verify(b.token)
    const tenantId = tokenPayload?.sub || b.tenantId
    const deviceId = tokenPayload?.dev || b.deviceId
    const current = b.currentVersion || '0.0.0'
    const channel = b.channel || 'stable'
    const release = releases.pick(tenantId, deviceId, channel)
    if (!release || releases.cmp(release.version, current) <= 0) {
      return json(res, 200, { code: 0, data: { available: false, currentVersion: current } })
    }
    const baseUrl = `${u.protocol}//${u.host}`
    return json(res, 200, {
      code: 0,
      data: {
        available: true,
        currentVersion: current,
        manifest: releases.manifestOf(release, { baseUrl })
      }
    })
  }

  if (p.startsWith('/api/update/download/') && method === 'GET') {
    const name = decodeURIComponent(p.replace('/api/update/download/', ''))
    if (!safeFileName(name)) return json(res, 400, { code: 400, message: '非法文件名' })
    return serveStatic(res, path.join(RELEASE_DIR, name), 'application/octet-stream')
  }

  // ---------- 管理接口 ----------
  if (p === '/api/admin/login' && method === 'POST') {
    const ip = clientIp(req)
    const locked = loginLockedMinutes(ip)
    if (locked > 0) {
      return json(res, 429, { code: 429, message: `登录失败次数过多，请 ${locked} 分钟后再试` })
    }
    const b = await bodyJson(req)
    const admin = store.collection('admin')
    const hash = admin.passwordHash
    if (!hash) {
      // 首次启动已在启动块完成初始口令初始化；若运行中被意外删除则明确报错
      return json(res, 500, { code: 500, message: '管理员密钥未初始化，请重启交付中心' })
    }
    if (auth.checkPassword(b.password || '', hash)) {
      LOGIN_FAILS.delete(ip)
      const token = auth.sign({ role: 'admin', ep: admin.sessionEpoch || 0, iat: Date.now() })
      res.writeHead(200, {
        'Set-Cookie': `zx_admin=${token}; HttpOnly; SameSite=Lax; Path=/`,
        'Content-Type': 'application/json; charset=utf-8'
      })
      return res.end(JSON.stringify({ code: 0, data: { ok: true } }))
    }
    recordLoginFail(ip)
    return json(res, 401, { code: 401, message: '口令错误' })
  }

  if (p === '/api/admin/change-password' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    const admin = store.collection('admin')
    const hash = admin.passwordHash
    if (!hash) {
      return json(res, 500, { code: 500, message: '管理员密钥未初始化，请重启交付中心' })
    }
    if (!auth.checkPassword(b.currentPassword || '', hash)) {
      return json(res, 401, { code: 401, message: '当前口令错误' })
    }
    const next = String(b.newPassword || '')
    if (next.length < 10 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
      return json(res, 400, { code: 400, message: '新口令至少 10 位，且需包含字母和数字' })
    }
    if (next === DEFAULT_ADMIN_PASSWORD) {
      return json(res, 400, { code: 400, message: '新口令不能与默认口令相同' })
    }
    if (next === String(b.currentPassword || '')) {
      return json(res, 400, { code: 400, message: '新口令不能与当前口令相同' })
    }
    admin.passwordHash = auth.hashPassword(next)
    admin.sessionEpoch = (admin.sessionEpoch || 0) + 1
    store.save('admin')
    store.addAudit('admin.changePassword', {})
    // 清掉本浏览器 cookie；其他旧会话靠 sessionEpoch 递增失效，均需重新登录。
    res.writeHead(200, {
      'Set-Cookie': 'zx_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
      'Content-Type': 'application/json; charset=utf-8'
    })
    return res.end(JSON.stringify({ code: 0, data: { ok: true, relogin: true } }))
  }

  if (p === '/api/admin/state' && method === 'GET') {
    if (!requireAdmin(req, res)) return
    const tenants = store.collection('tenants')
    const devices = store.collection('devices')
    const rel = store.collection('releases')
    return json(res, 200, {
      code: 0,
      data: {
        config: store.collection('config'),
        defaultPassword: isDefaultPassword(),
        tenants,
        devices,
        releases: rel.map((r) => ({ ...r, sha512: r.sha512.slice(0, 16) + '…' })),
        audit: store.collection('audit').slice(0, 40),
        stats: {
          tenants: tenants.length,
          devices: devices.length,
          activeDevices: devices.filter((d) => d.status === 'active').length,
          releases: rel.length
        }
      }
    })
  }

  if (p === '/api/admin/config' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    const cfg = store.collection('config')
    for (const key of ['brand', 'product', 'appId', 'rendererUrl', 'baseUrl', 'updateEndpoint']) {
      if (typeof b[key] === 'string') cfg[key] = b[key]
    }
    if (typeof b.forceHttps === 'boolean') cfg.forceHttps = b.forceHttps
    store.save('config')
    store.addAudit('config.update', {})
    return json(res, 200, { code: 0, data: cfg })
  }

  if (p === '/api/admin/tenant' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    if (!b.id || !b.name) return json(res, 400, { code: 400, message: '缺少 id/name' })
    const list = store.collection('tenants')
    const idx = list.findIndex((t) => t.id === b.id)
    const item = {
      id: String(b.id),
      name: String(b.name),
      status: b.status || 'active',
      expiresAt: b.expiresAt ? Number(b.expiresAt) : null,
      deviceLimit: Number(b.deviceLimit || 1),
      features: Array.isArray(b.features) ? b.features : [],
      contact: b.contact || ''
    }
    if (typeof b.plan === 'string') item.plan = b.plan
    if (idx >= 0) list[idx] = { ...list[idx], ...item }
    else list.push({ ...item, plan: item.plan || '', createdAt: Date.now() })
    store.save('tenants')
    store.addAudit('tenant.save', { id: item.id })
    return json(res, 200, { code: 0, data: item })
  }

  if (p.startsWith('/api/admin/tenant/') && method === 'DELETE') {
    if (!requireAdmin(req, res)) return
    const id = decodeURIComponent(p.replace('/api/admin/tenant/', ''))
    const list = store.collection('tenants')
    const idx = list.findIndex((t) => t.id === id)
    if (idx < 0) return json(res, 404, { code: 404, message: '租户不存在' })
    list.splice(idx, 1)
    store.save('tenants')
    store.addAudit('tenant.delete', { id })
    return json(res, 200, { code: 0 })
  }

  if (p === '/api/admin/device/status' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    const devices = store.collection('devices')
    const d = devices.find((x) => x.deviceId === b.deviceId)
    if (!d) return json(res, 404, { code: 404, message: '设备不存在' })
    d.status = b.status === 'active' ? 'active' : 'revoked'
    store.save('devices')
    store.addAudit('device.status', { deviceId: b.deviceId, status: d.status })
    return json(res, 200, { code: 0, data: d })
  }

  if (p === '/api/admin/release' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    let b
    try { b = await bodyJson(req) } catch { return json(res, 400, { code: 400, message: 'JSON 错误' }) }
    const file = path.join(RELEASE_DIR, path.basename(String(b.fileName || '')))
    if (!fs.existsSync(file)) return json(res, 404, { code: 404, message: '产物文件不存在' })
    try {
      const r = releases.addRelease(b, file)
      return json(res, 200, { code: 0, data: r })
    } catch (e) {
      return json(res, 400, { code: 400, message: e.message })
    }
  }

  if (p.startsWith('/api/admin/release/') && method === 'DELETE') {
    if (!requireAdmin(req, res)) return
    const id = decodeURIComponent(p.replace('/api/admin/release/', ''))
    const list = store.collection('releases')
    const idx = list.findIndex((r) => r.id === id)
    if (idx < 0) return json(res, 404, { code: 404, message: '版本不存在' })
    list.splice(idx, 1)
    store.save('releases')
    store.addAudit('release.remove', { id })
    return json(res, 200, { code: 0 })
  }

  // 管理台新增接口（只加不改）：审计筛选、版本灰度更新、设备解绑、灰度命中模拟
  if (p === '/api/admin/audit' && method === 'GET') {
    if (!requireAdmin(req, res)) return
    const action = u.searchParams.get('action') || ''
    const tenant = (u.searchParams.get('tenant') || '').toLowerCase()
    const from = Number(u.searchParams.get('from') || 0)
    const to = Number(u.searchParams.get('to') || 0)
    const limit = Math.min(500, Math.max(1, Number(u.searchParams.get('limit') || 200)))
    const rows = store.collection('audit').filter((a) => {
      if (action && a.action !== action) return false
      if (from && a.at < from) return false
      if (to && a.at > to) return false
      if (tenant) {
        const d = a.detail || {}
        const hit = [d.tenantId, d.id, d.deviceId].some((v) => String(v || '').toLowerCase().includes(tenant))
        if (!hit) return false
      }
      return true
    })
    return json(res, 200, { code: 0, data: rows.slice(0, limit) })
  }

  if (p === '/api/admin/release/update' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    const list = store.collection('releases')
    const r = list.find((x) => x.id === b.id)
    if (!r) return json(res, 404, { code: 404, message: '版本不存在' })
    if (b.rolloutPercent !== undefined) r.rolloutPercent = Math.min(100, Math.max(0, Number(b.rolloutPercent) || 0))
    if (Array.isArray(b.tenantWhitelist)) r.tenantWhitelist = b.tenantWhitelist.map(String)
    if (typeof b.status === 'string') r.status = b.status === 'published' ? 'published' : 'draft'
    if (typeof b.notes === 'string') r.notes = b.notes
    if (b.force !== undefined) r.force = b.force ? 1 : 0
    store.save('releases')
    store.addAudit('release.update', { id: r.id, version: r.version, rolloutPercent: r.rolloutPercent, status: r.status })
    return json(res, 200, { code: 0, data: { ...r, sha512: r.sha512.slice(0, 16) + '…' } })
  }

  if (p.startsWith('/api/admin/device/') && method === 'DELETE') {
    if (!requireAdmin(req, res)) return
    const deviceId = decodeURIComponent(p.replace('/api/admin/device/', ''))
    const devices = store.collection('devices')
    const idx = devices.findIndex((x) => x.deviceId === deviceId)
    if (idx < 0) return json(res, 404, { code: 404, message: '设备不存在' })
    const [gone] = devices.splice(idx, 1)
    store.save('devices')
    store.addAudit('device.unbind', { deviceId, tenantId: gone.tenantId })
    return json(res, 200, { code: 0 })
  }

  if (p === '/api/admin/pick' && method === 'POST') {
    if (!requireAdmin(req, res)) return
    const b = await bodyJson(req)
    const r = releases.pick(b.tenantId || '', b.deviceId || '', b.channel || 'stable')
    return json(res, 200, {
      code: 0,
      data: r ? { version: r.version, channel: r.channel, rolloutPercent: r.rolloutPercent, tenantWhitelist: r.tenantWhitelist || [], status: r.status } : null
    })
  }

  // ---------- 页面 ----------
  if (p === '/admin' || p === '/admin/') {
    return serveStatic(res, path.join(PUBLIC_DIR, 'admin.html'), MIME['.html'])
  }
  if (p.startsWith('/admin/')) {
    const rel = p.replace('/admin/', '')
    const ext = path.extname(rel)
    if (safeFileName(rel)) return serveStatic(res, path.join(PUBLIC_DIR, rel), MIME[ext] || 'application/octet-stream')
  }
  if (p === '/' ) {
    res.writeHead(302, { Location: '/admin' })
    return res.end()
  }
  return json(res, 404, { code: 404, message: 'Not found' })
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    // 客户端侧错误（坏 JSON / 请求体过大）回对应状态码，只有真异常才记 error 日志
    const code = Number(e && e.status) || 500
    if (code >= 500) console.error('[zx-server]', e)
    if (!res.headersSent) json(res, code, { code, message: e.message || '服务器错误' })
    else res.end()
  })
})

let init = null
try {
  init = ensureInitialPassword()
} catch (e) {
  console.error(`[智讯交付中心] 初始口令初始化失败: ${e.message}`)
  console.error('[智讯交付中心] 请修正 ZX_ADMIN_INITIAL_PASSWORD 后重启。')
  process.exit(1)
}

server.listen(PORT, HOST, () => {
  console.log(`[智讯交付中心] http://${HOST}:${PORT}/admin`)
  if (init) {
    if (init.source === 'env') {
      console.log('[智讯交付中心] 管理口令: 已使用 ZX_ADMIN_INITIAL_PASSWORD 作为初始口令')
    } else {
      console.log('[智讯交付中心] 随机初始口令（不会再次显示）：')
      console.log(`  ${init.password}`)
      console.log('[智讯交付中心] 请立即登录管理台修改此口令，并删除对应 ZX_ADMIN_INITIAL_PASSWORD（如已设置）。')
    }
  } else if (isDefaultPassword()) {
    console.log('[智讯交付中心] 管理口令: （仍在使用已知弱口令，请尽快在管理台修改）')
  } else {
    console.log('[智讯交付中心] 管理口令: (已设置)')
  }
  console.log(`[智讯交付中心] 数据目录: ${store.DATA_DIR}`)
})
