'use strict'
// 智讯AI员工 · 管理后台（/admin/*）本地实现
//
// 背景：前端 /admin 是一个独立子系统：自己的侧边栏、20 个子页面路由、约 139 个接口。
// 原引擎只把 3 个 menu 接口指向「主界面菜单」并且返回了列表对象（{docs:[...]}）：
//   1) 侧边栏 be() 读 /admin/menu/list 后执行 L.value = res.data，再 L.value.filter(...)；
//      拿到对象会直接抛错，侧边栏渲染失败、/admin 主体空白。
//   2) 其余 /admin/* 落到通用 CRUD 兜底，被映射到 db.misc，只有一个空的测试残留记录，
//      账户/套餐/渠道/OEM/配额/许可等页面要么空白、要么显示一条无意义数据。
//
// 本模块提供：管理后台专属菜单树 + 各模块种子数据 + 按接口语义分发。
// 数据为内存态（重启服务恢复种子），不写入 db.json，避免污染业务数据。

const crypto = require('node:crypto')
const uid = (p = 'id') => p + '-' + crypto.randomBytes(5).toString('hex')
const iso = () => new Date().toISOString()

// ===== 1. 管理后台侧边栏菜单 =====
// 字段必须与前端 V() 组树逻辑一致：menuId / parentId / sort / name / icon / path / isGroup
// 注意：前端会过滤 menuId === 'admin-access'，并默认展开 menuId === 'admin-usage-ops' 分组。
const MENUS = [
  { menuId: 'admin-system', parentId: null, sort: 1, name: '系统设置', icon: 'mdi:cog-outline', path: '/admin/system', isGroup: false },
  { menuId: 'admin-permission', parentId: null, sort: 2, name: '权限管理', icon: 'mdi:shield-account-outline', path: '/admin/access', isGroup: false },
  { menuId: 'admin-upgrade', parentId: null, sort: 3, name: '版本升级', icon: 'mdi:update', path: '/admin/upgrade', isGroup: false },

  { menuId: 'admin-ops', parentId: null, sort: 10, name: '平台运营', icon: 'mdi:view-grid-outline', path: null, isGroup: true },
  { menuId: 'admin-account', parentId: 'admin-ops', sort: 1, name: '企业账户', icon: 'mdi:office-building-outline', path: '/admin/account', isGroup: false },
  { menuId: 'admin-channel', parentId: 'admin-ops', sort: 2, name: '渠道管理', icon: 'mdi:account-network-outline', path: '/admin/channel', isGroup: false },
  { menuId: 'admin-agent', parentId: 'admin-ops', sort: 3, name: '智能体管理', icon: 'hugeicons:bot', path: '/admin/agent', isGroup: false },
  { menuId: 'admin-package', parentId: 'admin-ops', sort: 4, name: '套餐管理', icon: 'mdi:package-variant-closed', path: '/admin/package', isGroup: false },
  { menuId: 'admin-oem', parentId: 'admin-ops', sort: 5, name: 'OEM 管理', icon: 'mdi:alpha-o-box-outline', path: '/admin/oem', isGroup: false },
  { menuId: 'admin-provider', parentId: 'admin-ops', sort: 6, name: '服务商管理', icon: 'mdi:handshake-outline', path: '/admin/provider', isGroup: false },
  { menuId: 'admin-avatar-ops', parentId: 'admin-ops', sort: 7, name: '数字人运营', icon: 'mdi:face-recognition', path: '/admin/avatar-ops', isGroup: false },
  { menuId: 'admin-menu', parentId: 'admin-ops', sort: 8, name: '菜单管理', icon: 'mdi:menu', path: '/admin/menu', isGroup: false },

  { menuId: 'admin-usage-ops', parentId: null, sort: 20, name: '用量与财务', icon: 'mdi:chart-box-outline', path: null, isGroup: true },
  { menuId: 'admin-usage', parentId: 'admin-usage-ops', sort: 1, name: '用量统计', icon: 'mdi:chart-line', path: '/admin/usage', isGroup: false },
  { menuId: 'admin-profit', parentId: 'admin-usage-ops', sort: 2, name: '利润报表', icon: 'mdi:finance', path: '/admin/profit', isGroup: false },
  { menuId: 'admin-recharge', parentId: 'admin-usage-ops', sort: 3, name: '充值管理', icon: 'mdi:cash-plus', path: '/admin/recharge', isGroup: false },
  { menuId: 'admin-selfkey', parentId: 'admin-usage-ops', sort: 4, name: '自密钥供给', icon: 'mdi:key-outline', path: '/admin/selfkey-supply', isGroup: false },
  { menuId: 'admin-sale', parentId: 'admin-usage-ops', sort: 5, name: '销售管理', icon: 'mdi:sale', path: '/admin/sale', isGroup: false },
  { menuId: 'admin-sale-orders', parentId: 'admin-usage-ops', sort: 6, name: '销售订单', icon: 'mdi:receipt-text-outline', path: '/admin/sale-orders', isGroup: false },
  { menuId: 'admin-pay-channel', parentId: 'admin-usage-ops', sort: 7, name: '支付通道', icon: 'mdi:credit-card-outline', path: '/admin/pay-channel', isGroup: false },
  { menuId: 'admin-shadow', parentId: 'admin-usage-ops', sort: 8, name: '影子模式', icon: 'mdi:incognito', path: '/admin/shadow', isGroup: false }
]

