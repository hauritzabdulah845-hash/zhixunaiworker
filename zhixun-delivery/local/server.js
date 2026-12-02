'use strict'
/**
 * 智讯数字员工 · 本地业务服务
 * 本机独立页面与 API 服务，供上线前本地跑通，不连接外部业务后台。
 * 零第三方依赖，Node.js 18+ 直接运行，默认 127.0.0.1:8790
 *
 * 设计目标：将来上服务器时，只需把交付中心的 rendererUrl/baseUrl
 * 从 http://127.0.0.1:8790 改成正式域名，其余代码不用动。
 */

const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { URL } = require('node:url')

const HOST = process.env.ZX_LOCAL_HOST || '127.0.0.1'
const PORT = Number(process.env.ZX_LOCAL_PORT || 8790)
const DATA_DIR = path.join(__dirname, 'data')
const PUBLIC_DIR = path.join(__dirname, 'public')
fs.mkdirSync(DATA_DIR, { recursive: true })

const COLLECTIONS = ['users', 'agents', 'customers', 'tasks', 'messages', 'settings']
const db = {}

function readDb(name) {
  const file = path.join(DATA_DIR, `${name}.json`)
  if (!fs.existsSync(file)) return null
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) } catch { return null }
}
function writeDb(name) {
  const file = path.join(DATA_DIR, `${name}.json`)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(db[name], null, 2) + '\n', 'utf-8')
  fs.renameSync(tmp, file)
}

function seed() {
  const now = Date.now()
  const defaults = {
    users: [
      { id: 'u1', username: 'admin', passwordHash: hashPwd('zhixun@2026'), name: '智讯管理员', role: 'admin', status: 'active' },
      { id: 'u2', username: 'demo', passwordHash: hashPwd('demo1234'), name: '演示员工', role: 'user', status: 'active' }
    ],
    agents: [
      { id: 'a1', name: '获客助手', type: '获客', status: 'running', model: 'deepseek-chat', desc: '自动添加好友并发送欢迎语', today: 38, total: 1260, createdAt: now - 86400000 * 12 },
      { id: 'a2', name: '客服接待', type: '客服', status: 'running', model: 'deepseek-chat', desc: '解答常见咨询并转人工', today: 126, total: 4380, createdAt: now - 86400000 * 20 },
      { id: 'a3', name: '朋友圈运营', type: '运营', status: 'paused', model: 'qwen-plus', desc: '定时发布朋友圈内容', today: 0, total: 320, createdAt: now - 86400000 * 5 },
      { id: 'a4', name: '群管理', type: '运营', status: 'stopped', model: 'deepseek-chat', desc: '群消息巡检与关键词提醒', today: 0, total: 88, createdAt: now - 86400000 * 3 }
    ],
    customers: [
      { id: 'c1', name: '张伟', phone: '138****6621', source: '微信', status: '跟进中', tags: ['意向客户', '高价值'], owner: '获客助手', createdAt: now - 3600000 * 2 },
      { id: 'c2', name: '李娜', phone: '139****3388', source: '抖音', status: '已成交', tags: ['已成交'], owner: '客服接待', createdAt: now - 3600000 * 6 },
      { id: 'c3', name: '王强', phone: '137****1209', source: '微信', status: '新客户', tags: ['待跟进'], owner: '获客助手', createdAt: now - 3600000 * 10 },
      { id: 'c4', name: '陈敏', phone: '136****7745', source: '小红书', status: '跟进中', tags: ['意向客户'], owner: '客服接待', createdAt: now - 3600000 * 26 },
      { id: 'c5', name: '刘洋', phone: '135****9912', source: '微信', status: '已流失', tags: ['沉睡客户'], owner: '获客助手', createdAt: now - 3600000 * 50 }
    ],
    tasks: [
      { id: 't1', title: '批量发送新品通知', agent: '获客助手', status: 'running', progress: 68, total: 500, createdAt: now - 1800000 },
      { id: 't2', title: '朋友圈定时发布（第 3 条）', agent: '朋友圈运营', status: 'pending', progress: 0, total: 1, createdAt: now - 3600000 },
      { id: 't3', title: '客户标签批量整理', agent: '客服接待', status: 'done', progress: 120, total: 120, createdAt: now - 86400000 },
      { id: 't4', title: '群消息关键词巡检', agent: '群管理', status: 'failed', progress: 12, total: 100, createdAt: now - 86400000 * 2 }
    ],
    messages: [
      { id: 'm1', from: '张伟', content: '你们这个产品支持私有化部署吗？', time: now - 600000, direction: 'in', agent: '客服接待' },
      { id: 'm2', from: '客服接待', content: '支持的，我们提供完整私有化方案，方便留个联系方式吗？', time: now - 540000, direction: 'out', agent: '客服接待' },
      { id: 'm3', from: '李娜', content: '已经付款了，什么时候开通？', time: now - 3600000, direction: 'in', agent: '客服接待' },
      { id: 'm4', from: '王强', content: '想了解一下报价', time: now - 7200000, direction: 'in', agent: '获客助手' }
    ],
    settings: {
      brand: '智讯科技',
      product: '智讯数字员工',
      aiBaseUrl: '',
      aiKey: '',
      welcomeMessage: '您好，我是智讯数字员工，很高兴为您服务！',
      autoReply: true,
      workHours: '09:00-18:00'
    }
  }
  for (const name of COLLECTIONS) {
    const existing = readDb(name)
    if (existing !== null) { db[name] = existing; continue }
    db[name] = defaults[name]
    writeDb(name)
  }
  if (!fs.existsSync(path.join(DATA_DIR, 'secret.key'))) {
    fs.writeFileSync(path.join(DATA_DIR, 'secret.key'), crypto.randomBytes(32).toString('hex'), { mode: 0o600 })
  }
}

