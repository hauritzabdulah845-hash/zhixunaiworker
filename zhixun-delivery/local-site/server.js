'use strict'
// 智讯AI员工 · 纯本地工作镜像服务（完全脱离云端）
//  - 前端页面来自 local-site/public（真实站点镜像，品牌改为智讯）
//  - 所有 /api/* 由本地业务引擎处理，数据持久化到 local-site/data/db.json
//  - HTTP 8791（浏览器）/ HTTPS 8792（Electron 客户端）

const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const https = require('node:https')
const os = require('node:os')
const engine = require('./engine')

const PUBLIC = path.join(__dirname, 'public')
// AI-SUPER-WORKER 构建产物（智讯AI员工主界面，hash 路由，挂在 /app/ 下）
const APP_PUBLIC = path.join(__dirname, 'public-app')
const PORT = Number(process.env.ZX_SITE_PORT || 8791)

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.map': 'application/json'
}

function localPath(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0])
  if (clean === '/' || clean === '') return path.join(PUBLIC, 'index.html')
  let p = path.join(PUBLIC, clean.replace(/^\/+/, ''))
  // 兼容 /./xxx.js 这种抓取时产生的路径
  p = path.resolve(p)
  return p.startsWith(PUBLIC) ? p : null
}

function serveStatic(req, res) {
  const file = localPath(req.url)
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false
  let buf = fs.readFileSync(file)
  if (path.basename(file) === 'index.html') {
    let html = buf.toString('utf-8')
    html = html.replace(/<title>[^<]*<\/title>/, '<title>智讯AI员工</title>')
    buf = Buffer.from(html, 'utf-8')
  }
  const ext = path.extname(file).toLowerCase()
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  })
  res.end(buf)
  return true
}

function serveApp(req, res) {
  // /app/* -> public-app（AI-SUPER-WORKER 构建产物）；找不到文件时回退到其 index.html
  const clean = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/app\/?/, '')
  let file = path.resolve(path.join(APP_PUBLIC, clean))
  if (!file.startsWith(APP_PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    file = path.join(APP_PUBLIC, 'index.html')
    if (!fs.existsSync(file)) return false
  }
  let buf = fs.readFileSync(file)
  if (path.basename(file) === 'index.html') {
    let html = buf.toString('utf-8')
    html = html.replace(/<title>[^<]*<\/title>/, '<title>智讯AI员工</title>')
    buf = Buffer.from(html, 'utf-8')
  }
  const ext = path.extname(file).toLowerCase()
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  })
  res.end(buf)
  return true
}

function json(res, obj, status = 200) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf-8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Access-Control-Allow-Origin': '*'
  })
  res.end(buf)
}

function handler(req, res) {
  const chunks = []
  req.on('data', c => chunks.push(c))
  req.on('end', async () => {
    const body = Buffer.concat(chunks)
    const url = req.url || '/'
    // CORS 预检
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': '*'
      })
      res.end()
      return
    }
    // socket.io 请求：本地无推送服务，返回 404 让前端静默放弃重连
    if (url.startsWith('/socket.io/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('no-socket'); return
    }
    // 中转 AI 配置页
    if (url === '/__ai-setup' || url === '/__ai-setup/') {
      const f = path.join(__dirname, 'setup.html')
      if (fs.existsSync(f)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
        res.end(fs.readFileSync(f))
      } else { res.writeHead(404); res.end('setup page missing') }
      return
    }
    console.log(`[访问 ${new Date().toLocaleTimeString()}] ${req.method} ${url.slice(0, 90)}`)
    // 根路径 -> AI-SUPER-WORKER 主界面
    if (url === '/' || url === '') {
      res.writeHead(302, { Location: '/app/' }); res.end(); return
    }
    // /app/* -> AI-SUPER-WORKER 构建产物
    if (url === '/app' || url.startsWith('/app/')) {
      if (serveApp(req, res)) return
    }
    if (serveStatic(req, res)) return
    if (url.startsWith('/api/')) {
      let bodyObj = {}
      try { bodyObj = JSON.parse(body.toString('utf-8')) } catch {}
      try {
        // 把请求头一并传给引擎：前端鉴权 token 放在 header（token/hash/time/nonce/platform）
        const result = await engine.handle(url, req.method, bodyObj, req.headers)
        // 流式接口：引擎返回 { __stream } 标记，直接写响应
        if (result && typeof result.__stream === 'function') { result.__stream(res); return }
        if (result !== null) { json(res, result); return }
      } catch (e) {
        console.error('[引擎错误]', url, e)
        json(res, { success: false, code: 500, message: e.message || '本地引擎处理失败', data: {} }, 500)
        return
      }
      // 引擎未识别：返回成功空结构，保证前端不报错
      json(res, { success: true, data: {}, docs: [], list: [], total: 0, code: 0 })
      return
    }
    // 其他路径：返回首页（SPA fallback）
    const idx = path.join(PUBLIC, 'index.html')
    if (fs.existsSync(idx)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(fs.readFileSync(idx))
    } else { res.writeHead(404); res.end('not found') }
  })
}

http.createServer(handler).listen(PORT, '127.0.0.1', () => {
  console.log(`[智讯AI员工·纯本地] http://127.0.0.1:${PORT}`)
  console.log(`前端资源：${PUBLIC}（镜像） / ${APP_PUBLIC}（AI-SUPER-WORKER 主界面 /app/）`)
  console.log(`业务数据：${engine.DB_FILE}（本地持久化，不连云端）`)
  console.log(`演示账号：13800138000 / zhixun123`)
  console.log(`中转 API 配置：http://127.0.0.1:${PORT}/__ai-setup`)
})

// Electron 客户端用 HTTPS（自签证书）
const certFile = path.join(__dirname, 'certs', 'cert.pem')
const keyFile = path.join(__dirname, 'certs', 'key.pem')
if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler)
    .listen(PORT + 1, '127.0.0.1', () => console.log(`[智讯AI员工·纯本地] https://127.0.0.1:${PORT + 1}`))
}