// ===== 2. 各模块种子数据（内存态）=====
function seed() {
  const t = (d) => iso(Date.now() - d * 86400000)
  return {
    accounts: [
      { _id: 'AC-001', id: 'AC-001', companyId: 'ZX-0001', userId: 'U-0001', name: '智讯科技（总部）', contact: '系统管理员', phone: '13800138000', packageName: '旗舰版', packageId: 'PK-001', agentQuota: 20, agentUsed: 4, balance: 999999, balanceYuan: 999999, status: 1, statusText: '正常', expires: '2027-12-31', project: 1, createdAt: t(300) },
      { _id: 'AC-002', id: 'AC-002', companyId: 'ZX-0002', userId: 'U-0002', name: '星辰传媒有限公司', contact: '王经理', phone: '13900000002', packageName: '专业版', packageId: 'PK-002', agentQuota: 10, agentUsed: 6, balance: 48200, balanceYuan: 48200, status: 1, statusText: '正常', expires: '2027-06-30', project: 1, createdAt: t(210) },
      { _id: 'AC-003', id: 'AC-003', companyId: 'ZX-0003', userId: 'U-0003', name: '云海电商', contact: '李主管', phone: '13900000003', packageName: '专业版', packageId: 'PK-002', agentQuota: 10, agentUsed: 3, balance: 12800, balanceYuan: 12800, status: 1, statusText: '正常', expires: '2026-12-31', project: 1, createdAt: t(150) },
      { _id: 'AC-004', id: 'AC-004', companyId: 'ZX-0004', userId: 'U-0004', name: '启明教育', contact: '张老师', phone: '13900000004', packageName: '基础版', packageId: 'PK-003', agentQuota: 3, agentUsed: 2, balance: 3200, balanceYuan: 3200, status: 2, statusText: '已停用', expires: '2026-10-31', project: 1, createdAt: t(90) },
      { _id: 'AC-005', id: 'AC-005', companyId: 'ZX-0005', userId: 'U-0005', name: '恒信制造', contact: '陈总', phone: '13900000005', packageName: '试用版', packageId: 'PK-004', agentQuota: 1, agentUsed: 1, balance: 0, balanceYuan: 0, status: 0, statusText: '待激活', expires: '2026-11-30', project: 1, createdAt: t(20) }
    ],
    packages: [
      { _id: 'PK-001', id: 'PK-001', name: '旗舰版', price: 99800, priceYuan: 99800, agentQuota: 20, points: 1000000, durationDays: 365, level: 4, status: 1, statusText: '上架', desc: '全功能不限量', createdAt: t(300) },
      { _id: 'PK-002', id: 'PK-002', name: '专业版', price: 39800, priceYuan: 39800, agentQuota: 10, points: 300000, durationDays: 365, level: 3, status: 1, statusText: '上架', desc: '适合成长型团队', createdAt: t(300) },
      { _id: 'PK-003', id: 'PK-003', name: '基础版', price: 9800, priceYuan: 9800, agentQuota: 3, points: 60000, durationDays: 365, level: 2, status: 1, statusText: '上架', desc: '入门配置', createdAt: t(300) },
      { _id: 'PK-004', id: 'PK-004', name: '试用版', price: 0, priceYuan: 0, agentQuota: 1, points: 2000, durationDays: 7, level: 1, status: 1, statusText: '上架', desc: '7 天体验', createdAt: t(300) }
    ],
    channels: [
      { _id: 'CH-001', id: 'CH-001', name: '华东直营', code: 'HD-DIRECT', contact: '周经理', phone: '13700000001', companyCount: 2, balance: 128000, status: 1, statusText: '启用', createdAt: t(200) },
      { _id: 'CH-002', id: 'CH-002', name: '华南合作渠道', code: 'HN-PARTNER', contact: '吴经理', phone: '13700000002', companyCount: 1, balance: 46000, status: 1, statusText: '启用', createdAt: t(160) },
      { _id: 'CH-003', id: 'CH-003', name: '线上自助', code: 'ONLINE', contact: '平台运营', phone: '400-000-0000', companyCount: 2, balance: 0, status: 1, statusText: '启用', createdAt: t(120) }
    ],
    oemList: [
      { _id: 'OEM-001', id: 'OEM-001', name: '星辰定制版', domain: 'star.example.com', brand: '星辰 AI', systemName: '星辰数字员工', status: 2, statusText: '已发布', createdAt: t(80) },
      { _id: 'OEM-002', id: 'OEM-002', name: '云海专属版', domain: 'yunhai.example.com', brand: '云海智能', systemName: '云海工作台', status: 1, statusText: '制作中', createdAt: t(30) }
    ],
    providers: [
      { _id: 'PV-001', id: 'PV-001', name: '本地模型网关', protocol: 'openai', endpoint: 'http://127.0.0.1:8791', models: 3, status: 1, statusText: '正常', createdAt: t(100) },
      { _id: 'PV-002', id: 'PV-002', name: '备用中转', protocol: 'openai', endpoint: 'http://127.0.0.1:8791', models: 3, status: 2, statusText: '停用', createdAt: t(60) }
    ],
    payChannels: [
      { _id: 'PAY-001', id: 'PAY-001', name: '微信支付', code: 'wechat', enabled: true, status: 1, feeRate: 0.006, createdAt: t(200) },
      { _id: 'PAY-002', id: 'PAY-002', name: '支付宝', code: 'alipay', enabled: true, status: 1, feeRate: 0.006, createdAt: t(200) },
      { _id: 'PAY-003', id: 'PAY-003', name: '对公转账', code: 'bank', enabled: false, status: 2, feeRate: 0, createdAt: t(200) }
    ],
    agents: [
      { _id: 'AG-001', id: 'AG-001', name: '内容创作智能体', companyId: 'ZX-0001', quota: 5, used: 2, status: 1, statusText: '启用', createdAt: t(120) },
      { _id: 'AG-002', id: 'AG-002', name: '客服应答智能体', companyId: 'ZX-0001', quota: 5, used: 1, status: 1, statusText: '启用', createdAt: t(120) },
      { _id: 'AG-003', id: 'AG-003', name: '获客助手智能体', companyId: 'ZX-0002', quota: 10, used: 6, status: 1, statusText: '启用', createdAt: t(90) }
    ],
    avatarConsents: [
      { _id: 'AV-001', id: 'AV-001', name: '王女士', companyId: 'ZX-0001', phone: '13800000001', status: 2, statusText: '已授权', createdAt: t(40) },
      { _id: 'AV-002', id: 'AV-002', name: '李先生', companyId: 'ZX-0002', phone: '13800000002', status: 1, statusText: '待审核', createdAt: t(10) }
    ],
    orders: [
      { _id: 'SO-001', id: 'SO-001', orderNo: 'SO20261101001', companyName: '星辰传媒有限公司', amount: 39800, status: 2, statusText: '已完成', payChannel: '微信支付', createdAt: t(24) },
      { _id: 'SO-002', id: 'SO-002', orderNo: 'SO20261112002', companyName: '云海电商', amount: 9800, status: 2, statusText: '已完成', payChannel: '支付宝', createdAt: t(13) },
      { _id: 'SO-003', id: 'SO-003', orderNo: 'SO20261120003', companyName: '恒信制造', amount: 99800, status: 1, statusText: '待支付', payChannel: '对公转账', createdAt: t(5) }
    ],
    commissions: [
      { _id: 'CM-001', id: 'CM-001', salesName: '周经理', channelName: '华东直营', orderNo: 'SO20261101001', amount: 3980, status: 2, statusText: '已结算', createdAt: t(24) },
      { _id: 'CM-002', id: 'CM-002', salesName: '吴经理', channelName: '华南合作渠道', orderNo: 'SO20261112002', amount: 980, status: 1, statusText: '待结算', createdAt: t(13) }
    ],
    rechargeRecords: [
      { _id: 'RC-001', id: 'RC-001', companyName: '星辰传媒有限公司', amount: 50000, amountYuan: 50000, payChannel: '微信支付', status: 2, statusText: '成功', createdAt: t(24) },
      { _id: 'RC-002', id: 'RC-002', companyName: '云海电商', amount: 10000, amountYuan: 10000, payChannel: '支付宝', status: 2, statusText: '成功', createdAt: t(13) },
      { _id: 'RC-003', id: 'RC-003', companyName: '启明教育', amount: 5000, amountYuan: 5000, payChannel: '微信支付', status: 2, statusText: '成功', createdAt: t(40) }
    ],
    usageRecords: [
      { _id: 'US-001', id: 'US-001', companyName: '智讯科技（总部）', module: 'AI 对话', points: 1280, count: 64, createdAt: t(1) },
      { _id: 'US-002', id: 'US-002', companyName: '星辰传媒有限公司', module: '图片生成', points: 860, count: 43, createdAt: t(1) },
      { _id: 'US-003', id: 'US-003', companyName: '云海电商', module: '视频生成', points: 420, count: 12, createdAt: t(2) }
    ],
    selfkeyLedger: [
      { _id: 'SK-001', id: 'SK-001', companyName: '星辰传媒有限公司', type: '充值', amount: 200000, balance: 200000, createdAt: t(20) },
      { _id: 'SK-002', id: 'SK-002', companyName: '星辰传媒有限公司', type: '消耗', amount: -18200, balance: 181800, createdAt: t(3) }
    ],
    shadowLogs: [
      { _id: 'SH-001', id: 'SH-001', module: 'AI 对话', requestCount: 128, hitRate: 0.96, status: 1, statusText: '运行中', createdAt: t(2) }
    ],
    profits: [
      { _id: 'PF-001', id: 'PF-001', month: '2026-09', revenue: 128000, cost: 42000, profit: 86000, createdAt: t(80) },
      { _id: 'PF-002', id: 'PF-002', month: '2026-10', revenue: 156000, cost: 51000, profit: 105000, createdAt: t(50) },
      { _id: 'PF-003', id: 'PF-003', month: '2026-11', revenue: 182000, cost: 58000, profit: 124000, createdAt: t(5) }
    ],
    upgrades: [
      { _id: 'UP-001', id: 'UP-001', version: '1.0.0', title: '当前版本', status: 2, statusText: '运行中', createdAt: t(30) }
    ],
    stations: [
      { _id: 'ST-001', id: 'ST-001', name: '本机主节点', host: '127.0.0.1:8791', status: 1, statusText: '在线', role: 'master', createdAt: t(30) }
    ],
    systemConfigs: [
      { _id: 'CF-001', id: 'CF-001', key: 'systemName', value: '智讯AI员工', label: '系统名称' },
      { _id: 'CF-002', id: 'CF-002', key: 'companyName', value: '智讯科技', label: '公司名称' }
    ],
    catalog: [
      { _id: 'CT-001', id: 'CT-001', name: '对话模型', model: 'local-chat', vendor: '本地网关', price: 0.002, status: 1, statusText: '已挂载', createdAt: t(60) },
      { _id: 'CT-002', id: 'CT-002', name: '视觉模型', model: 'local-vision', vendor: '本地网关', price: 0.006, status: 1, statusText: '已挂载', createdAt: t(60) },
      { _id: 'CT-003', id: 'CT-003', name: '生图模型', model: 'local-image', vendor: '本地网关', price: 0.02, status: 1, statusText: '已挂载', createdAt: t(60) }
    ],
    supplyChannels: [
      { _id: 'SC-001', id: 'SC-001', name: '本地模型网关', protocol: 'openai', status: 1, statusText: '正常', models: 3, createdAt: t(60) }
    ],
    prices: [
      { _id: 'PR-001', id: 'PR-001', model: 'local-chat', inputPrice: 0.002, outputPrice: 0.004, markup: 1.2, createdAt: t(60) },
      { _id: 'PR-002', id: 'PR-002', model: 'local-image', inputPrice: 0.02, outputPrice: 0, markup: 1.2, createdAt: t(60) }
    ],
    vendors: [
      { _id: 'VD-001', id: 'VD-001', name: '本地网关', protocol: 'openai', keyConfigured: false, status: 1, statusText: '正常', createdAt: t(60) }
    ],
    taskItems: [
      { _id: 'TI-001', id: 'TI-001', name: '对话补全', code: 'chat.completions', status: 1, statusText: '就绪', createdAt: t(60) }
    ],
    accessLogs: [
      { _id: 'AL-001', id: 'AL-001', user: '智讯演示账号', action: '登录系统', ip: '127.0.0.1', status: 1, statusText: '成功', createdAt: t(1) }
    ],
    gatewayRecords: [
      { _id: 'GW-001', id: 'GW-001', month: '2026-11', calls: 12480, points: 28600, revenue: 5720, createdAt: t(5) }
    ],
    sales: [
      { _id: 'SL-001', id: 'SL-001', name: '周经理', phone: '13700000001', channelName: '华东直营', companyCount: 2, totalAmount: 89600, status: 1, statusText: '在职', createdAt: t(120) },
      { _id: 'SL-002', id: 'SL-002', name: '吴经理', phone: '13700000002', channelName: '华南合作渠道', companyCount: 1, totalAmount: 9800, status: 1, statusText: '在职', createdAt: t(100) }
    ],
    licenses: [
      { _id: 'LC-001', id: 'LC-001', lid: 'ZX-LOCAL-2026', domain: '127.0.0.1', expText: '长期有效', status: 1, statusText: '有效', createdAt: t(300) }
    ],
    menus: MENUS.map(m => ({ ...m }))
  }
}

