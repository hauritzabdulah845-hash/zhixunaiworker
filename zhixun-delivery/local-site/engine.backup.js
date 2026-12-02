'use strict'
// 智讯AI员工 · 纯本地业务引擎（完全脱离云端）
// 一套本地 JSON 数据库 + 通用接口路由：把真实前端的 400+ 业务接口映射到本地 CRUD。
// 设计原则：返回结构宽容（同时给 docs/list/items/records/total），前端取哪个字段都能渲染。

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const DATA_DIR = path.join(__dirname, 'data')
const DB_FILE = path.join(DATA_DIR, 'db.json')
fs.mkdirSync(DATA_DIR, { recursive: true })

const now = () => Date.now()
const iso = (t) => new Date(t || Date.now()).toISOString()
const uid = (p = 'id') => p + '-' + crypto.randomBytes(6).toString('hex')
const pick = (arr, i) => arr[i % arr.length]

// ===== 种子数据：主要业务集合 =====
function seed() {
  const t = now()
  const day = 86400000
  const agents = [
    { _id: uid('a'), id: 'AG-001', name: '智讯客服助手001', phone: '13800000001', status: 'online', platform: 'wechat', avatar: '', todayMessages: 128, totalMessages: 3821, friendsAdded: 46, replyRate: 0.92, createdAt: iso(t - 30 * day), updatedAt: iso(t) },
    { _id: uid('a'), id: 'AG-002', name: '智讯获客专员', phone: '13800000002', status: 'online', platform: 'wechat', avatar: '', todayMessages: 96, totalMessages: 2140, friendsAdded: 88, replyRate: 0.88, createdAt: iso(t - 21 * day), updatedAt: iso(t) },
    { _id: uid('a'), id: 'AG-003', name: '智讯回访助手', phone: '13800000003', status: 'offline', platform: 'douyin', avatar: '', todayMessages: 54, totalMessages: 980, friendsAdded: 12, replyRate: 0.75, createdAt: iso(t - 14 * day), updatedAt: iso(t) },
    { _id: uid('a'), id: 'AG-004', name: '智讯社群运营', phone: '13800000004', status: 'online', platform: 'wechat', avatar: '', todayMessages: 210, totalMessages: 5620, friendsAdded: 65, replyRate: 0.95, createdAt: iso(t - 7 * day), updatedAt: iso(t) }
  ]
  const contacts = Array.from({ length: 24 }, (_, i) => ({
    _id: uid('c'), id: 'CT-' + String(i + 1).padStart(4, '0'),
    name: pick(['张伟', '李娜', '王强', '刘洋', '陈静', '赵敏', '孙磊', '周婷', '吴昊', '郑霞'], i),
    phone: '139' + String(10000000 + i * 137).padStart(8, '0'),
    platform: pick(['wechat', 'douyin', 'wecom'], i),
    status: pick(['active', 'active', 'pending', 'followed'], i),
    tags: [pick(['意向客户', '老客户', '新线索', '高价值'], i)],
    agentId: pick(agents, i).id,
    lastMessage: pick(['你好，想了解一下产品', '价格怎么样？', '方便发个资料吗', '我要下单', '在吗？'], i),
    createdAt: iso(t - (i * 3 + 1) * 3600000), updatedAt: iso(t - i * 3600000)
  }))
  const conversations = contacts.slice(0, 12).map((c, i) => ({
    _id: uid('v'), id: 'CONV-' + (i + 1), contactId: c.id, contactName: c.name, agentId: c.agentId,
    platform: c.platform, unread: i % 3, lastMessage: c.lastMessage, lastAt: c.updatedAt,
    messages: [
      { role: 'user', content: c.lastMessage, time: c.updatedAt },
      { role: 'assistant', content: '您好，我是智讯数字员工，很高兴为您服务，请问有什么可以帮您？', time: c.updatedAt }
    ], createdAt: c.createdAt, updatedAt: c.updatedAt
  }))
  const materials = Array.from({ length: 16 }, (_, i) => ({
    _id: uid('m'), id: 'MAT-' + String(i + 1).padStart(4, '0'),
    title: pick(['新品上市推广文案', '周末促销活动海报文案', '客户回访话术模板', '产品优势介绍', '朋友圈每日分享文案', '短视频脚本-产品测评'], i),
    type: pick(['article', 'image', 'video', 'text'], i), platform: pick(['wechat', 'douyin', 'xiaohongshu'], i),
    status: pick(['published', 'draft', 'pending'], i), content: '这是一段由智讯AI员工生成的演示内容，用于本地体验。',
    cover: '', createdAt: iso(t - (i + 1) * day), updatedAt: iso(t - i * day)
  }))
  const tasks = Array.from({ length: 12 }, (_, i) => ({
    _id: uid('k'), id: 'TASK-' + String(i + 1).padStart(4, '0'),
    name: pick(['自动通过好友申请', '每日群发消息', '朋友圈定时发布', '意向客户跟进', '评论自动回复', '新客欢迎语'], i),
    type: pick(['auto', 'scheduled', 'manual'], i), status: pick(['running', 'running', 'paused', 'completed'], i),
    agentId: pick(agents, i).id, cron: '0 9 * * *', lastRun: iso(t - i * 3600000), runCount: 12 + i * 3,
    createdAt: iso(t - (i + 2) * day), updatedAt: iso(t - i * 3600000)
  }))
  const knowledge = Array.from({ length: 8 }, (_, i) => ({
    _id: uid('kb'), id: 'KB-' + (i + 1), name: pick(['产品知识库', '客服话术库', '常见问题解答', '公司制度文档'], i),
    docCount: 5 + i, status: 'ready', createdAt: iso(t - (i + 3) * day), updatedAt: iso(t - i * day)
  }))
  return {
    _meta: { version: 1, createdAt: iso(t), source: 'zhixun-local-engine' },
    users: [{ _id: 'U-0001', id: 'U-0001', phone: '13800138000', name: '智讯演示账号', password: 'zhixun123', role: 'admin', company: '智讯科技', status: 1, createdAt: iso(t - 90 * day) }],
    agents, contacts, conversations, materials, tasks, knowledge,
    // 以下为动态集合的初始空表
    comments: [], moments: [], outreach: [], qaLibrary: [], avatars: [], prompts: [], plans: [],
    publishRecords: [], ledgers: [], misc: []
  }
}