function hashPwd(p) {
  const s = crypto.randomBytes(16).toString('hex')
  return `${s}:${crypto.scryptSync(String(p), s, 64).toString('hex')}`
}
function checkPwd(p, stored) {
  if (!stored || !stored.includes(':')) return false
  const [s, h] = stored.split(':')
  const a = crypto.scryptSync(String(p), s, 64).toString('hex')
  return Buffer.from(a).equals(Buffer.from(h))
}
function secret() { return fs.readFileSync(path.join(DATA_DIR, 'secret.key'), 'utf-8').trim() }
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url')
  return `${body}.${mac}`
}
function verify(token) {
  if (!token || !token.includes('.')) return null
  const [b, m] = token.split('.')
  const exp = crypto.createHmac('sha256', secret()).update(b).digest('base64url')
  if (!Buffer.from(m).equals(Buffer.from(exp))) return null
  try { return JSON.parse(Buffer.from(b, 'base64url').toString()) } catch { return null }
}

function json(res, code, data, headers = {}) {
  const payload = JSON.stringify(data)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload), 'Cache-Control': 'no-store', ...headers })
  res.end(payload)
}
function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => {
      const t = Buffer.concat(chunks).toString()
      if (!t) return resolve({})
      try { resolve(JSON.parse(t)) } catch { reject(new Error('JSON 格式错误')) }
    })
    req.on('error', reject)
  })
}
function authUser(req) {
  const h = req.headers.authorization || ''
  return verify(h.replace(/^Bearer\s+/i, ''))
}
function requireAuth(req, res) {
  const u = authUser(req)
  if (!u) { json(res, 401, { code: 401, message: '请先登录' }); return null }
  return u
}
function uid(prefix) { return prefix + crypto.randomUUID().slice(0, 8) }
function serveStatic(res, file, type) {
  if (!fs.existsSync(file)) return json(res, 404, { code: 404, message: '文件不存在' })
  const stat = fs.statSync(file)
  res.writeHead(200, { 'Content-Type': type || 'application/octet-stream', 'Content-Length': stat.size })
  fs.createReadStream(file).pipe(res)
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' }

async function route(req, res) {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
  const p = u.pathname
  const m = req.method

  if (p === '/api/health' && m === 'GET') {
    return json(res, 200, { code: 0, data: { status: 'ok', service: 'zhixun-local-business', time: Date.now() } })
  }

  if (p === '/api/auth/login' && m === 'POST') {
    const b = await body(req)
    const user = db.users.find(x => x.username === b.username && x.status === 'active')
    if (!user || !checkPwd(b.password || '', user.passwordHash)) {
      return json(res, 401, { code: 401, message: '账号或密码错误' })
    }
    return json(res, 200, {
      code: 0,
      data: {
        token: sign({ sub: user.id, name: user.name, role: user.role, iat: Date.now() }),
        user: { id: user.id, username: user.username, name: user.name, role: user.role }
      }
    })
  }

  if (p === '/api/auth/me' && m === 'GET') {
    const a = requireAuth(req, res); if (!a) return
    return json(res, 200, { code: 0, data: { id: a.sub, name: a.name, role: a.role } })
  }

  if (p === '/api/dashboard' && m === 'GET') {
    const a = requireAuth(req, res); if (!a) return
    const today = new Date().toDateString()
    const running = db.agents.filter(x => x.status === 'running')
    return json(res, 200, {
      code: 0,
      data: {
        stats: {
          agents: db.agents.length,
          runningAgents: running.length,
          customers: db.customers.length,
          todayCustomers: db.customers.filter(x => new Date(x.createdAt).toDateString() === today).length,
          todayMessages: running.reduce((s, x) => s + x.today, 0),
          runningTasks: db.tasks.filter(x => x.status === 'running').length
        },
        trend: [
          { day: '周一', value: 42 }, { day: '周二', value: 58 }, { day: '周三', value: 51 },
          { day: '周四', value: 76 }, { day: '周五', value: 88 }, { day: '周六', value: 63 }, { day: '周日', value: 71 }
        ],
        recentTasks: db.tasks.slice(0, 5),
        agentRank: db.agents.map(x => ({ name: x.name, total: x.total })).sort((x, y) => y.total - x.total)
      }
    })
  }

  // 通用集合 CRUD：agents / customers / tasks / messages
  const crud = /^\/api\/(agents|customers|tasks|messages)(?:\/([\w-]+))?$/.exec(p)
  if (crud) {
    const a = requireAuth(req, res); if (!a) return
    const [, name, id] = crud
    const list = db[name]
    if (m === 'GET') {
      let out = list.slice()
      if (id) out = out.find(x => x.id === id)
      if (!id) {
        const q = u.searchParams.get('q')
        if (q) out = out.filter(x => JSON.stringify(x).toLowerCase().includes(q.toLowerCase()))
        const status = u.searchParams.get('status')
        if (status) out = out.filter(x => x.status === status)
      }
      return json(res, 200, { code: 0, data: out })
    }
    if (m === 'POST') {
      const b = await body(req)
      const item = { id: uid(name[0]), createdAt: Date.now(), ...b }
      list.unshift(item)
      writeDb(name)
      return json(res, 200, { code: 0, data: item })
    }
    if (m === 'PUT' && id) {
      const b = await body(req)
      const idx = list.findIndex(x => x.id === id)
      if (idx < 0) return json(res, 404, { code: 404, message: '记录不存在' })
      list[idx] = { ...list[idx], ...b, id }
      writeDb(name)
      return json(res, 200, { code: 0, data: list[idx] })
    }
    if (m === 'DELETE' && id) {
      const idx = list.findIndex(x => x.id === id)
      if (idx < 0) return json(res, 404, { code: 404, message: '记录不存在' })
      list.splice(idx, 1)
      writeDb(name)
      return json(res, 200, { code: 0 })
    }
  }

  if (p === '/api/settings' && m === 'GET') {
    const a = requireAuth(req, res); if (!a) return
    return json(res, 200, { code: 0, data: db.settings })
  }
  if (p === '/api/settings' && m === 'POST') {
    const a = requireAuth(req, res); if (!a) return
    const b = await body(req)
    db.settings = { ...db.settings, ...b }
    writeDb('settings')
    return json(res, 200, { code: 0, data: db.settings })
  }

  // 业务页面：默认返回单页应用
  if (m === 'GET') {
    const rel = p === '/' ? 'index.html' : p.replace(/^\//, '')
    if (rel.includes('..')) return json(res, 400, { code: 400, message: '非法路径' })
    const ext = path.extname(rel)
    return serveStatic(res, path.join(PUBLIC_DIR, rel), MIME[ext] || 'text/html; charset=utf-8')
  }
  return json(res, 404, { code: 404, message: 'Not found' })
}

seed()

const server = http.createServer((req, res) => {
  route(req, res).catch(e => {
    console.error('[local-business]', e)
    if (!res.headersSent) json(res, 500, { code: 500, message: e.message || '服务器错误' })
    else res.end()
  })
})

server.listen(PORT, HOST, () => {
  console.log(`[智讯本地业务] http://${HOST}:${PORT}`)
  console.log(`[智讯本地业务] 演示账号 admin / zhixun@2026 或 demo / demo1234`)
  console.log(`[智讯本地业务] 数据目录: ${DATA_DIR}`)
})