const DATA = seed()

// ===== 3. 通用「富对象」：让前端取任意常见字段都不会 undefined =====
function rich(rows, extra) {
  const r = Array.isArray(rows) ? rows : []
  return Object.assign({
    total: r.length, count: r.length, totalCount: r.length, today: r.length, todayCount: r.length,
    list: r, docs: r, records: r, rows: r, items: r, data: r,
    page: 1, pageSize: 20, limit: 20, pages: 1, hasMore: false,
    balance: 999999, balanceYuan: 999999, balanceMinor: 99999900, pointValueMinor: 100,
    used: 0, remain: 999999, quota: 999999, totalQuota: 999999, usedQuota: 0,
    revenue: 182000, cost: 58000, profit: 124000,
    status: 'ok', enabled: true, configured: true, ready: true, online: true, healthy: true,
    valid: true, success: true, message: 'ok', version: '1.0.0'
  }, extra || {})
}

// ===== 4. 精确匹配的单例接口 =====
const SINGLE = {
  'license/status': () => ({
    bypass: false, valid: true, grace: false, mode: 'local', reason: '',
    license: { lid: 'ZX-LOCAL-2026', domain: '127.0.0.1', exp_text: '长期有效', remain_days: 3650 },
    fingerprint: 'LOCAL-INSTANCE-0001', current: '1.0.0', available: { version: '1.0.0' }
  }),
  'system/upgrade/status': () => ({ current: '1.0.0', available: { version: '1.0.0' }, hasUpdate: false, steps: [], status: 'idle' }),
  'system/get': () => rich([], { systemName: '智讯AI员工', companyName: '智讯科技', version: '1.0.0', project: 1, licenseMode: 'local' }),
  'system/config_check': () => rich([], { configured: true, status: 'ok', items: [] }),
  'system/supply_status': () => rich([], { status: 'ready', available: true, message: '本地模式' }),
  'system/gateway_balance': () => rich([], { balance: 999999, balanceYuan: 999999, unit: '次' }),
  'system/stations': () => rich(DATA.stations),
  'system/relay_presets': () => rich([{ id: 'openai', name: 'OpenAI 兼容' }, { id: 'local', name: '本地网关' }]),
  'system/sms_get': () => rich([], { enabled: false, provider: 'local' }),
  'system/auth_word_get': () => rich([], { content: '智讯AI员工 · 本地版本' }),
  'account/agent_options': () => rich(DATA.agents),
  'account/quota_overview': () => rich(DATA.accounts, { totalCompanies: DATA.accounts.length, totalQuota: 44, usedQuota: 16 }),
  'account/supply_overview': () => rich(DATA.accounts, { totalSupply: 999999, usedSupply: 0 }),
  'account/platform_supply/detail': () => rich(DATA.accounts),
  'account/supply_control/detail': () => rich(DATA.accounts),
  'account/supply_control/preview': () => rich(DATA.accounts),
  'account/supply_control/reality': () => rich(DATA.accounts),
  'account/supply_control/ledger30d': () => rich(DATA.rechargeRecords),
  'account/selfkey/ledger': () => rich(DATA.selfkeyLedger),
  'account/impersonate': () => ({ token: 'zx-local-token', userId: 'U-0001', name: '智讯演示账号', role: 'admin' }),
  'sale/config_get': () => rich([], { commissionRate: 0.1, settleCycle: 'monthly', enabled: true }),
  'usage/rechargeStats': () => rich(DATA.rechargeRecords, { totalAmount: 65000, totalCount: 3 }),
  'usage/profit': () => rich(DATA.profits, { revenue: 182000, cost: 58000, profit: 124000 }),
  'usage/waterLevel': () => rich(DATA.usageRecords, { level: 0.32, total: 999999, used: 320000 }),
  'usage/priceCompare': () => rich(DATA.prices),
  'usage/taskPriceCompare': () => rich(DATA.taskItems),
  'usage/shadow': () => rich(DATA.shadowLogs),
  'gateway/retail/monthly': () => rich(DATA.gatewayRecords),
  'gateway/retail/markup': () => rich(DATA.prices, { markup: 1.2 }),
  'tenant-supply/health': () => rich([], { healthy: true, status: 'ok' }),
  'tenant-supply/feature-readiness': () => rich([], { ready: true, items: [] }),
  'tenant-supply/defaults': () => rich([], { chatModel: 'local-chat', imageModel: 'local-image' }),
  'tenant-supply/protocol-matrix': () => rich([{ protocol: 'openai', chat: true, vision: true, image: true }]),
  'tenant-supply/platform-sources': () => rich(DATA.supplyChannels),
  'tenant-supply/price-suggest': () => rich([], { price: 0.002, markup: 1.2 }),
  'tenant-supply/vendors/models': () => rich([{ id: 'local-chat', name: '对话模型' }, { id: 'local-vision', name: '视觉模型' }, { id: 'local-image', name: '生图模型' }]),
  'tenant-supply/channels/models': () => rich([{ id: 'local-chat', name: '对话模型' }, { id: 'local-vision', name: '视觉模型' }, { id: 'local-image', name: '生图模型' }]),
  'pay/create': () => ({ orderNo: 'ZX' + Date.now(), payUrl: '', status: 'pending' }),
  'pay/query': () => ({ status: 'paid', paid: true })
}

