'use strict'
// 智讯AI员工 · 纯本地业务引擎（完全脱离云端）
// 前端：真实站点镜像；后端：本地 JSON 数据库 + 接口模拟。
// 目标：字段结构匹配真实前端，让各页面能真实渲染，而不是返回空壳。

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const menus = require('./lib/menus')
const seedData = require('./lib/seed-data')
const ai = require('./lib/ai-proxy')
const admin = require('./lib/admin')

const DATA_DIR = path.join(__dirname, 'data')
const DB_FILE = path.join(DATA_DIR, 'db.json')
fs.mkdirSync(DATA_DIR, { recursive: true })

const now = () => Date.now()
const iso = (t) => new Date(t || Date.now()).toISOString()
const uid = (p = 'id') => p + '-' + crypto.randomBytes(6).toString('hex')

const DEMO_USER = {
  token: 'zx-local-token', id: 'U-0001', userId: 'U-0001',
  phone: '13800138000', name: '智讯演示账号', nickname: '智讯演示账号', username: '智讯演示账号', realname: '智讯演示账号',
  avatar: '', role: 'admin', isAdmin: true, companyId: 'ZX-0001', companyName: '智讯科技',
  project: 1, status: 1, vip: true,
  // 前端权限判断依赖 user.company.companyRole：hq 才显示完整管理后台；
  // memberRole / isSuperAdmin 决定「用户菜单 / 管理后台菜单」切换与超管按钮。
  company: { id: 'ZX-0001', name: '智讯科技', shortName: '智讯科技', companyRole: 'hq', project: 1 },
  companyRole: 'hq', memberRole: 'owner', isSuperAdmin: true, hasSuperior: false,
  menus: menus.all()
}

let db = null
function load() {
  if (db) return db
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'))
      // 版本升级：保留用户已产生的数据，空集合用新种子填充
      if (!raw._meta || raw._meta.version < 2) {
        const fresh = seedData.build()
        db = { ...fresh }
        for (const k of Object.keys(raw)) {
          if (k === '_meta') continue
          const rv = raw[k]
          // 只保留非空的用户数据；空数组/空对象用新种子替换
          if (Array.isArray(rv) ? rv.length > 0 : (rv && typeof rv === 'object' ? Object.keys(rv).length > 0 : rv != null)) {
            db[k] = rv
          }
        }
        db._meta = fresh._meta
        save()
      } else db = raw
    } else { db = seedData.build(); save() }
  } catch (e) { db = seedData.build(); save() }
  return db
}
function save() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8') }

// ===== 返回结构 =====
function listResult(rows, body) {
  const b = body || {}
  const page = Number(b.page || b.pageNo || b.current || b.pageIndex) || 1
  const limit = Number(b.limit || b.pageSize || b.size) || 20
  const start = (page - 1) * limit
  const docs = rows.slice(start, start + limit)
  const total = rows.length
  return {
    success: true, code: 0, message: 'ok',
    data: {
      docs, list: docs, items: docs, records: docs, rows: docs,
      total, totalCount: total, count: docs.length, page, pageSize: limit, limit,
      hasMore: start + limit < total, pages: Math.ceil(total / limit)
    },
    docs, total
  }
}
function oneResult(row) { return { success: true, code: 0, message: 'ok', data: row || {} } }
function okResult(data) { return { success: true, code: 0, message: 'ok', data: data === undefined ? {} : data } }

// 密码比对：前端会把密码做 MD5 后提交，数据库里可能是明文也可能是 MD5，两种都兼容
function md5(s) { return crypto.createHash('md5').update(String(s)).digest('hex') }
function passwordMatches(input, stored) {
  if (input == null || stored == null) return false
  const a = String(input), s = String(stored)
  if (a === s) return true                    // 明文对明文
  if (md5(a) === s.toLowerCase()) return true // 前端 MD5 vs 库里 MD5
  if (a.toLowerCase() === md5(s)) return true // 前端明文 vs 库里 MD5
  return false
}

