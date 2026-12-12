'use strict'
// 智讯超级员工 · 本机业务服务（完全脱离云端）
//  - 唯一界面：AI-SUPER-WORKER 构建产物（public-app，hash 路由，挂在 /app/ 下）
//  - 根路径与旧镜像入口 /index.html 一律 302 跳转 /app/（旧 Vue 镜像与模拟引擎已退役）
//  - HTTP 8791（浏览器）/ HTTPS 8792（Electron 客户端）

const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const https = require('node:https')

// AI-SUPER-WORKER 构建产物（智讯超级员工主界面，hash 路由，挂在 /app/ 下）
const APP_PUBLIC = path.join(__dirname, 'public-app')
const PORT = Number(process.env.ZX_SITE_PORT || 8791)
// 默认仅本机监听（127.0.0.1）；需要公网部署时用 ZX_SITE_HOST 显式指定并套 HTTPS 反向代理。
// 与交付中心 ZX_HOST 同源设计。
const HOST = process.env.ZX_SITE_HOST || '127.0.0.1'

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  // .mjs 必须按 JS MIME 下发：pdf.js 的 worker 是 module worker，
  // 回 octet-stream 会被浏览器直接拒载，PDF 解析/预览整条链路失败。
  '.mjs': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.wasm': 'application/wasm', '.pdf': 'application/pdf',
  '.csv': 'text/csv; charset=utf-8', '.xml': 'application/xml; charset=utf-8'
}

// 非法转义（如 /app/%zz）会让 decodeURIComponent 抛 URIError；
// 若不接住，异常会一路冒到 http 回调外，把整个服务进程打挂。失败时退回未解码的原始路径。
function safeDecode(p) {
  try { return decodeURIComponent(p) } catch { return p }
}

function serveApp(req, res) {
  // /app/* -> public-app（AI-SUPER-WORKER 构建产物）；找不到文件时回退到其 index.html
  const clean = safeDecode((req.url || '/').split('?')[0]).replace(/^\/app\/?/, '')
  let file = path.resolve(path.join(APP_PUBLIC, clean))
  const missing = !file.startsWith(APP_PUBLIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()
  // 带扩展名的请求是真实静态资源：缺失就如实 404，
  // 否则会把 index.html 当 JS/CSS 回给浏览器，报出误导性的 MIME 错误。
  const looksLikeAsset = /\.[A-Za-z0-9]{1,8}$/.test(clean)
  if (missing && looksLikeAsset) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
    res.end('asset not found')
    return true
  }
  if (missing) {
    file = path.join(APP_PUBLIC, 'index.html')
    if (!fs.existsSync(file)) return false
  }
  let buf = fs.readFileSync(file)
  if (path.basename(file) === 'index.html') {
    let html = buf.toString('utf-8')
    html = html.replace(/<title>[^<]*<\/title>/, '<title>智讯超级员工</title>')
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

function handler(req, res) {
  try {
    route(req, res)
  } catch (err) {
    // 兜底：任何未预期异常都回 500，绝不能让进程退出（一个畸形请求就能打挂服务是不可接受的）
    console.error('[智讯超级员工] 请求处理异常：', err)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
      res.end('internal error')
    } else {
      res.end()
    }
  }
}

function route(req, res) {
  const url = req.url || '/'
  const clean = url.split('?')[0]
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
  console.log(`[访问 ${new Date().toLocaleTimeString()}] ${req.method} ${url.slice(0, 90)}`)
  // 根路径与旧镜像入口 -> 主界面
  if (clean === '/' || clean === '' || clean === '/index.html') {
    res.writeHead(302, { Location: '/app/' }); res.end(); return
  }
  // /app/* -> AI-SUPER-WORKER 构建产物
  if (clean === '/app' || clean.startsWith('/app/')) {
    if (serveApp(req, res)) return
  }
  // 旧模拟引擎已退役：/api/* 不再返回种子数据
  if (clean.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
    res.end(JSON.stringify({ success: false, code: 404, message: '本地模拟引擎已退役', data: {} }))
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('not found')
}

http.createServer(handler).listen(PORT, HOST, () => {
  console.log(`[智讯超级员工·纯本地] http://${HOST}:${PORT}`)
  console.log(`主界面：${APP_PUBLIC}（/app/，根路径自动跳转）`)
})

// Electron 客户端可用的 HTTPS（自签证书）。key.pem 不入库，缺失时明确提示而不是静默不启。
const certFile = path.join(__dirname, 'certs', 'cert.pem')
const keyFile = path.join(__dirname, 'certs', 'key.pem')
if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler)
    .listen(PORT + 1, HOST, () => console.log(`[智讯超级员工·纯本地] https://${HOST}:${PORT + 1}`))
} else {
  console.warn(`[智讯超级员工] 未找到 certs/key.pem，已跳过 HTTPS ${PORT + 1}（走 HTTP ${PORT}；客户端默认也连 HTTP ${PORT}）`)
  console.warn(`[智讯超级员工] 需要 HTTPS 时自行生成：openssl req -x509 -newkey rsa:2048 -nodes -keyout certs/key.pem -out certs/cert.pem -days 3650 -subj "/CN=127.0.0.1"`)
}
