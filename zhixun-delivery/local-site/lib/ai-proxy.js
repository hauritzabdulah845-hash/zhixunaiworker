'use strict'
// 中转 API 适配层（OpenAI 兼容）
// 前端 /llm/generate 期望的是「空格分隔的 JSON 事件」：
//   {"type":"content","data":"..."} {"type":"content","data":"..."} {"type":"done"}
// 而中转站返回标准 SSE：data: {"choices":[{"delta":{"content":"..."}}]}\n\n
// 这里负责协议转换、鉴权、超时与错误透传。

const fs = require('node:fs')
const path = require('node:path')

const CONFIG_FILE = path.join(__dirname, '..', 'data', 'ai-config.json')

// ===== 演示模式 Mock（AI 中转未启用时自动降级）=====
const MOCK_ARTICLE = (topic) => `# ${topic}\n\n## 背景\n\n在当前市场环境下，企业数字化转型已成必然趋势。智讯AI员工为您提供一站式 AI 内容解决方案，让每一家企业都能拥有专业的数字营销团队。\n\n## 核心优势\n\n- 🎯 **精准获客** — AI 智能分析目标用户画像，精准触达\n- 📢 **多平台矩阵** — 微信、抖音、小红书、公众号一键分发\n- 🤖 **全自动化** — 7×24 小时自动接待、自动回复、自动跟进\n- 📊 **数据驱动** — 实时数据看板，效果一目了然\n\n## 应用场景\n\n### 1. 私域运营\n通过 AI 智能体自动添加好友、自动发送欢迎语、自动跟进意向客户，大幅提升转化率。\n\n### 2. 内容创作\n一键生成营销文案、短视频脚本、朋友圈海报，告别创作瓶颈。\n\n### 3. 客服接待\n多平台消息统一接入，AI 自动回复常见问题，人工只处理复杂咨询。\n\n## 客户见证\n\n> "使用智讯AI员工后，我们的获客效率提升了 3 倍，客服响应速度从分钟级降到秒级。" — 某知名品牌运营总监\n\n## 立即体验\n\n现在注册即可免费试用 7 天，让 AI 为您的业务赋能！\n\n—— 本文由智讯AI员工本地演示模式生成（请在 /__ai-setup 配置真实中转以获得完整 AI 能力）`

const MOCK_IMAGE_PROMPTS = {
  none: ['现代简约风格', '商务大气', '清新自然', '科技感十足'],
  scene: ['城市CBD夜景', '温馨办公场景', '高端展会现场'],
  flat_to_3d: ['立体质感', '3D渲染效果']
}
function mockImageUrl(prompt) {
  const seed = (prompt || '').length + Date.now() % 1000
  return `https://picsum.photos/seed/zx${seed}/1024/1024`
}

const DEFAULTS = {
  enabled: false,
  baseUrl: '',
  apiKey: '',
  chatModel: 'gpt-4o-mini',
  visionModel: 'gpt-4o',
  imageModel: 'dall-e-3',
  chatPath: '/chat/completions',
  imagePath: '/images/generations',
  temperature: 0.7,
  maxTokens: 4096,
  timeoutMs: 180000
}

function readConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
      return { ...DEFAULTS, ...raw }
    }
  } catch (e) { console.error('[ai-proxy] 读取配置失败:', e.message) }
  return { ...DEFAULTS }
}

function saveConfig(patch) {
  const cur = readConfig()
  const next = { ...cur }
  for (const k of Object.keys(patch || {})) {
    if (patch[k] === undefined) continue
    // 遮罩值不写回
    if (k === 'apiKey' && typeof patch[k] === 'string' && patch[k].includes('****')) continue
    next[k] = patch[k]
  }
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true })
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

// 对外展示：key 做遮罩
function publicConfig() {
  const c = readConfig()
  return {
    ...c,
    apiKey: c.apiKey ? c.apiKey.slice(0, 6) + '****' + c.apiKey.slice(-4) : '',
    hasKey: !!c.apiKey
  }
}

function endpoint(baseUrl, p) {
  let b = String(baseUrl || '').trim().replace(/\/+$/, '')
  if (!b) return ''
  b = b.replace(/\/chat\/completions$/i, '').replace(/\/images\/generations$/i, '')
  return b + (p.startsWith('/') ? p : '/' + p)
}