// ===== 5. 模块前缀映射（最长匹配）=====
const ALIAS = [
  ['tenant-supply/catalog', 'catalog'],
  ['tenant-supply/channels', 'supplyChannels'],
  ['tenant-supply/prices', 'prices'],
  ['tenant-supply/accounts', 'accounts'],
  ['tenant-supply/vendors', 'vendors'],
  ['tenant-supply/task-items', 'taskItems'],
  ['tenant-supply/platform-sources', 'supplyChannels'],
  ['tenant-supply', 'taskItems'],
  ['account/selfkey', 'selfkeyLedger'],
  ['account', 'accounts'],
  ['package', 'packages'],
  ['pay-channel', 'payChannels'],
  ['channel', 'channels'],
  ['oem', 'oemList'],
  ['provider', 'providers'],
  ['agent', 'agents'],
  ['avatar/consent', 'avatarConsents'],
  ['sale/order', 'orders'],
  ['sale/commission', 'commissions'],
  ['sale', 'sales'],
  ['usage/rechargeRecords', 'rechargeRecords'],
  ['usage', 'usageRecords'],
  ['system/stations', 'stations'],
  ['system', 'systemConfigs'],
  ['gateway', 'gatewayRecords'],
  ['selfkey-supply', 'selfkeyLedger'],
  ['selfkey', 'selfkeyLedger'],
  ['menu', 'menus'],
  ['license', 'licenses'],
  ['access', 'accessLogs'],
  ['upgrade', 'upgrades'],
  ['shadow', 'shadowLogs'],
  ['profit', 'profits'],
  ['recharge', 'rechargeRecords'],
  ['sale-orders', 'orders'],
  ['pay', 'payChannels']
]

