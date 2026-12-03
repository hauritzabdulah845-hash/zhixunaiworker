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

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.map': 'application/json'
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

http.createServer(handler).listen(PORT, '127.0.0.1', () => {
  console.log(`[智讯超级员工·纯本地] http://127.0.0.1:${PORT}`)
  console.log(`主界面：${APP_PUBLIC}（/app/，根路径自动跳转）`)
})

// Electron 客户端用 HTTPS（自签证书）
const certFile = path.join(__dirname, 'certs', 'cert.pem')
const keyFile = path.join(__dirname, 'certs', 'key.pem')
if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler)
    .listen(PORT + 1, '127.0.0.1', () => console.log(`[智讯超级员工·纯本地] https://127.0.0.1:${PORT + 1}`))
}