// 前端统计：兼容 .created.total / .published.total 和 .total / .count 两种访问方式
function statBlock(n) {
  const per = {
    today: n, week: n * 5, thisWeek: n * 5, month: n * 18, thisMonth: n * 18,
    year: n * 180, thisYear: n * 180, all: n * 420, total: n * 420
  }
  const trend = [8, 12, 10, 18, 22, 19, n].map(x => Math.max(0, Math.round(x)))
  const out = {}
  for (const k of Object.keys(per)) {
    out[k] = {
      total: per[k], count: per[k], value: per[k], trend, series: trend, growth: 12.5,
      created: { total: per[k], count: per[k] },
      published: { total: Math.round(per[k] * 0.8), count: Math.round(per[k] * 0.8) }
    }
  }
  out.trend = trend; out.series = trend; out.growth = 12.5; out.total = n * 420
  out.created = { total: n * 420, count: n * 420 }
  out.published = { total: Math.round(n * 336), count: Math.round(n * 336) }
  return out
}
function chatStatBlock(base) {
  const out = {}
  const makeSlot = (b) => ({
    total: b, count: b, conversations: b, messages: b * 3,
    created: { total: b, count: b },
    published: { total: Math.round(b * 0.8), count: Math.round(b * 0.8) },
    wechat: { conversations: b, messages: b * 3, contacts: Math.round(b * 0.7) },
    douyin: { conversations: Math.round(b * 0.6), messages: b * 2, contacts: Math.round(b * 0.4) },
    trend: [8, 12, 10, 18, 22, 19, b]
  })
  for (const k of ['today', 'week', 'thisWeek', 'month', 'thisMonth', 'year', 'thisYear', 'all']) {
    out[k] = makeSlot(base)
  }
  out.total = base * 20; out.trend = [8, 12, 10, 18, 22, 19, base]
  out.created = { total: base * 20, count: base * 20 }
  out.published = { total: Math.round(base * 16), count: Math.round(base * 16) }
  return out
}
function dashboardStats() {
  const d = db
  const createdToday = d.articles.length + d.images.length + d.videos.length
  const publishedToday = d.publishRecords.filter(r => r.status === 'success' || r.status === 2).length
  const convCount = d.conversations.length
  const outreachToday = d.outreach.reduce((s, o) => s + (o.addedCount || 0), 0) + 320
  const boundAccounts = d.officialAccounts.filter(a => a.bound !== false).length
  const week = (v) => Math.round(v * 5)
  return okResult({
    // 数据中心兼容字段（保留给其他页面）
    contentGeneration: statBlock(createdToday),
    platformPublish: statBlock(d.publishRecords.length * 2),
    commentStats: statBlock(d.comments.length + 168),
    douyinDMStats: statBlock(86),
    chatServiceStats: chatStatBlock(convCount * 8),
    wechatAddFriendStats: statBlock(outreachToday),
    momentsPublishStats: statBlock(d.moments.length + 45),
    momentsInteractionStats: statBlock(d.moments.length * 6 + 210),
    // 工作台扁平结构（前端 summary() 直接访问）
    today: {
      created: { total: createdToday, count: createdToday },
      published: { total: publishedToday, count: publishedToday },
      conversations: { total: convCount, count: convCount },
      outreach: { total: outreachToday, count: outreachToday }
    },
    week: {
      created: week(createdToday), published: week(publishedToday),
      conversations: week(convCount), outreach: week(outreachToday)
    },
    available: {
      conversations: { total: convCount, count: convCount },
      outreach: { total: outreachToday, count: outreachToday },
      knowledgeFiles: { total: d.knowledgeFiles.length, count: d.knowledgeFiles.length },
      boundAccounts: { total: boundAccounts, count: boundAccounts }
    },
    knowledgeFiles: { total: d.knowledgeFiles.length, count: d.knowledgeFiles.length },
    boundAccounts: { total: boundAccounts, count: boundAccounts },
    hasCreated: createdToday > 0,
    hasPublished: publishedToday > 0,
    hasReceived: convCount > 0,
    // onboarding：前端读取的是「引导进度的能力可用状态」，available 子对象必须存在
    onboarding: {
      knowledgeFiles: d.knowledgeFiles.length,
      hasCreated: createdToday > 0,
      hasPublished: publishedToday > 0,
      hasReceived: convCount > 0,
      boundAccounts,
      available: {
        knowledgeFiles: true, hasCreated: true, hasPublished: true,
        hasReceived: true, boundAccounts: true
      },
      // 保留步骤态，供其它视图使用
      understand: d.knowledgeFiles.length > 0, configure: d.agents.length > 0,
      create: createdToday > 0, publish: publishedToday > 0, receive: convCount > 0
    },
    // 保留给其他页面的扁平字段
    agentCount: d.agents.length, contactCount: d.contacts.length,
    customerCount: d.contacts.length, taskCount: d.tasks.length,
    messageCount: convCount * 20, todayMessages: 488,
    onlineAgents: d.agents.filter(a => a.isEnabled === true || a.status === 1 || a.status === 'online' || a.status === 'running' || a.status === 'active').length,
    balance: 999999,
    trend: [12, 18, 15, 22, 28, 20, 35], series: [12, 18, 15, 22, 28, 20, 35]
  })
}