function systemPrompt(type) {
  switch (type) {
    case 'description':
      return '你是资深营销文案专家。请直接输出简洁、专业、可直接使用的中文文案，不要解释，不要加引号。'
    case 'json':
      return '你只输出合法 JSON，不要输出 Markdown 代码块，不要任何解释文字。'
    case 'title':
      return '你是标题创作专家。请直接输出一个吸引人的中文标题，不要解释。'
    default:
      return '你是智讯AI员工的 AI 助手，请用简洁、专业的中文回答。'
  }
}

function buildBody(c, content, type, stream) {
  const body = {
    model: c.chatModel,
    messages: [
      { role: 'system', content: systemPrompt(type) },
      { role: 'user', content: String(content == null ? '' : content) }
    ],
    stream: !!stream,
    temperature: Number(c.temperature) || 0.7,
    max_tokens: Number(c.maxTokens) || 4096
  }
  if (type === 'json') body.response_format = { type: 'json_object' }
  return body
}

// 空格转义，避免前端 split(' ') 切断 JSON
function writeEvent(res, obj) {
  if (!res || res.writableEnded) return
  const json = JSON.stringify(obj).replace(/ /g, '\\u0020')
  try { res.write(json + ' ') } catch (e) { /* 客户端已断开 */ }
}

async function readError(upstream) {
  try {
    const t = await upstream.text()
    if (!t) return ''
    try {
      const j = JSON.parse(t)
      return j.error?.message || j.message || t.slice(0, 400)
    } catch { return t.slice(0, 400) }
  } catch { return '' }
}

// 流式对话：直接把转换后的事件写入 http res
async function streamChat({ content, type, res, signal }) {
  const c = readConfig()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), Number(c.timeoutMs) || 180000)
  if (signal) {
    if (signal.aborted) ac.abort()
    else signal.addEventListener('abort', () => ac.abort(), { once: true })
  }
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*'
  })
  if (typeof res.flushHeaders === 'function') res.flushHeaders()

  // 演示模式降级：返回 mock 流式内容
  if (!c.enabled || !c.baseUrl || !c.apiKey) {
    console.log('[ai-proxy] 演示模式 streamChat 返回 mock 内容')
    const mockText = MOCK_ARTICLE(String(content || '产品推广').slice(0, 30))
    const sentences = mockText.split(/(?<=[。！？\n])/)
    for (const s of sentences) {
      if (s.trim()) { writeEvent(res, { type: 'content', data: s }); await new Promise(r => setTimeout(r, 50)) }
    }
    writeEvent(res, { type: 'done' }); res.end(); clearTimeout(timer); return
  }

  try {
    const upstream = await fetch(endpoint(c.baseUrl, c.chatPath), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + c.apiKey,
        Accept: 'text/event-stream'
      },
      body: JSON.stringify(buildBody(c, content, type, true)),
      signal: ac.signal
    })

    if (!upstream.ok || !upstream.body) {
      const msg = await readError(upstream)
      console.error('[ai-proxy] 中转返回', upstream.status, msg)
      writeEvent(res, { type: 'error', data: `中转返回 ${upstream.status}：${msg || '无错误详情'}` })
      res.end(); clearTimeout(timer); return
    }

    const reader = upstream.body.getReader()
    const dec = new TextDecoder('utf-8')
    let buf = ''
    let got = false

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      const chunks = buf.split(/\r?\n\r?\n/)
      buf = chunks.pop() || ''
      for (const chunk of chunks) {
        for (const line of chunk.split(/\r?\n/)) {
          const s = line.trim()
          if (!s || s.startsWith(':') || !s.startsWith('data:')) continue
          const payload = s.slice(5).trim()
          if (!payload || payload === '[DONE]') continue
          try {
            const j = JSON.parse(payload)
            const delta = j.choices?.[0]?.delta?.content
              ?? j.choices?.[0]?.delta?.reasoning_content
              ?? j.choices?.[0]?.message?.content
              ?? ''
            if (delta) { got = true; writeEvent(res, { type: 'content', data: delta }) }
            if (j.error) { writeEvent(res, { type: 'error', data: j.error.message || JSON.stringify(j.error) }) }
          } catch { /* 忽略不完整分片 */ }
        }
      }
    }
    // 兜底：某些中转不按 SSE 分块，整段 JSON 返回
    if (!got && buf.trim()) {
      try {
        const j = JSON.parse(buf.trim().replace(/^data:\s*/, ''))
        const text = j.choices?.[0]?.message?.content || ''
        if (text) writeEvent(res, { type: 'content', data: text })
      } catch { /* ignore */ }
    }
    writeEvent(res, { type: 'done' })
    res.end()
  } catch (e) {
    const msg = e.name === 'AbortError' ? '请求超时或已取消' : (e.message || String(e))
    console.error('[ai-proxy] 流式失败:', msg)
    writeEvent(res, { type: 'error', data: '中转请求失败：' + msg })
    try { res.end() } catch {}
  } finally {
    clearTimeout(timer)
  }
}

