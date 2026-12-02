'use strict'
// 真实业务种子数据：字段严格按前端代码里访问的字段名构造。
// 目的：让每个页面不是空壳，能看到接近真实站点的列表/详情/统计。

const crypto = require('node:crypto')
const uid = (p = 'id') => p + '-' + crypto.randomBytes(5).toString('hex')
const now = Date.now()
const day = 86400000
const iso = (t) => new Date(t || Date.now()).toISOString()
const pick = (arr, i) => arr[Math.abs(i) % arr.length]
const rnd = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min

const CN_NAMES = ['张伟', '李娜', '王强', '刘洋', '陈静', '赵敏', '孙磊', '周婷', '吴昊', '郑霞', '冯刚', '杨柳', '朱琳', '何勇', '郭芳']
const TOPICS = ['春季新品上市', '618大促预热', '门店引流活动', '会员日专享', '新品试用装派发', '直播带货脚本', '私域复购唤醒', '短视频种草']
const PLATFORMS = ['wechat', 'douyin', 'xiaohongshu', 'weibo', 'shipinhao', 'kuaishou']
const PLATFORM_LABEL = { wechat: '微信', douyin: '抖音', xiaohongshu: '小红书', weibo: '微博', shipinhao: '视频号', kuaishou: '快手' }
const STATUS_TEXT = { running: '运行中', paused: '已暂停', completed: '已完成', pending: '待处理', active: '正常', disabled: '已停用', success: '成功', failed: '失败' }

function genAgents() {
  return [
    { _id: uid('a'), id: 'AG-001', name: '智讯客服助手001', realname: '客服小林', phone: '13800000001', platform: 1, platformLabel: '微信', status: 1, isEnabled: true, avatar: '', todayMessages: 128, totalMessages: 3821, friendsAdded: 46, replyRate: 0.92,
      throttleWindowSec: 5, idleTimeoutSec: 30, sendDelaySec: [3, 8], maxMessagesPerMinute: 12, policy: '按标签接待', reminderContact: '运营主管', createdAt: iso(now - 30 * day), updatedAt: iso(now) },
    { _id: uid('a'), id: 'AG-002', name: '智讯获客专员', realname: '获客小王', phone: '13800000002', platform: 1, platformLabel: '微信', status: 1, isEnabled: true, avatar: '', todayMessages: 96, totalMessages: 2140, friendsAdded: 88, replyRate: 0.88,
      throttleWindowSec: 3, idleTimeoutSec: 20, sendDelaySec: [2, 6], maxMessagesPerMinute: 15, policy: '全部接待', createdAt: iso(now - 21 * day), updatedAt: iso(now) },
    { _id: uid('a'), id: 'AG-003', name: '抖音私信客服', realname: '客服小陈', phone: '13800000003', platform: 2, platformLabel: '抖音', status: 0, isEnabled: false, avatar: '', todayMessages: 54, totalMessages: 980, friendsAdded: 12, replyRate: 0.75,
      throttleWindowSec: 8, idleTimeoutSec: 40, sendDelaySec: [5, 10], maxMessagesPerMinute: 8, policy: '关键词接待', createdAt: iso(now - 14 * day), updatedAt: iso(now) },
    { _id: uid('a'), id: 'AG-004', name: '智讯社群运营', realname: '运营小赵', phone: '13800000004', platform: 1, platformLabel: '微信', status: 1, isEnabled: true, avatar: '', todayMessages: 210, totalMessages: 5620, friendsAdded: 65, replyRate: 0.95,
      throttleWindowSec: 4, idleTimeoutSec: 25, sendDelaySec: [3, 7], maxMessagesPerMinute: 20, policy: '按标签接待', createdAt: iso(now - 7 * day), updatedAt: iso(now) }
  ]
}

