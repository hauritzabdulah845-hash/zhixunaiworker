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
const PUBLIC_DIR = path.join(__dirname, 'public')
const RELEASE_DIR = path.join(store.DATA_DIR, 'releases')

store.ensure()

function json(res, code, body) {
  const payload = JSON.stringify(body)
  res.writeHead(code, {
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
        reject(new Error('请求体过大'))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    req.on('error', reject)
  })
}

async function bodyJson(req) {
  const text = await readBody(req)
  if (!text) return {}
  try { return JSON.parse(text) } catch { throw new Error('JSON 格式错误') }
}

function adminSession(req) {
  const cookie = req.headers.cookie || ''
  const m = /(?:^|;\s*)zx_admin=([^;]+)/.exec(cookie)
  if (!m) return false
  const payload = auth.verify(m[1])
  return !!(payload && payload.role === 'admin')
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
    const b = await bodyJson(req)
    const admin = store.collection('admin')
    const hash = admin.passwordHash || auth.hashPassword('zhixun@2026')
    if (!admin.passwordHash) {
      admin.passwordHash = hash
      store.save('admin')
    }
    if (auth.checkPassword(b.password || '', hash)) {
      const token = auth.sign({ role: 'admin', iat: Date.now() })
      res.writeHead(200, {
        'Set-Cookie': `zx_admin=${token}; HttpOnly; SameSite=Lax; Path=/`,
        'Content-Type': 'application/json; charset=utf-8'
      })
      return res.end(JSON.stringify({ code: 0, data: { ok: true } }))
    }
    return json(res, 401, { code: 401, message: '口令错误' })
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
    if (idx >= 0) list[idx] = { ...list[idx], ...item }
    else list.push(item)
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
    console.error('[zx-server]', e)
    if (!res.headersSent) json(res, 500, { code: 500, message: e.message || '服务器错误' })
    else res.end()
  })
})

server.listen(PORT, HOST, () => {
  const admin = store.collection('admin')
  const initial = admin.passwordHash ? '(已设置)' : 'zhixun@2026（首次登录后请尽快修改）'
  console.log(`[智讯交付中心] http://${HOST}:${PORT}/admin`)
  console.log(`[智讯交付中心] 管理口令: ${initial}`)
  console.log(`[智讯交付中心] 数据目录: ${store.DATA_DIR}`)
})
