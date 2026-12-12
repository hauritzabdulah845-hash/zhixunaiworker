'use strict'
// 零依赖 JSON 持久化层：原子写、内存缓存、集合抽象。
// 生产可平滑替换为 SQLite/Postgres：只需保持 getCollection 接口不变。

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

// 默认 {server}/data；测试/隔离部署可用 ZX_DATA_DIR 指向其他目录（该目录下的运行数据不入库）。
const DATA_DIR = process.env.ZX_DATA_DIR
  ? path.resolve(process.env.ZX_DATA_DIR)
  : path.join(__dirname, '..', 'data')

const DEFAULTS = {
  tenants: [],
  devices: [],
  releases: [],
  audit: [],
  admin: { username: 'admin', passwordHash: '', createdAt: 0 },
  config: {
    brand: '智讯科技',
    product: '智讯超级员工',
    appId: 'com.zhixun.ai-employee',
    rendererUrl: 'http://127.0.0.1:8791',
    baseUrl: 'http://127.0.0.1:8791/api',
    updateEndpoint: '',
    forceHttps: false
  }
}

function ensure() {
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.mkdirSync(path.join(DATA_DIR, 'releases'), { recursive: true })
  for (const [name, value] of Object.entries(DEFAULTS)) {
    const file = path.join(DATA_DIR, `${name}.json`)
    if (!fs.existsSync(file)) write(name, value)
  }
  const secretFile = path.join(DATA_DIR, 'secret.key')
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 })
  }
}

function fileOf(name) {
  return path.join(DATA_DIR, `${name}.json`)
}

function read(name) {
  const file = fileOf(name)
  if (!fs.existsSync(file)) return clone(DEFAULTS[name] ?? null)
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'))
  } catch (e) {
    throw new Error(`数据文件 ${name}.json 损坏: ${e.message}`)
  }
}

function write(name, value) {
  const file = fileOf(name)
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', 'utf-8')
  fs.renameSync(tmp, file)
}

function clone(v) {
  return v == null ? v : JSON.parse(JSON.stringify(v))
}

const cache = new Map()

function collection(name) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULTS, name)) {
    throw new Error(`未知集合: ${name}`)
  }
  if (!cache.has(name)) cache.set(name, read(name))
  return cache.get(name)
}

function save(name) {
  write(name, collection(name))
}

function secret() {
  return fs.readFileSync(path.join(DATA_DIR, 'secret.key'), 'utf-8').trim()
}

function addAudit(action, detail) {
  const list = collection('audit')
  list.unshift({ id: crypto.randomUUID(), at: Date.now(), action, detail })
  if (list.length > 500) list.length = 500
  save('audit')
}

function resetCache() {
  cache.clear()
}

module.exports = {
  DATA_DIR,
  ensure,
  collection,
  save,
  secret,
  addAudit,
  resetCache,
  clone,
  read,
  write
}