let db = null
function load() {
  if (db) return db
  try {
    if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'))
    else { db = seed(); save() }
  } catch (e) { db = seed(); save() }
  return db
}
function save() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
}

// ===== 集合名归一化：把接口模块映射到数据库集合 =====
const COLLECTION_MAP = {
  'chat-agent': 'agents', 'chat_agent': 'agents', 'avatar': 'avatars',
  'material': 'materials', 'knowledge': 'knowledge',
  'qa-library': 'qaLibrary', 'qa_library': 'qaLibrary',
  'moments-publish': 'moments', 'moments_interaction': 'comments', 'moments-interaction': 'comments',
  'outreach': 'outreach', 'wechat-add-friend': 'outreach', 'wechat_add_friend': 'outreach',
  'wechat-mass-message': 'outreach', 'promptrole': 'prompts', 'promptRole': 'prompts',
  'plan': 'plans', 'publish': 'publishRecords', 'compute': 'ledgers',
  'digital-asset': 'avatars', 'image-generation': 'materials', 'video-generation': 'materials',
  'video-remake': 'materials', 'mp': 'misc', 'company': 'users', 'admin': 'misc'
}
function collectionOf(mod) {
  if (COLLECTION_MAP[mod]) return COLLECTION_MAP[mod]
  if (db[mod]) return mod
  // 复数化常见映射
  const plural = { contact: 'contacts', conversation: 'conversations', task: 'tasks', material: 'materials', agent: 'agents', knowledge: 'knowledge', comment: 'comments', plan: 'plans' }
  return plural[mod] || (db[mod + 's'] ? mod + 's' : 'misc')
}

