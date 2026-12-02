'use strict'
// 真实站点的侧边栏菜单树。
// 前端从 /user/auth 的 data.menus 与 /admin/menu/user-list 读取，字段：
//   menuId, parentId, sort, name, icon, path, isGroup
// 前端 buildMenuTree 依赖 parentId / sort / menuId 组树。

const MENUS = [
  // 固定区
  { menuId: 'workbench', parentId: null, sort: 0, name: '工作台', icon: 'mdi:view-dashboard-outline', path: '/workbench', isGroup: false },
  { menuId: 'enterprise-center', parentId: null, sort: 1, name: '企业中心', icon: 'hugeicons:user-group', path: '/enterprise', isGroup: false },

  // AI智脑
  { menuId: 'ai-intelligent', parentId: null, sort: 10, name: 'AI智脑', icon: 'hugeicons:ai-brain-01', path: '/deep-agent', isGroup: false },

  // 智能体
  { menuId: 'agent-group', parentId: null, sort: 20, name: '智能体', icon: 'hugeicons:bot', path: null, isGroup: true },
  { menuId: 'agent-index', parentId: 'agent-group', sort: 1, name: '内容智能体', icon: 'hugeicons:bot', path: '/agent/index', isGroup: false },

  // 知识/素材
  { menuId: 'knowledge-group', parentId: null, sort: 30, name: '知识库', icon: 'hugeicons:book-01', path: null, isGroup: true },
  { menuId: 'knowledge-list', parentId: 'knowledge-group', sort: 1, name: '知识库列表', icon: 'hugeicons:folder-01', path: '/enterprise-knowledge/list', isGroup: false },
  { menuId: 'knowledge-search', parentId: 'knowledge-group', sort: 2, name: '知识库搜索', icon: 'hugeicons:search-01', path: '/enterprise-knowledge/search', isGroup: false },
  { menuId: 'material-group', parentId: null, sort: 40, name: '素材库', icon: 'hugeicons:image-01', path: null, isGroup: true },
  { menuId: 'material-list', parentId: 'material-group', sort: 1, name: '素材列表', icon: 'hugeicons:folder-01', path: '/enterprise-material/list', isGroup: false },
  { menuId: 'material-search', parentId: 'material-group', sort: 2, name: '素材搜索', icon: 'hugeicons:search-01', path: '/enterprise-material/search', isGroup: false },

  // AI创作
  { menuId: 'ai-creation', parentId: null, sort: 50, name: 'AI创作', icon: 'hugeicons:paint-brush', path: null, isGroup: true },
  { menuId: 'ai-creation-image', parentId: 'ai-creation', sort: 1, name: '图片大师', icon: 'hugeicons:image-01', path: '/ai-creation/image', isGroup: false },
  { menuId: 'ai-creation-video', parentId: 'ai-creation', sort: 2, name: '视频大师', icon: 'hugeicons:video-01', path: '/ai-creation/video', isGroup: false },
  { menuId: 'ai-creation-digital-human', parentId: 'ai-creation', sort: 3, name: '数字分身', icon: 'hugeicons:user-identity', path: '/ai-creation/digital-human', isGroup: false },
  { menuId: 'ai-creation-video-remake', parentId: 'ai-creation', sort: 4, name: '爆款复刻', icon: 'hugeicons:film-01', path: '/ai-creation/video-remake', isGroup: false },

  // AI营销
  { menuId: 'ai-marketing', parentId: null, sort: 60, name: 'AI营销', icon: 'hugeicons:megaphone-01', path: null, isGroup: true },
  { menuId: 'ai-marketing-poster', parentId: 'ai-marketing', sort: 1, name: '账号矩阵', icon: 'hugeicons:grid-view', path: '/ai-marketing/poster', isGroup: false },
  { menuId: 'ai-marketing-product', parentId: 'ai-marketing', sort: 2, name: '营销品牌', icon: 'hugeicons:price-tag', path: '/ai-marketing/product', isGroup: false },
  { menuId: 'ai-marketing-short-video', parentId: 'ai-marketing', sort: 3, name: '短视频智能体', icon: 'hugeicons:video-01', path: '/ai-marketing/short-video', isGroup: false },
  { menuId: 'ai-marketing-human-video', parentId: 'ai-marketing', sort: 4, name: '真人口播智能体', icon: 'hugeicons:user-voice', path: '/ai-marketing/human-video', isGroup: false },
  { menuId: 'ai-marketing-article', parentId: 'ai-marketing', sort: 5, name: 'GEO智能体', icon: 'hugeicons:file-01', path: '/ai-marketing/article', isGroup: false },
  { menuId: 'ai-marketing-graphic', parentId: 'ai-marketing', sort: 6, name: '爆款图文智能体', icon: 'hugeicons:notes', path: '/ai-marketing/graphic', isGroup: false },
  { menuId: 'ai-marketing-prohibited', parentId: 'ai-marketing', sort: 7, name: '风控智能体', icon: 'hugeicons:shield-01', path: '/ai-marketing/prohibitedWord', isGroup: false },
  { menuId: 'ai-marketing-distribution', parentId: 'ai-marketing', sort: 8, name: '发布工作流', icon: 'hugeicons:workflow-01', path: '/ai-marketing/distribution', isGroup: false },
  { menuId: 'ai-marketing-review', parentId: 'ai-marketing', sort: 9, name: '内容审核', icon: 'hugeicons:file-check', path: '/ai-marketing/review', isGroup: false },
  { menuId: 'ai-marketing-pending', parentId: 'ai-marketing', sort: 10, name: '待发布内容', icon: 'hugeicons:file-upload', path: '/ai-marketing/pending', isGroup: false },
  { menuId: 'ai-marketing-record', parentId: 'ai-marketing', sort: 11, name: '发布记录', icon: 'hugeicons:file-02', path: '/ai-marketing/record', isGroup: false },
  { menuId: 'ai-marketing-benchmark', parentId: 'ai-marketing', sort: 12, name: '对标账号监测', icon: 'hugeicons:target-01', path: '/ai-marketing/benchmark-accounts', isGroup: false },
  { menuId: 'ai-marketing-case', parentId: 'ai-marketing', sort: 13, name: '全案策划', icon: 'hugeicons:idea-01', path: '/ai-marketing/case-planning', isGroup: false },
  { menuId: 'ai-marketing-dashboard', parentId: 'ai-marketing', sort: 14, name: '运营数据大盘', icon: 'hugeicons:analytics-01', path: '/ai-marketing/dashboard', isGroup: false },

  // AI种草/获客
  { menuId: 'ai-shop', parentId: null, sort: 70, name: 'AI获客', icon: 'hugeicons:shopping-bag-01', path: null, isGroup: true },
  { menuId: 'ai-shop-network', parentId: 'ai-shop', sort: 1, name: '全网种草智能体', icon: 'hugeicons:global', path: '/ai-shop/network-intelligent', isGroup: false },
  { menuId: 'ai-shop-comment', parentId: 'ai-shop', sort: 2, name: '抖音陌拜智能体', icon: 'hugeicons:comment-01', path: '/ai-shop/comment-intelligent', isGroup: false },
  { menuId: 'ai-shop-grab', parentId: 'ai-shop', sort: 3, name: '抖音寻客智能体', icon: 'hugeicons:user-search', path: '/ai-shop/grab-customer-intelligent', isGroup: false },
  { menuId: 'ai-shop-monitor', parentId: 'ai-shop', sort: 4, name: '竞品截流智能体', icon: 'hugeicons:filter-01', path: '/ai-shop/monitor-intercept', isGroup: false },
  { menuId: 'ai-shop-answer', parentId: 'ai-shop', sort: 5, name: '问答库', icon: 'hugeicons:question-01', path: '/ai-shop/answer-intelligent', isGroup: false },
  { menuId: 'ai-shop-douyin', parentId: 'ai-shop', sort: 6, name: '抖音客服智能体', icon: 'hugeicons:message-01', path: '/ai-shop/douyin-intelligent', isGroup: false },

  // AI销售
  { menuId: 'ai-sales', parentId: null, sort: 80, name: 'AI销售', icon: 'hugeicons:sales-01', path: null, isGroup: true },
  { menuId: 'ai-sales-wechat', parentId: 'ai-sales', sort: 1, name: '微信筛客智能体', icon: 'hugeicons:whatsapp', path: '/ai-sales/wechat-intelligent', isGroup: false },
  { menuId: 'ai-sales-wecom', parentId: 'ai-sales', sort: 2, name: '企微客服', icon: 'hugeicons:chat-01', path: '/ai-sales/wecom-kf', isGroup: false },
  { menuId: 'ai-sales-mass', parentId: 'ai-sales', sort: 3, name: '微信好友触达', icon: 'hugeicons:mail-01', path: '/ai-sales/wechat-mass-message', isGroup: false },
  { menuId: 'ai-sales-addfriend', parentId: 'ai-sales', sort: 4, name: '自动加好友', icon: 'hugeicons:user-add-01', path: '/ai-sales/add-friend', isGroup: false },
  { menuId: 'ai-sales-moments-int', parentId: 'ai-sales', sort: 5, name: '朋友圈互动', icon: 'hugeicons:heart-01', path: '/ai-sales/moments-interaction', isGroup: false },
  { menuId: 'ai-sales-moments-pub', parentId: 'ai-sales', sort: 6, name: '朋友圈发布', icon: 'hugeicons:camera-01', path: '/ai-sales/moments-publish', isGroup: false },

  // 底部
  { menuId: 'usage-billing', parentId: null, sort: 90, name: '用量与账单', icon: 'hugeicons:ai-computer', path: '/my/usage-billing', isGroup: false },
  { menuId: 'admin', parentId: null, sort: 99, name: '管理后台', icon: 'hugeicons:dashboard-square-01', path: '/admin', isGroup: false }
]

function all() { return MENUS.map(m => ({ ...m })) }

// 前端 user-list 管理端可能期望分组结构，这里同时提供扁平与树形
function tree() {
  const map = new Map()
  const roots = []
  MENUS.slice().sort((a, b) => a.sort - b.sort).forEach(m => map.set(m.menuId, { ...m, children: [] }))
  map.forEach(m => {
    if (m.parentId && map.get(m.parentId)) map.get(m.parentId).children.push(m)
    else roots.push(m)
  })
  return roots
}

module.exports = { all, tree, MENUS }