function genContacts(agents) {
  return Array.from({ length: 48 }, (_, i) => ({
    _id: uid('c'), id: 'CT-' + String(i + 1).padStart(4, '0'),
    name: pick(CN_NAMES, i), nickname: pick(CN_NAMES, i + 3), phone: '139' + String(10000000 + i * 137).padStart(8, '0'),
    platform: pick(PLATFORMS, i), platformLabel: PLATFORM_LABEL[pick(PLATFORMS, i)],
    status: pick(['active', 'active', 'pending', 'followed', 'blocked'], i),
    tags: [pick(['意向客户', '老客户', '新线索', '高价值', '已成交'], i)],
    agentId: pick(agents, i).id, agentName: pick(agents, i).name,
    lastMessage: pick(['你好，想了解一下产品', '价格怎么样？', '方便发个资料吗', '我要下单', '在吗？', '能约个时间聊聊吗'], i),
    unread: i % 4, source: pick(['搜索添加', '朋友圈', '群聊', '活动扫码'], i),
    createdAt: iso(now - (i * 3 + 1) * 3600000), updatedAt: iso(now - i * 3600000)
  }))
}

function genConversations(contacts) {
  return contacts.slice(0, 16).map((c, i) => ({
    _id: uid('v'), id: 'CONV-' + (i + 1), contactId: c.id, contactName: c.name, agentId: c.agentId,
    platform: c.platform, platformLabel: c.platformLabel, unread: i % 3,
    lastMessage: c.lastMessage, lastAt: c.updatedAt,
    messages: [
      { role: 'user', content: c.lastMessage, time: iso(now - (i + 1) * 1800000) },
      { role: 'assistant', content: '您好，我是智讯数字员工，很高兴为您服务。关于您咨询的问题，我这边给您详细介绍一下……', time: iso(now - i * 1800000) },
      { role: 'user', content: '好的，能发我一份详细资料吗？', time: iso(now - i * 900000) }
    ],
    createdAt: c.createdAt, updatedAt: c.updatedAt
  }))
}

function genMaterials() {
  return Array.from({ length: 28 }, (_, i) => {
    const t = pick(TOPICS, i)
    return {
      _id: uid('m'), id: 'MAT-' + String(i + 1).padStart(4, '0'),
      title: t + (i % 3 === 0 ? ' · 推广文案' : i % 3 === 1 ? ' · 朋友圈海报' : ' · 短视频脚本'),
      name: t, type: pick(['article', 'image', 'video', 'text'], i),
      platform: pick(PLATFORMS, i), platformLabel: PLATFORM_LABEL[pick(PLATFORMS, i)],
      status: pick(['published', 'draft', 'pending', 'success'], i),
      contentType: pick(['图文', '视频', '海报', '文章'], i),
      cover: '', imageUrl: '', fileUrl: '',
      content: `【${t}】\n\n${pick(CN_NAMES, i)}，您好！\n\n我们为您准备了专属优惠方案：\n1. 新品限时 8 折\n2. 到店即赠精美礼品\n3. 老客户额外享积分翻倍\n\n机会难得，欢迎随时咨询。`,
      description: '由智讯AI员工生成的营销内容', tags: [pick(['新品', '促销', '获客', '复购'], i)],
      author: pick(CN_NAMES, i), views: rnd(100, 5000), likes: rnd(10, 800), shares: rnd(5, 300),
      createdAt: iso(now - (i + 1) * day), updatedAt: iso(now - i * day)
    }
  })
}

function genArticles() {
  return Array.from({ length: 12 }, (_, i) => ({
    _id: uid('art'), id: 'ART-' + String(i + 1).padStart(4, '0'),
    title: `${pick(TOPICS, i)}完整方案解析`, keyword: pick(['企业营销', '私域运营', 'AI获客', '短视频'], i),
    status: pick([2, 1, 3, 4], i), statusText: pick(['已完成', '生成中', '待生成', '失败'], i),
    wordCount: rnd(800, 3000), pageCount: rnd(3, 12), cover: '',
    content: `# ${pick(TOPICS, i)}\n\n## 背景\n\n在当前的 market 环境下，企业获客成本持续上升。智讯AI员工为您提供一站式 AI 内容解决方案。\n\n## 核心策略\n\n- 精准定位目标客群\n- 多平台矩阵分发\n- AI 驱动的个性化内容\n- 数据化的效果追踪`,
    engine: 'gemini', style: '专业商务', createdAt: iso(now - (i + 2) * day), updatedAt: iso(now - i * day)
  }))
}