// ===== 通用列表分页返回（兼容多种前端取法）=====
function listResult(rows, body) {
  const page = Number(body && (body.page || body.pageNo || body.current)) || 1
  const limit = Number(body && (body.limit || body.pageSize || body.size)) || 20
  const start = (page - 1) * limit
  const docs = rows.slice(start, start + limit)
  const total = rows.length
  return {
    success: true,
    data: {
      docs, list: docs, items: docs, records: docs, rows: docs,
      total, totalCount: total, count: docs.length, page, limit,
      hasMore: start + limit < total, pages: Math.ceil(total / limit)
    },
    docs, total, code: 0, message: 'ok'
  }
}
function oneResult(row) {
  return { success: true, data: row || {}, ...(row || {}), code: 0, message: 'ok' }
}
function okResult(data) {
  return { success: true, data: data === undefined ? {} : data, code: 0, message: 'ok' }
}

// ===== 工作台统计（专门实现，字段供给图表）=====
function dashboardStats(body) {
  const d = db
  const stat = (n) => ({ today: n, thisWeek: n * 5, thisMonth: n * 18, thisYear: n * 180, total: n * 420, trend: [8, 12, 10, 18, 22, 19, n], series: [8, 12, 10, 18, 22, 19, n], growth: 12.5 })
  return okResult({
    chatServiceStats: stat(d.contacts.length * 5),
    wechatAddFriendStats: stat(d.agents.reduce((s, a) => s + (a.friendsAdded || 0), 0)),
    platformPublish: stat(d.materials.length * 3),
    momentsPublishStats: stat(d.moments.length + 12),
    momentsInteractionStats: stat(d.comments.length + 30),
    douyinDMStats: stat(42),
    commentStats: stat(66),
    contentGeneration: stat(d.materials.length * 2),
    agentCount: d.agents.length, contactCount: d.contacts.length,
    customerCount: d.contacts.length, taskCount: d.tasks.length,
    messageCount: d.conversations.length * 20, todayMessages: 488,
    balance: 999999, onlineAgents: d.agents.filter(a => a.status === 'online').length,
    trend: [12, 18, 15, 22, 28, 20, 35], series: [12, 18, 15, 22, 28, 20, 35]
  })
}