// 非流式对话
async function chatOnce({ content, type }) {
  const c = readConfig()
  // 演示模式降级
  if (!c.enabled || !c.baseUrl || !c.apiKey) {
    const text = MOCK_ARTICLE(String(content || '产品推广').slice(0, 30))
    console.log('[ai-proxy] 演示模式 chatOnce 返回 mock 内容')
    return { ok: true, text, mock: true }
  }

  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), Number(c.timeoutMs) || 180000)
  try {
    const upstream = await fetch(endpoint(c.baseUrl, c.chatPath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.apiKey },
      body: JSON.stringify(buildBody(c, content, type, false)),
      signal: ac.signal
    })
    if (!upstream.ok) {
      return { ok: false, error: `中转返回 ${upstream.status}：${await readError(upstream)}` }
    }
    const j = await upstream.json()
    const text = j.choices?.[0]?.message?.content || ''
    return { ok: true, text }
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? '请求超时' : (e.message || String(e)) }
  } finally { clearTimeout(timer) }
}

// 图片生成
async function generateImage({ prompt, size, model, n }) {
  const c = readConfig()
  // 演示模式降级：返回 picsum 占位图
  if (!c.enabled || !c.baseUrl || !c.apiKey) {
    console.log('[ai-proxy] 演示模式 generateImage 返回 mock 图片')
    const count = Number(n) || 1
    const urls = []
    for (let i = 0; i < count; i++) urls.push(mockImageUrl(prompt + i))
    return { ok: true, urls, mock: true }
  }

  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), Math.max(Number(c.timeoutMs) || 180000, 120000))
  try {
    const upstream = await fetch(endpoint(c.baseUrl, c.imagePath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.apiKey },
      body: JSON.stringify({
        model: model || c.imageModel,
        prompt: String(prompt || ''),
        n: Number(n) || 1,
        size: size || '1024x1024'
      }),
      signal: ac.signal
    })
    if (!upstream.ok) {
      return { ok: false, error: `图片接口返回 ${upstream.status}：${await readError(upstream)}` }
    }
    const j = await upstream.json()
    const arr = Array.isArray(j.data) ? j.data : (j.data?.images || j.images || [])
    const urls = arr.map(x => x.url || (x.b64_json ? 'data:image/png;base64,' + x.b64_json : '')).filter(Boolean)
    if (!urls.length) return { ok: false, error: '图片接口未返回图片地址：' + JSON.stringify(j).slice(0, 300) }
    return { ok: true, urls }
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? '图片生成超时' : (e.message || String(e)) }
  } finally { clearTimeout(timer) }
}

// 连通性测试：发一个极短的对话请求
async function testConnection() {
  const c = readConfig()
  if (!c.baseUrl || !c.apiKey) return { ok: false, error: '请先填写 Base URL 与 API Key' }
  const started = Date.now()
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 30000)
  try {
    const upstream = await fetch(endpoint(c.baseUrl, c.chatPath), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + c.apiKey },
      body: JSON.stringify({
        model: c.chatModel,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 8,
        stream: false
      }),
      signal: ac.signal
    })
    const ms = Date.now() - started
    if (!upstream.ok) return { ok: false, error: `HTTP ${upstream.status}：${await readError(upstream)}`, ms }
    const j = await upstream.json()
    const text = j.choices?.[0]?.message?.content || ''
    return { ok: true, ms, model: j.model || c.chatModel, reply: String(text).slice(0, 60) }
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? '连接超时（30s）' : (e.message || String(e)) }
  } finally { clearTimeout(timer) }
}

module.exports = { readConfig, saveConfig, publicConfig, streamChat, chatOnce, generateImage, testConnection, CONFIG_FILE }