function genVideos() {
  return Array.from({ length: 14 }, (_, i) => ({
    _id: uid('vid'), id: 'VID-' + String(i + 1).padStart(4, '0'),
    title: pick(TOPICS, i) + ' · 短视频',
    status: pick([1, 2, 3, 4, 5, 6, 7], i), statusText: pick(['脚本已生成', '配音完成', '素材合成', '生成中', '已生成', '已校验', '已发布'], i),
    duration: rnd(15, 120), cover: '', videoUrl: '', resolution: pick(['720p', '1080p'], i),
    script: `镜头1：产品特写\n镜头2：使用场景\n镜头3：客户见证\n\n旁白：${pick(TOPICS, i)}，让营销更简单。`,
    platform: pick(PLATFORMS, i), views: rnd(200, 20000), createdAt: iso(now - (i + 1) * day), updatedAt: iso(now - i * day)
  }))
}

function genImages() {
  return Array.from({ length: 18 }, (_, i) => ({
    _id: uid('img'), id: 'IMG-' + String(i + 1).padStart(4, '0'),
    prompt: pick(TOPICS, i) + ' 产品海报，商务风格，高清质感',
    status: pick(['success', 'processing', 'failed'], i),
    imageUrl: '', cover: '', style: pick(['写实', '商务', '简约', '国潮'], i),
    size: pick(['1024x1024', '1024x1536', '1536x1024'], i), engine: pick(['tongyi', 'ark', 'gemini'], i),
    createdAt: iso(now - i * 7200000), updatedAt: iso(now - i * 3600000)
  }))
}

function genKnowledge() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('kb'), id: 'KB-' + (i + 1), name: pick(['产品知识库', '客服话术库', '常见问题解答', '公司制度文档', '行业资料库', '营销素材库'], i),
    type: pick(['material', 'knowledge'], i), docCount: rnd(5, 40), status: 'ready',
    description: '包含常见问题、产品资料与标准话术', createdAt: iso(now - (i + 3) * day), updatedAt: iso(now - i * day)
  }))
}