// 集合映射：接口模块 -> 数据库集合
const COLLECTION_MAP = {
  'chat-agent': 'agents', chat_agent: 'agents', agent: 'agents',
  'material': 'materials', 'material/article': 'articles', 'material/video': 'videos',
  'material/keyword': 'keywords', 'material/speaker': 'digitalAssets',
  'material/publish/record': 'publishRecords', 'material/publish/task': 'publishTasks',
  'material/official-media': 'officialAccounts', 'material/benchmark-accounts': 'benchmarkAccounts',
  'auto/article': 'articles',
  'knowledge': 'knowledgeFiles', 'enterprise-knowledge': 'knowledgeFiles',
  'enterprise-material': 'knowledgeFiles',
  'knowledge/dataset': 'knowledge', 'knowledge/file': 'knowledgeFiles',
  'qa-library': 'qaEntries', 'qa_library': 'qaEntries',
  'image-generation': 'images', 'ai-creation': 'images',
  'video-generation': 'videos', 'video-remake': 'videoRemakeTasks',
  'digital-asset': 'digitalAssets',
  'digital-asset/asset': 'digitalAssets', 'digital-asset/group': 'digitalGroups',
  'digital-asset/group/virtual': 'digitalGroups', 'digital-asset/character-card': 'characterCards',
  'avatar': 'avatars',
  'outreach': 'outreach', 'wechat-add-friend': 'outreach', 'wechat-mass-message': 'outreach',
  'moments-publish': 'moments', 'moments-interaction': 'comments',
  'promptrole': 'prompts', 'promptRole': 'prompts',
  'plan': 'publishTasks', 'publish': 'publishRecords', 'compute': 'ledger',
  'material/publish/pending': 'publishPending',
  'chatsession': 'chatSessions', 'chat': 'chatSessions',
  'company': 'members', 'company/members': 'members',
  'my': 'ledger', 'mp': 'mpAccounts', 'wecom-kf': 'wecomAccounts'
}
function collectionOf(mod) {
  if (COLLECTION_MAP[mod]) return COLLECTION_MAP[mod]
  if (db[mod]) return mod
  const plural = { contact: 'contacts', conversation: 'conversations', task: 'tasks', article: 'articles', video: 'videos', image: 'images', member: 'members', record: 'publishRecords' }
  return plural[mod] || (db[mod + 's'] ? mod + 's' : 'misc')
}

// 从路径里推断模块（去掉末尾动作）
function moduleOf(p) {
  const seg = p.split('/').filter(Boolean)
  if (seg.length >= 2) {
    const last = seg[seg.length - 1]
    if (/^(list|create|update|delete|remove|get|detail|info|stats|stat|count|search|query|page|toggle|status|start|stop|save|list_by_page|docs)$/.test(last)) {
      const m = seg.slice(0, -1).join('/')
      if (COLLECTION_MAP[m] || db[m]) return m
    }
  }
  return seg[0] || ''
}

