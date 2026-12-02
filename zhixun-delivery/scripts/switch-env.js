'use strict'
/**
 * 环境切换：在本地演练环境与正式服务器环境之间一键切换业务端点。
 *
 *   node scripts/switch-env.js local       # 指向本地 127.0.0.1:8790
 *   node scripts/switch-env.js production https://你的正式域名
 *
 * 原理：只改交付中心的 config.json（rendererUrl/baseUrl/updateEndpoint），
 * 客户端启动时会从 /api/brand 拉取最新端点，无需重新打包。
 */

const fs = require('node:fs')
const path = require('node:path')

const mode = process.argv[2] || 'local'
const domain = process.argv[3] || ''
const configFile = path.resolve(__dirname, '..', 'server', 'data', 'config.json')

if (!fs.existsSync(configFile)) {
  console.error('找不到配置文件:', configFile)
  process.exit(1)
}

const cfg = JSON.parse(fs.readFileSync(configFile, 'utf-8'))

if (mode === 'local') {
  cfg.rendererUrl = 'http://127.0.0.1:8790'
  cfg.baseUrl = 'http://127.0.0.1:8790/api'
  cfg.updateEndpoint = 'http://127.0.0.1:8787'
  console.log('已切换到【本地演练环境】')
} else if (mode === 'production') {
  if (!/^https?:\/\/[^\s]+$/.test(domain)) {
    console.error('用法: node scripts/switch-env.js production https://你的正式域名')
    process.exit(1)
  }
  const base = domain.replace(/\/$/, '')
  cfg.rendererUrl = base
  cfg.baseUrl = base + '/api'
  cfg.updateEndpoint = base
  console.log('已切换到【正式服务器环境】:' + base)
} else {
  console.error('未知模式:', mode, '（local 或 production）')
  process.exit(1)
}

fs.writeFileSync(configFile, JSON.stringify(cfg, null, 2) + '\n', 'utf-8')
console.log('  rendererUrl:', cfg.rendererUrl)
console.log('  baseUrl    :', cfg.baseUrl)
console.log('  updateEndpoint:', cfg.updateEndpoint)
console.log('\n注意：需重启交付中心服务使配置生效（客户端下次启动自动获取新端点）。')
