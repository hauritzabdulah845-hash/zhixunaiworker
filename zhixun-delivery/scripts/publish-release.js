'use strict'
// 发布版本：校验产物 -> 计算 sha512 -> 调用交付中心登记。
// 用法：node scripts/publish-release.js <产物路径> <版本> [stable|beta] [灰度百分比]

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const http = require('node:http')
const https = require('node:https')

const file = path.resolve(process.argv[2] || '')
const version = process.argv[3]
const channel = process.argv[4] || 'stable'
const percent = Number(process.argv[5] ?? 100)
const center = process.env.ZX_CENTER || 'http://127.0.0.1:8787'
const password = process.env.ZX_ADMIN_PASSWORD || ''

if (!version || !fs.existsSync(file)) {
  console.error('用法: node scripts/publish-release.js <产物路径> <版本> [stable|beta] [百分比]')
  process.exit(1)
}

const hash = crypto.createHash('sha512').update(fs.readFileSync(file)).digest('hex')
const destDir = path.resolve(__dirname, '..', 'server', 'data', 'releases')
fs.mkdirSync(destDir, { recursive: true })
const dest = path.join(destDir, path.basename(file))
fs.copyFileSync(file, dest)
console.log('产物已复制到', dest)
console.log('sha512:', hash)

function request(url, opts) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const mod = u.protocol === 'http:' ? http : https
    const body = JSON.stringify(opts.body || {})
    const req = mod.request(u, {
      method: opts.method || 'POST', timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        ...(opts.cookie ? { Cookie: opts.cookie } : {})
      }
    }, res => {
      let d = ''
      res.on('data', c => { d += c })
      res.on('end', () => resolve({ status: res.statusCode, body: d, cookie: res.headers['set-cookie'] }))
    })
    req.on('timeout', () => req.destroy(new Error('超时')))
    req.on('error', reject)
    req.end(body)
  })
}

;(async () => {
  if (!password) {
    console.log('未设置 ZX_ADMIN_PASSWORD，跳过自动登记。')
    console.log('请登录管理后台 /admin 的「版本与灰度」手动登记：')
    console.log(JSON.stringify({ version, channel, rolloutPercent: percent, fileName: path.basename(file), sha512: hash }, null, 2))
    return
  }
  const login = await request(`${center}/api/admin/login`, { body: { password } })
  const cookie = (login.cookie || []).map(c => c.split(';')[0]).join('; ')
  const isAsar = path.extname(file) === '.asar'
  const res = await request(`${center}/api/admin/release`, {
    cookie,
    body: {
      version,
      channel,
      rolloutPercent: percent,
      artifactType: isAsar ? 'asar' : 'exe',
      fileName: path.basename(file)
    }
  })
  console.log('登记结果:', res.status, res.body.slice(0, 300))
})().catch(e => { console.error('发布失败:', e.message); process.exit(1) })