// ===== 专门接口（优先于通用 CRUD）=====
async function special(p, b, method, urlPath, headers = {}) {
  load()
  // 从 URL query string 解析参数（兼容 GET 方式）
  const qs = (() => {
    const raw = (urlPath || '').split('?')[1] || ''
    const out = {}
    for (const kv of raw.split('&')) {
      if (!kv) continue
      const eq = kv.indexOf('=')
      if (eq >= 0) out[decodeURIComponent(kv.slice(0, eq))] = decodeURIComponent(kv.slice(eq + 1))
    }
    return out
  })()
  // 前端把鉴权信息放在请求头：token / hash / time / nonce / platform
  const headerToken = String(headers.token || headers.Token || '').trim()
  // 统一错误结构：前端只识别 error 字段并弹提示
  const fail = (msg, code = 400) => ({ success: false, code, error: msg, message: msg, data: {} })
  // 管理后台（/admin/*）是独立子系统，优先分发给它，避免落到通用 CRUD 的 misc 空集合
  const adminResult = admin.handle(p, b, { ok: okResult, list: listResult })
  if (adminResult) return adminResult
  // 品牌
  if (p === '/branding_config') return okResult({
    systemName: '智讯AI员工', loginTitle: '欢迎使用智讯AI员工',
    loginDescription: '智讯科技 · 数字员工智能工作平台',
    companyName: '智讯科技', companyShortName: '智讯科技',
    tel: '400-000-0000', email: 'service@zhixun-tech.com',
    logo: '', loginLogo: '', ico: '', loginBg: '',
    agreementContent: '欢迎使用智讯AI员工。本系统为本地版本，数据保存在本机。',
    privacyContent: '智讯科技重视您的隐私保护。本系统完全本地运行，数据不上传任何服务器。',
    version: '1.0.68'
  })
  // 登录（校验账号密码）
  if (p === '/login' || p === '/sms/login' || p === '/dev-login') {
    const all = { ...qs, ...b }
    const phone = String(all.phone || '').trim()
    const password = String(all.password || '').trim()
    const code = String(all.code || '').trim()
    // 登录成功返回完整用户档案：前端直接用这个对象渲染侧边栏（realname / company / menus）
    const loginPayload = (u) => ({ ...DEMO_USER, token: 'zx-local-token', id: u.id, userId: u.id, phone: u.phone,
      name: u.name, nickname: u.name, username: u.name, realname: u.name, role: u.role || 'admin' })
    // 验证码登录（type=2）：本地版不校验短信，凭手机号放行
    if (Number(all.type) === 2) {
      if (!phone) return fail('请输入手机号')
      const u = (db.users || []).find(x => String(x.phone) === phone)
      if (!u) return fail('该手机号未注册', 401)
      return okResult(loginPayload(u))
    }
    if (!phone && !code) return fail('请输入手机号和密码')
    if (!password) return fail('请输入密码')
    const user = (db.users || []).find(u => String(u.phone) === phone && passwordMatches(password, u.password))
    if (!user) return fail('账号或密码错误', 401)
    return okResult(loginPayload(user))
  }
  if (p === '/logout' || p === '/sms/reset' || p === '/user/change_password') return okResult({})
  // 用户态（校验 token：优先请求头，其次 body / query）
  if (p === '/user/auth') {
    const all = { ...qs, ...b }
    const token = headerToken || String(all.token || '').trim()
    if (!token || token !== 'zx-local-token') return fail('未登录或登录已过期', 401)
    return okResult(DEMO_USER)
  }
  if (p === '/user/company/get') return okResult({ id: 'ZX-0001', name: '智讯科技', shortName: '智讯科技', companyRole: 'hq', project: 1, tel: '400-000-0000', email: 'service@zhixun-tech.com' })
  if (p === '/home/web_user') return okResult(DEMO_USER)
  // 菜单（主界面菜单由 /user/auth 下发；管理后台菜单见 lib/admin.js）
  // 余额
  if (p === '/compute/balance') return okResult({
    balanceMinor: 99999900, balanceYuan: 999999, pointValueMinor: 100,
    balance: 999999, total: 999999, used: 0, unit: '次', low: false
  })
  if (p === '/sync_time') return okResult(now())
  if (p === '/upload-policy') return okResult({ url: '', host: '', policy: '', signature: '' })
  // 工作台 / 数据中心
  if (p === '/dashboard/stats' || p === '/workbench/summary' || p === '/ai-marketing/dashboard') return dashboardStats()
  // 模型能力清单（从本地中转配置读取，让下拉框有真实选项）
  if (p === '/llm-gateway/models' || p === '/llm/vision_models') {
    const c = ai.readConfig()
    const list = [
      { id: c.chatModel, name: c.chatModel + '（对话）', provider: 'relay', capability: ['chat'] },
      { id: c.visionModel, name: c.visionModel + '（视觉）', provider: 'relay', capability: ['chat', 'vision'] },
      { id: c.imageModel, name: c.imageModel + '（生图）', provider: 'relay', capability: ['imagine'] }
    ]
    return okResult(list)
  }
  if (p === '/image-generation/capabilities') return okResult([
    { id: 'none', name: '标准生成', desc: '文生图' },
    { id: 'scene', name: '场景生成', desc: '带背景场景' },
    { id: 'flat_to_3d', name: '平面转3D', desc: '立体效果' }
  ])
  if (p === '/digital-asset/supply-status') return okResult({ status: 'ready', available: true, message: '中转模式' })
  if (p === '/knowledge/config/check') return okResult({ configured: true, status: 'ok', items: [] })
  if (p === '/knowledge/index') return okResult({ datasets: db.knowledge.length, files: db.knowledgeFiles.length, status: 'ready' })
  if (p === '/weixin-channel/status') return okResult({ online: false, logged: false, status: 'offline', message: '本地演示：未连接真实微信' })
  if (p === '/agent/index') return listResult(db.agents, b)
  if (p === '/material/category/list') return okResult([
    { id: 'all', name: '全部素材', count: db.materials.length },
    { id: 'image', name: '图片', count: db.materials.filter(m => m.type === 'image').length },
    { id: 'video', name: '视频', count: db.materials.filter(m => m.type === 'video').length },
    { id: 'article', name: '文章', count: db.materials.filter(m => m.type === 'article').length }
  ])
  // 智能体统计
  if (p === '/chat-agent/today-stats') return okResult({ todayMessages: 488, totalMessages: 12561, friendsAdded: 211, replyRate: 0.91, activeAgents: db.agents.length })
  // 话术库统计
  if (p === '/qa-library/stats/summary') return okResult({ total: db.qaEntries.length, approved: db.qaEntries.filter(x => x.status === 2).length, pending: db.qaEntries.filter(x => x.status === 1).length, hits: db.qaEntries.reduce((s, x) => s + (x.hits || 0), 0) })
  // 发布统计
  if (p === '/material/publish/record/stats' || p === '/material/publish/record/today-count') return okResult({ total: db.publishRecords.length, success: db.publishRecords.filter(x => x.status === 'success').length, failed: db.publishRecords.filter(x => x.status === 'failed').length, today: 12 })
  if (p === '/material/publish/pending/stats' || p === '/material/publish/pending/review-stats') return okResult({ total: 8, pending: 5, approved: 2, rejected: 1 })
  if (p === '/material/official-media/platform-counts') {
    const counts = {}
    db.officialAccounts.forEach(a => { counts[a.platform] = (counts[a.platform] || 0) + 1 })
    return okResult(counts)
  }
  if (p === '/material/official-media/today-publish-stats') return okResult({ total: 23, success: 21, failed: 2 })
  if (p === '/material/video/statusCount' || p === '/material/video/status-count') return okResult({ all: db.videos.length, published: 6, draft: 4, failed: 1 })
  if (p === '/material/article/status-count') return okResult({ all: db.articles.length, completed: 6, generating: 2, pending: 2, failed: 2 })
  if (p === '/avatar/count' || p === '/material/speaker/count') return okResult({ count: db.avatars.length })
  if (p === '/compute/usageDetail' || p === '/my/usage-detail' || p === '/my/compute-ledger' || p === '/company/members/usage') return listResult(db.ledger, b)

  // ===== 本地中转 AI 配置 =====
  if (p === '/local/ai-config') {
    if (method === 'GET') return okResult(ai.publicConfig())
    ai.saveConfig(b)
    return okResult(ai.publicConfig())
  }
  if (p === '/local/ai-test') {
    const r = await ai.testConnection()
    return { success: r.ok, code: r.ok ? 0 : 1, message: r.error || '连接成功', data: r }
  }

  // ===== AI 对话：流式 / 非流式 =====
  if (p === '/llm/generate') {
    return { __stream: (res) => ai.streamChat({ content: b.content, type: b.type, res }) }
  }
  if (p === '/llm/completion' || p === '/promptRole/chat' || p === '/knowledge/chat') {
    return ai.chatOnce({ content: b.content || b.query || b.message, type: b.type }).then(r => {
      if (r.ok) return okResult({ content: r.text, type: 'text', done: true })
      return { success: false, code: 1, message: r.error, data: { content: '', error: r.error } }
    })
  }

  // ===== 图片生成：异步任务，前端轮询 =====
  if (p === '/image-generation/create') {
    const row = {
      _id: uid('img'), id: uid('IMG'), prompt: b.prompt || b.content || b.desc || '',
      status: 'processing', imageUrl: '', cover: '', error: '',
      size: b.size || '1024x1024', style: b.style || '', engine: ai.readConfig().imageModel,
      capability: b.capability || 'none', createdAt: iso(), updatedAt: iso()
    }
    db.images.unshift(row); save()
    ai.generateImage({ prompt: row.prompt, size: row.size, n: 1 }).then(r => {
      row.status = r.ok ? 'success' : 'failed'
      row.imageUrl = r.ok ? r.urls[0] : ''
      row.cover = row.imageUrl
      row.error = r.ok ? '' : r.error
      row.updatedAt = iso(); save()
      console.log('[图片生成]', row.status, r.ok ? row.imageUrl.slice(0, 60) : row.error)
    }).catch(e => { row.status = 'failed'; row.error = e.message; row.updatedAt = iso(); save() })
    return okResult(row)
  }

  // ===== 文章生成：先建记录(生成中)，后台调中转补正文 =====
  if (p === '/material/article/create') {
    const topic = b.keyword || b.topic || b.title || '产品推广'
    const row = {
      _id: uid('art'), id: uid('ART'), title: b.title || topic + ' · AI 文章',
      keyword: topic, style: b.style || '专业商务', platform: b.platform || 'wechat',
      status: 1, statusText: '生成中', content: '', wordCount: 0, pageCount: 0,
      engine: ai.readConfig().chatModel, createdAt: iso(), updatedAt: iso(), ...b
    }
    db.articles.unshift(row); save()
    const prompt = `请围绕「${topic}」写一篇面向企业客户的中文营销文章。要求：\n1. 有吸引人的标题\n2. 开篇点明痛点\n3. 3-5 个小节，每节有小标题\n4. 结尾有行动号召\n5. 使用 Markdown 格式，总字数 800-1500 字`
    ai.chatOnce({ content: prompt, type: 'text' }).then(r => {
      if (r.ok) {
        row.content = r.text
        row.wordCount = r.text.replace(/\s/g, '').length
        row.pageCount = Math.max(1, Math.ceil(row.wordCount / 500))
        row.status = 2; row.statusText = '已完成'
      } else {
        row.status = 4; row.statusText = '失败'; row.error = r.error
      }
      row.updatedAt = iso(); save()
      console.log('[文章生成]', row.statusText, r.ok ? row.wordCount + '字' : r.error)
    }).catch(e => { row.status = 4; row.statusText = '失败'; row.error = e.message; save() })
    return okResult(row)
  }

  // ===== GEO 智能体 / 文案助手：SSE step 流 + 真实落库 =====
  // 前端按 data: JSON 分帧读取，并期望 step/progress/message/data.id 等字段。
  if (p === '/material/content/generate') {
    const instruction = String(b.instruction || b.prompt || b.topic || '').trim()
    const title = String(b.title || instruction.slice(0, 30) || 'AI 生成文案').trim()
    const agentId = b.agentId || b.agent || ''
    const row = {
      _id: uid('art'), id: uid('ART'), title,
      description: instruction.slice(0, 120), keyword: b.keyword || instruction.slice(0, 20),
      style: b.style || '专业商务', platform: b.platform || 'wechat',
      status: 1, statusText: '生成中', content: '', wordCount: 0, pageCount: 0,
      engine: ai.readConfig().chatModel, agentId, instruction,
      createdAt: iso(), updatedAt: iso()
    }
    db.articles.unshift(row); save()
    return {
      __stream: async (res) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
          'Access-Control-Allow-Origin': '*'
        })
        if (typeof res.flushHeaders === 'function') res.flushHeaders()
        let aborted = false
        res.on('close', () => { aborted = true })
        const send = (obj) => {
          if (aborted || res.writableEnded || res.destroyed) return
          // 前端用空格切帧，JSON 字符串里的空格必须转义
          const json = JSON.stringify(obj).replace(/ /g, '\\u0020')
          try { res.write('data: ' + json + '\n\n') } catch {}
        }
        const step = (name, progress, message, detail) => send({
          step: name, progress, progressPercent: progress,
          message, progressMessage: message, detail: detail || {}, timestamp: Date.now()
        })
        try {
          step('thinking', 8, '正在理解需求', { input: instruction.slice(0, 120) })
          await new Promise(r => setTimeout(r, 100))
          step('tool_search_knowledge', 20, '正在检索知识库', { tool: 'knowledge_search', resultCount: db.knowledgeFiles.length })
          await new Promise(r => setTimeout(r, 100))
          step('tool_search_material', 32, '正在检索素材库', { tool: 'material_search', resultCount: db.materials.length })
          await new Promise(r => setTimeout(r, 100))
          step('llm_generating', 55, '正在生成正文', { contentLength: 0 })
          const r = await ai.chatOnce({ content: instruction || title, type: 'text' })
          if (!r.ok) throw new Error(r.error || '生成失败')
          step('llm_streaming', 78, '正在整理排版', { contentLength: r.text.length })
          row.content = r.text
          row.wordCount = r.text.replace(/\s/g, '').length
          row.pageCount = Math.max(1, Math.ceil(row.wordCount / 500))
          row.description = r.text.replace(/[#*\n]/g, ' ').trim().slice(0, 120)
          row.status = 2; row.statusText = '已完成'; row.updatedAt = iso(); save()
          step('saving', 92, '正在保存文案', { articleId: row.id })
          send({
            step: 'complete', progress: 100, progressPercent: 100,
            message: '生成完成！', progressMessage: '生成完成！',
            data: { id: row.id, title: row.title, description: row.description, content: row.content },
            detail: { articleId: row.id }
          })
        } catch (e) {
          row.status = 4; row.statusText = '失败'; row.error = e.message; row.updatedAt = iso(); save()
          send({ step: 'error', progress: 100, progressPercent: 100, message: e.message, error: e.message, detail: { error: e.message } })
        }
        try { res.end() } catch {}
      }
    }
  }
  if (p === '/material/content/stop') return okResult({ stopped: true, success: true })
  return null
}