function moduleOf(rest) {
  let best = null
  for (const [prefix, key] of ALIAS) {
    if (rest === prefix || rest.startsWith(prefix + '/')) {
      if (!best || prefix.length > best[0].length) best = [prefix, key]
    }
  }
  return best ? best[1] : null
}

// 列表类动作
const LIST_ACTION = /(list|lists|page|pages|query|records|history|search|ledger|entries|options|catalog|accounts|channels|prices|models|items|matrix|sources|detail_list|task-items|orders|consents|stations|logs|stats|summary|compare)$/i
// 写操作动作
const WRITE_ACTION = /(create|add|save|update|edit|delete|remove|del|toggle|set|mount|apply|rollback|fix|clear|disable|enable|cancel|ingest|download|migrate|review|recharge|buy|impersonate|upgrade_agent|reset|archive|restore|batch-|submit|confirm|assign|sort|override|probe|test|check|section_save|markup_read)$/i

// ===== 6. 分发 =====
// h = { ok: okResult, list: listResult }
function handle(p, b, h) {
  if (!p || !(p === '/admin' || p.startsWith('/admin/'))) return null
  const ok = h.ok, list = h.list
  const body = b || {}
  const rest = p === '/admin' ? '' : p.slice('/admin/'.length).replace(/\/$/, '')

  // 6.1 菜单：侧边栏要求 data 必须是「数组」，不能是列表对象
  // 菜单管理页对这三个接口的 data 都直接 n.forEach(...) 组树，必须返回数组，
  // 不能返回 list() 的分页对象，否则总部(hq)账号切到「管理后台菜单」页会崩。
  if (rest === 'menu/list') return ok(MENUS)
  if (rest === 'menu/user-list') return ok(MENUS)
  if (rest === 'menu/manage-list') return ok(MENUS)
  if (rest.startsWith('menu/')) return ok(Object.assign({ menuId: uid('MENU'), success: true }, body))

  // 6.2 精确单例
  if (SINGLE[rest]) {
    const v = SINGLE[rest](body, DATA)
    return ok(v)
  }

  // 6.3 根路径
  if (!rest) return ok(rich(DATA.accounts, { systemName: '智讯AI员工', version: '1.0.0' }))

  const key = moduleOf(rest)
  const rows = key && DATA[key] ? DATA[key] : []

  // 6.3b 单段路径（/admin/recharge、/admin/upgrade 等页面根地址）一律只取列表：
  // 不能把它当成写操作，否则每次打开页面都会往数据里插入一条假记录。
  if (!rest.includes('/')) return list(rows, body)

  const action = rest.split('/').pop() || rest

  // 6.4 写操作：真正改动内存数组，让页面操作有反馈
  if (WRITE_ACTION.test(action) && !LIST_ACTION.test(action)) {
    const isDelete = /(delete|remove|del$|clear|archive|cancel|rollback|batch-delete|override\/clear)/i.test(action)
    const isCreate = /(create|add$|insert|register|ingest|clone|batch-create|buy|recharge)/i.test(action)
    if (isDelete) {
      const id = body.id || body._id || body.menuId || body.companyId || body.userId || (Array.isArray(body.ids) ? body.ids[0] : null)
      const before = rows.length
      const kept = rows.filter(r => !(id && (String(r.id) === String(id) || String(r._id) === String(id))))
      if (key && DATA[key]) DATA[key] = kept
      return ok(rich(kept, { deleted: before - kept.length, success: true }))
    }
    if (isCreate) {
      const row = Object.assign({ _id: uid('REC'), id: uid('REC'), createdAt: iso(), updatedAt: iso(), status: 1, statusText: '正常' }, body)
      if (key && DATA[key]) DATA[key].unshift(row)
      return ok(rich([row], { id: row.id }))
    }
    const id = body.id || body._id || body.menuId || body.companyId || body.userId
    let row = id && rows.find(r => String(r.id) === String(id) || String(r._id) === String(id))
    if (row) Object.assign(row, body, { updatedAt: iso() })
    else if (key && DATA[key]) { row = Object.assign({ _id: uid('REC'), id: id || uid('REC'), createdAt: iso() }, body); DATA[key].unshift(row) }
    return ok(rich([row || {}], { success: true }))
  }

  // 6.5 列表类
  if (LIST_ACTION.test(action) || rest === key || /(list|page|records|ledger|catalog|accounts|channels|prices|models|items|sources|orders|consents|stations|menus)$/i.test(rest)) {
    return list(rows, body)
  }

  // 6.6 其余（状态 / 详情 / 概览 / 配置）：返回富对象
  return ok(rich(rows, { path: p }))
}

module.exports = { handle, MENUS, DATA }