function genKnowledgeFiles() {
  return Array.from({ length: 22 }, (_, i) => ({
    _id: uid('kf'), id: 'KF-' + (i + 1), datasetId: 'KB-' + (i % 6 + 1),
    name: pick(['产品手册.pdf', '客服标准话术.docx', 'FAQ汇总.txt', '公司制度.pdf', '竞品分析.docx', '活动方案.xlsx'], i),
    fileType: pick(['pdf', 'docx', 'txt', 'xlsx'], i), fileUrl: '', status: pick(['success', 'training', 'success'], i),
    chunkCount: rnd(10, 200), rawTextLength: rnd(2000, 50000), tags: [pick(['产品', '客服', '制度', '营销'], i)],
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function genQaEntries() {
  const qs = [
    ['你们产品多少钱？', '我们的产品根据版本不同，价格从 999 元起。您想了解哪个版本？我可以为您详细介绍。'],
    ['支持免费试用吗？', '支持 7 天免费试用，无需信用卡。您可以先体验全部功能再决定是否购买。'],
    ['怎么开通服务？', '您只需注册账号，选择套餐并完成支付，即可立即开通。全程不超过 5 分钟。'],
    ['有售后服务吗？', '我们提供 7×24 小时在线客服和技术支持，工作日 2 小时内响应。'],
    ['能对接微信吗？', '可以，我们的 AI 销售模块支持微信个人号和企业微信的对接。'],
    ['数据安全吗？', '数据全程加密存储，我们严格遵循相关数据保护法规，您的隐私安全是我们的首要任务。'],
    ['支持批量操作吗？', '支持。您可以在后台批量导入客户、批量群发消息、批量生成内容。'],
    ['如何续费？', '登录后台，在「用量与账单」页面即可在线续费，支持微信和支付宝支付。']
  ]
  return Array.from({ length: 32 }, (_, i) => {
    const [q, a] = pick(qs, i)
    return {
      _id: uid('qa'), id: 'QA-' + String(i + 1).padStart(4, '0'),
      question: q, answer: a, status: pick([2, 2, 1, 0, 3], i),
      hot: i % 5 === 0, disabled: false, group: pick(['价格咨询', '功能咨询', '售后服务', '开户流程'], i),
      tags: [pick(['价格', '功能', '售后', '开通'], i)], hits: rnd(10, 500),
      createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
    }
  })
}

function genTasks(agents) {
  const names = ['自动通过好友申请', '每日群发消息', '朋友圈定时发布', '意向客户跟进', '评论自动回复', '新客欢迎语']
  return Array.from({ length: 16 }, (_, i) => ({
    _id: uid('task'), id: 'TASK-' + String(i + 1).padStart(4, '0'),
    name: pick(names, i) + ' #' + (i + 1), type: pick(['auto', 'scheduled', 'manual'], i),
    status: pick(['running', 'running', 'paused', 'completed'], i),
    agentId: pick(agents, i).id, agentName: pick(agents, i).name,
    cron: pick(['0 9 * * *', '0 12 * * *', '0 18 * * *', '*/30 * * * *'], i),
    lastRun: iso(now - i * 3600000), runCount: rnd(5, 200), successRate: rnd(85, 100),
    createdAt: iso(now - (i + 2) * day), updatedAt: iso(now - i * 3600000)
  }))
}

function genPublishRecords() {
  return Array.from({ length: 24 }, (_, i) => ({
    _id: uid('pr'), id: 'PR-' + String(i + 1).padStart(4, '0'),
    title: pick(TOPICS, i), platform: pick(PLATFORMS, i), platformLabel: PLATFORM_LABEL[pick(PLATFORMS, i)],
    accountName: pick(CN_NAMES, i) + '的账号', status: pick(['success', 'success', 'pending', 'failed', 'publishing'], i),
    statusText: pick(['发布成功', '发布成功', '待发布', '发布失败', '发布中'], i),
    contentId: 'MAT-' + String(i + 1).padStart(4, '0'), remark: pick(['', '', '', '内容审核未通过'], i),
    publishedAt: iso(now - i * 3600000 * 3), createdAt: iso(now - (i + 1) * day), updatedAt: iso(now - i * day)
  }))
}

function genPublishTasks() {
  return Array.from({ length: 8 }, (_, i) => ({
    _id: uid('pt'), id: 'PT-' + (i + 1), name: pick(TOPICS, i) + '发布计划',
    status: pick(['running', 'paused', 'completed'], i), cron: pick(['0 9 * * *', '0 18 * * *'], i),
    platform: pick(PLATFORMS, i), targetCount: rnd(5, 30), publishedCount: rnd(0, 20),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function genOfficialAccounts() {
  return Array.from({ length: 12 }, (_, i) => ({
    _id: uid('oa'), id: 'OA-' + (i + 1), accountName: pick(CN_NAMES, i) + '的自媒体',
    platform: pick(PLATFORMS, i), platformLabel: PLATFORM_LABEL[pick(PLATFORMS, i)],
    avatar: '', bound: i % 4 !== 0, status: i % 4 !== 0 ? 'active' : 'unbound',
    followers: rnd(500, 50000), todayPublish: rnd(0, 8),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function genOutreach() {
  return Array.from({ length: 10 }, (_, i) => ({
    _id: uid('ot'), id: 'OT-' + (i + 1), name: pick(TOPICS, i) + '获客计划',
    status: pick(['running', 'paused', 'completed'], i), targetCount: rnd(50, 500), addedCount: rnd(10, 200),
    agentId: 'AG-002', agentName: '智讯获客专员', createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function genMoments() {
  return Array.from({ length: 12 }, (_, i) => ({
    _id: uid('mo'), id: 'MO-' + (i + 1), content: pick(TOPICS, i) + '，欢迎咨询！',
    status: pick(['published', 'pending', 'failed'], i), likeCount: rnd(5, 100), commentCount: rnd(1, 30),
    agentId: 'AG-004', createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function genMembers() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('mb'), id: 'MB-' + (i + 1), phone: '138' + String(10000000 + i * 999).padStart(8, '0'),
    realname: pick(CN_NAMES, i), role: i === 0 ? 'admin' : 'member', status: 1,
    quota: i === 0 ? 999999 : 500, used: rnd(50, 400),
    createdAt: iso(now - (i + 10) * day), updatedAt: iso(now - i * day)
  }))
}

function genLedger() {
  return Array.from({ length: 20 }, (_, i) => ({
    _id: uid('lg'), id: 'LG-' + (i + 1), type: pick(['consume', 'recharge', 'refund'], i),
    task: pick(['text_base', 'image_gen', 'video_gen', 'voice_clone'], i),
    amount: rnd(10, 500), balanceAfter: rnd(1000, 50000),
    description: pick(['文本生成', '图片生成', '视频生成', '声音克隆', '账户充值', '失败退回'], i),
    createdAt: iso(now - i * 3600000 * 4)
  }))
}

function genPrompts() {
  return Array.from({ length: 10 }, (_, i) => ({
    _id: uid('pm'), id: 'PM-' + (i + 1), name: pick(['朋友圈文案助手', '客服问答专家', '短视频脚本师', '海报创意总监', 'SEO文章写手'], i),
    scene: pick(['销售', '客服', '营销', '创作'], i), content: '你是一位资深的营销专家，请根据以下要求生成内容……',
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

// ===== 补齐此前为空、被界面入口使用的业务集合（字段按前端 chunk 逆向）=====
function genDigitalGroups() {
  return Array.from({ length: 4 }, (_, i) => ({
    _id: uid('dg'), id: 'DG-' + (i + 1), groupRecordId: 'DG-' + (i + 1),
    name: pick(['智讯虚拟主播组', '客服数字人组', '营销达人组', '门店导购组'], i),
    description: '由智讯AI员工生成的数字人分组', memberCount: rnd(2, 8),
    livenessStatus: pick(['ready', 'pending', 'ready'], i), status: 'active',
    cover: '', avatar: '', createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genDigitalAssets() {
  return Array.from({ length: 8 }, (_, i) => ({
    _id: uid('da'), id: 'DA-' + String(i + 1).padStart(3, '0'), assetId: 'DA-' + String(i + 1).padStart(3, '0'),
    groupRecordId: 'DG-' + (i % 4 + 1), name: pick(['商务主播', '客服小智', '营销小美', '门店导购'], i) + '#' + (i + 1),
    title: pick(['商务主播', '客服小智', '营销小美', '门店导购'], i) + ' · 数字人',
    type: 'image', imageUrl: '', cover: '', avatar: '',
    status: pick(['ready', 'ready', 'training'], i), statusText: pick(['可用', '可用', '训练中'], i),
    voice: pick(['晓晓', '云扬', '小艺'], i), createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genCharacterCards() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('cc'), id: 'CC-' + String(i + 1).padStart(3, '0'), characterCardId: 'CC-' + String(i + 1).padStart(3, '0'),
    name: pick(['专业客服', '品牌主播', '销售顾问', '培训讲师', '直播助手', '门店店员'], i),
    description: '用于智能对话与数字人播报的人物设定', avatar: '', voice: pick(['晓晓', '云扬', '小艺'], i),
    status: 2, statusText: '已启用', createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genAvatars() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('av'), id: 'AV-' + String(i + 1).padStart(3, '0'), name: pick(CN_NAMES, i) + ' · 数字分身',
    imageUrl: '', cover: '', status: pick(['success', 'processing', 'success'], i),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genVideoRemakeTasks() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('vr'), id: 'VR-' + String(i + 1).padStart(3, '0'),
    title: pick(TOPICS, i) + ' · 爆款复刻', sourceUrl: '', cover: '',
    status: pick(['completed', 'analyzing', 'generating', 'completed'], i),
    statusText: pick(['已完成', '分析完成', '生成中', '已完成'], i),
    shotCount: rnd(4, 12), resolution: pick(['720p', '1080p'], i),
    shots: Array.from({ length: 3 }, (_, j) => ({ shotIndex: j, prompt: '镜头' + (j + 1) + '：产品特写与使用场景', videoUrl: '' })),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genMpAccounts() {
  return Array.from({ length: 3 }, (_, i) => ({
    _id: uid('mp'), id: 'MP-' + (i + 1), name: pick(CN_NAMES, i) + '的公众号',
    accountName: pick(CN_NAMES, i) + '的公众号', appId: 'wx' + String(1000000000 + i),
    platform: 'wechat', status: pick(['active', 'pending', 'active'], i),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genWecomAccounts() {
  return Array.from({ length: 3 }, (_, i) => ({
    _id: uid('wc'), id: 'WEC-' + (i + 1), name: pick(['智讯科技客服', '智讯销售一组', '智讯运营中心'], i),
    corpId: 'ww' + String(10000000 + i), platform: 'wecom', status: 'active',
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genKeywords() {
  return Array.from({ length: 8 }, (_, i) => ({
    _id: uid('kw'), id: 'KW-' + String(i + 1).padStart(3, '0'), word: pick(['AI获客', '私域运营', '短视频', '数字人', '营销文案', '客服话术'], i),
    group: pick(['营销', '获客', '客服'], i), hits: rnd(20, 800),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genBenchmarkAccounts() {
  return Array.from({ length: 5 }, (_, i) => ({
    _id: uid('ba'), id: 'BA-' + String(i + 1).padStart(3, '0'), name: pick(['行业标杆A', '优质同行B', '头部账号C', '新锐品牌D', '本地商家E'], i),
    platform: pick(PLATFORMS, i), followers: rnd(1000, 500000), videos: rnd(10, 500),
    status: 'monitoring', createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genPublishPending() {
  return Array.from({ length: 8 }, (_, i) => ({
    _id: uid('pp'), id: 'PP-' + String(i + 1).padStart(3, '0'),
    title: pick(TOPICS, i) + ' · 待发布', platform: pick(PLATFORMS, i),
    platformLabel: PLATFORM_LABEL[pick(PLATFORMS, i)], cover: '', content: '待发布内容摘要',
    status: pick(['pending', 'approved', 'rejected'], i), statusText: pick(['待审核', '已通过', '已驳回'], i),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genChatSessions() {
  return Array.from({ length: 8 }, (_, i) => ({
    _id: uid('cs'), id: 'CS-' + String(i + 1).padStart(3, '0'), contactId: 'CT-' + String(i + 1).padStart(4, '0'),
    contactName: pick(CN_NAMES, i), lastMessage: pick(['你好，想了解一下产品', '价格怎么样？', '方便发个资料吗'], i),
    unread: i % 3, pinned: i < 2, updatedAt: iso(now - i * 3600000),
    createdAt: iso(now - i * day)
  }))
}
function genComments() {
  return Array.from({ length: 6 }, (_, i) => ({
    _id: uid('cm'), id: 'CM-' + String(i + 1).padStart(3, '0'), author: pick(CN_NAMES, i),
    content: pick(['很有帮助，感谢分享！', '想了解更多细节', '价格可以优惠吗？', '已经收藏了'], i),
    platform: pick(PLATFORMS, i), status: pick(['pending', 'replied', 'ignored'], i),
    createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}
function genPlans() {
  return Array.from({ length: 4 }, (_, i) => ({
    _id: uid('pl'), id: 'PLAN-' + (i + 1), name: pick(TOPICS, i) + '发布计划',
    status: pick(['running', 'paused', 'completed'], i), targetCount: rnd(10, 100),
    publishedCount: rnd(0, 50), createdAt: iso(now - i * day), updatedAt: iso(now - i * day)
  }))
}

function build() {
  const agents = genAgents()
  // 前端智能体下拉读取 title 作为 label，name 作为备用
  agents.forEach(a => { a.title = a.name })
  const contacts = genContacts(agents)
  return {
    _meta: { version: 2, createdAt: iso(now), source: 'zhixun-local-engine', note: '真实字段结构版本' },
    users: [{ _id: 'U-0001', id: 'U-0001', phone: '13800138000', name: '智讯演示账号', realname: '智讯演示账号', password: 'zhixun123', role: 'admin', isAdmin: true, company: '智讯科技', companyName: '智讯科技', status: 1, createdAt: iso(now - 90 * day) }],
    agents, contacts,
    conversations: genConversations(contacts),
    materials: genMaterials(),
    articles: genArticles(),
    videos: genVideos(),
    images: genImages(),
    knowledge: genKnowledge(),
    knowledgeFiles: genKnowledgeFiles(),
    qaEntries: genQaEntries(),
    tasks: genTasks(agents),
    publishRecords: genPublishRecords(),
    publishTasks: genPublishTasks(),
    officialAccounts: genOfficialAccounts(),
    outreach: genOutreach(),
    moments: genMoments(),
    members: genMembers(),
    ledger: genLedger(),
    prompts: genPrompts(),
    comments: genComments(), avatars: genAvatars(), plans: genPlans(),
    digitalAssets: genDigitalAssets(), digitalGroups: genDigitalGroups(), characterCards: genCharacterCards(),
    videoRemakeTasks: genVideoRemakeTasks(), chatSessions: genChatSessions(), publishPending: genPublishPending(),
    mpAccounts: genMpAccounts(), wecomAccounts: genWecomAccounts(), prohibitedWords: [],
    keywords: genKeywords(), benchmarkAccounts: genBenchmarkAccounts(), misc: []
  }
}

module.exports = { build }