// ===== 主分发 =====
async function handle(urlPath, method, body, headers) {
  load()
  const p = urlPath.replace(/^\/api/, '').split('?')[0]
  const b = body || {}
  if (!p || p === '/') return null

  const s = await special(p, b, method, urlPath, headers || {})
  if (s) return s

  const seg = p.split('/').filter(Boolean)
  const action = seg[seg.length - 1]
  const mod = moduleOf(p)
  const col = collectionOf(mod)
  if (!db[col]) db[col] = []

  const isList = /(list|lists|page|pages|query|records|history|search|mlist|conversations|pending|options|detail_list|batch_list|edit_list|reflow_list|task_list|plan|targets|account|members|doc|file|projects|todos|entry|category|speaker|template|templates|index|overview)$/.test(action) || action === mod
  const isGet = /^(get|detail|info|byId|status|summary|config|policy|preview|resolve-link|analyze|estimate)$/.test(action)
  const isCreate = /(create|add|insert|save|register|clone|import|generate|start|retry|apply|bind|confirm|immediate|invite|submit|estimate|draft|review|audit|accept)/.test(action)
  const isDelete = /(delete|remove|del|clear|archive|cancel|stop|disable|block|rollback|restore)/.test(action)
  const isToggle = /(toggle|enable|set|update|edit|sort|assign|role|status_set|audit|review|hot|confirm|bind|save|config)/.test(action)
  const isStat = /(stats|stat|count|counts|overview|summary|today-stats|status-count|counts|platform-counts|statusCount|status-count)$/.test(action)
  // GET/HEAD 只读：此前未知 GET 落到 isToggle/isCreate 分支，把探测请求写成垃圾记录。
  const readOnly = /^(GET|HEAD)$/i.test(String(method || ''))
  if (readOnly && !isList && !isGet && !isStat) return okResult({})

  if (isStat && !isList) {
    const rows = db[col] || []
    return okResult({ total: rows.length, today: rows.length, count: rows.length,
      stats: { total: rows.length, today: rows.length }, todayCount: rows.length, totalCount: rows.length,
      list: rows.slice(0, 5), docs: rows.slice(0, 5) })
  }

  if (isList || isGet) {
    let rows = (db[col] || []).slice()
    for (const k of Object.keys(b)) {
      if (['page', 'limit', 'pageNo', 'pageSize', 'size', 'current', 'pageIndex', 'keyword', 'search', 'timeRange', 'forceRefresh', 'type', 'params', 'sort', 'order'].includes(k)) continue
      if (rows.length && (k in rows[0])) rows = rows.filter(r => String(r[k]) === String(b[k]))
    }
    if (b.keyword || b.search) {
      const kw = String(b.keyword || b.search).toLowerCase()
      rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(kw))
    }
    if (isGet) {
      const id = b.id || b._id || b.agentId || b.contactId || b.groupRecordId || b.assetId || b.characterCardId || b.datasetId || b.docId || b.sessionId || b.planId || b.taskId || b.fileId || b.articleId || b.videoId || b.recordId || (Array.isArray(b.ids) ? b.ids[0] : null)
      const found = (id && rows.find(r => String(r.id) === String(id) || String(r._id) === String(id))) || rows[0] || {}
      return oneResult(found)
    }
    return listResult(rows, b)
  }

  if (isCreate) {
    const row = {
      _id: uid(), id: uid(mod.slice(0, 3).toUpperCase()),
      createdAt: iso(), updatedAt: iso(), status: 'active',
      name: b.name || b.title || '新建' + (COLLECTION_MAP[mod] || mod), ...b
    }
    db[col].unshift(row); save()
    return okResult(row)
  }

  if (isDelete) {
    const id = b.id || b._id || b.groupRecordId || b.assetId || b.characterCardId || b.sessionId || b.planId || b.taskId || b.fileId || b.recordId || (Array.isArray(b.ids) ? b.ids[0] : (Array.isArray(b._ids) ? b._ids[0] : null))
    const before = db[col].length
    db[col] = db[col].filter(r => !(id && (String(r.id) === String(id) || String(r._id) === String(id))))
    save()
    return okResult({ deleted: before - db[col].length, success: true })
  }

  if (isToggle) {
    const id = b.id || b._id || b.agentId || b.contactId || b.groupRecordId || b.assetId || b.characterCardId || b.sessionId || b.planId || b.taskId || b.fileId
    let row = id && db[col].find(r => String(r.id) === String(id) || String(r._id) === String(id))
    if (row) { Object.assign(row, b, { updatedAt: iso() }); save(); return okResult(row) }
    const created = { _id: uid(), id: id || uid(), ...b, createdAt: iso(), updatedAt: iso() }
    db[col].unshift(created); save()
    return okResult(created)
  }

  return okResult({})
}

module.exports = { handle, load, save, db: () => load(), DB_FILE }