// ===== 主分发：返回 null 表示不由本地处理（交代理兜底）=====
function handle(urlPath, method, body) {
  load()
  const p = urlPath.replace(/^\/api/, '').split('?')[0]
  const b = body || {}
  if (!p || p === '/') return null

  // 品牌配置
  if (p === '/branding_config') return okResult({
    systemName: '智讯AI员工', loginTitle: '欢迎使用智讯AI员工',
    loginDescription: '智讯科技 · 数字员工智能工作平台',
    companyName: '智讯科技', companyShortName: '智讯科技',
    tel: '400-000-0000', email: 'service@zhixun-tech.com',
    logo: '', loginLogo: '', ico: '', loginBg: '',
    agreementContent: '智讯AI员工用户协议\n\n欢迎使用智讯科技提供的智讯AI员工服务。本系统为完全本地版本，数据保存在本机。',
    privacyContent: '智讯科技重视您的隐私保护。本系统完全本地运行，数据不上传任何服务器。',
    version: '1.0.68'
  })

  // 登录
  if (p === '/login' || p === '/sms/login' || p === '/dev-login') {
    return okResult({ token: 'zx-local-token', userId: 'U-0001', phone: '13800138000', name: '智讯演示账号', role: 'admin' })
  }
  if (p === '/logout') return okResult({})

  // 用户态校验
  if (p === '/user/auth') return okResult({
    token: 'zx-local-token', id: 'U-0001', userId: 'U-0001', phone: '13800138000',
    name: '智讯演示账号', nickname: '智讯演示账号', username: '智讯演示账号',
    avatar: '', role: 'admin', isAdmin: true, companyId: 'ZX-0001', companyName: '智讯科技',
    project: 1, status: 1, vip: true, menus: []
  })
  if (p === '/user/company/get') return okResult({ id: 'ZX-0001', name: '智讯科技', shortName: '智讯科技', project: 1, tel: '400-000-0000', email: 'service@zhixun-tech.com' })
  if (p === '/compute/balance') return okResult({ balance: 999999, total: 999999, used: 0, unit: '次' })
  if (p === '/sync_time') return okResult(Date.now())
  if (p === '/upload-policy') return okResult({ url: '', host: '', policy: '', signature: '' })

  // 工作台统计
  if (/^\/dashboard\/stats$|^\/workbench\//.test(p)) return dashboardStats(b)

  // ===== 通用 CRUD 路由 =====
  // 形如 /<模块>/list、/get、/create、/update、/delete、/toggle、/stats、/count 等
  const seg = p.split('/').filter(Boolean) // e.g. ['chat-agent','list']
  let action = seg[seg.length - 1]
  const modRaw = seg[0]
  const col = collectionOf(modRaw)

  // 识别动作
  const isList = /(list|lists|page|query|records|history|search|mlist|conversations|pending|options|detail_list)$/.test(action) || action === modRaw
  const isGet = /^(get|detail|info|byId|status)$/.test(action)
  const isCreate = /(create|add|insert|save|register|clone|import|generate|start|retry|apply|bind|confirm|immediate)/.test(action)
  const isDelete = /(delete|remove|del|clear|archive|restore|cancel|stop|disable|block)$/.test(action)
  const isToggle = /(toggle|enable|disable|review|audit|set|update|edit|save|sort|assign|role|status_set)/.test(action)
  const isStat = /(stats|stat|count|overview|summary|today-stats|status-count|counts|platform-counts)$/.test(action)

  if (!db[col]) db[col] = []

  // 统计类
  if (isStat && !isList) {
    const rows = db[col] || []
    return okResult({ total: rows.length, today: rows.length, count: rows.length,
      stats: { total: rows.length, today: rows.length },
      todayCount: rows.length, totalCount: rows.length, list: rows.slice(0, 5), docs: rows.slice(0, 5) })
  }

  // 查询类
  if (isList || isGet) {
    let rows = (db[col] || []).slice()
    // 简单过滤：按 body 里与行同名的字段筛选
    for (const k of Object.keys(b)) {
      if (['page', 'limit', 'pageNo', 'pageSize', 'size', 'current', 'keyword', 'search', 'timeRange', 'forceRefresh', 'type'].includes(k)) continue
      if (rows.length && (k in rows[0])) rows = rows.filter(r => String(r[k]) === String(b[k]))
    }
    if (b.keyword || b.search) {
      const kw = String(b.keyword || b.search).toLowerCase()
      rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(kw))
    }
    if (isGet) {
      const id = b.id || b._id || b.agentId || b.contactId || b.ids?.[0]
      const found = (id && rows.find(r => String(r.id) === String(id) || String(r._id) === String(id))) || rows[0] || {}
      return oneResult(found)
    }
    return listResult(rows, b)
  }

  // 新建类
  if (isCreate) {
    const row = { _id: uid(), id: uid(modRaw.slice(0, 2).toUpperCase()), createdAt: iso(), updatedAt: iso(),
      status: 'active', name: b.name || b.title || '新建' + (COLLECTION_MAP[modRaw] || modRaw), ...b }
    db[col].unshift(row); save()
    return okResult(row)
  }

  // 删除类
  if (isDelete) {
    const id = b.id || b._id || b.ids?.[0]
    const before = db[col].length
    db[col] = db[col].filter(r => !(id && (String(r.id) === String(id) || String(r._id) === String(id))))
    save()
    return okResult({ deleted: before - db[col].length, success: true })
  }

  // 更新/切换类
  if (isToggle) {
    const id = b.id || b._id || b.agentId || b.contactId
    let row = id && db[col].find(r => String(r.id) === String(id) || String(r._id) === String(id))
    if (row) { Object.assign(row, b, { updatedAt: iso() }); save(); return okResult(row) }
    // 没找到就当作新记录插入（宽容处理）
    const created = { _id: uid(), id: id || uid(), ...b, createdAt: iso(), updatedAt: iso() }
    db[col].unshift(created); save()
    return okResult(created)
  }

  // 未识别动作：返回成功空结果，避免前端报错
  return okResult({})
}

module.exports = { handle, load, save, db: () => load(), DB_FILE }
