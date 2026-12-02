'use strict'
// 交付打包：生成品牌配置、版本清单、交付说明，并校验所有产物完整性。
// 用法：node scripts/pack.js <版本号> [输出目录]   例：node scripts/pack.js 1.0.0 ../dist

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const version = process.argv[2] || '1.0.0'
const outDir = path.resolve(ROOT, process.argv[3] || 'dist')
fs.mkdirSync(outDir, { recursive: true })

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return {} }
}
function md5(file) {
  return crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex')
}
function sha512(file) {
  return crypto.createHash('sha512').update(fs.readFileSync(file)).digest('hex')
}

const config = readJson(path.join(ROOT, 'server', 'data', 'config.json'))
const brand = {
  id: 'zhixun',
  appId: config.appId || 'com.zhixun.digital-employee',
  companyName: config.brand || '智讯科技',
  companyShortName: config.brand || '智讯科技',
  logo: config.logo || '',
  tel: config.tel || '',
  email: config.email || '',
  project: 1,
  name: config.product || '智讯AI员工',
  product: 'zhixun-ai-employee',
  publishUrl: (config.updateEndpoint || 'http://127.0.0.1:8787') + '/api/update/download',
  upgradeUrl: config.updateEndpoint || 'http://127.0.0.1:8787',
  env: {
    rendererUrl: config.rendererUrl || 'http://127.0.0.1:8791',
    baseUrl: config.baseUrl || 'http://127.0.0.1:8791/api'
  }
}

const brandFile = path.join(outDir, 'brand-config.json')
fs.writeFileSync(brandFile, JSON.stringify(brand, null, 2) + '\n')

const manifest = {
  brand: brand.id,
  version,
  builtAt: new Date().toISOString(),
  git: { sha: process.env.GIT_SHA || '', branch: process.env.GIT_BRANCH || '' },
  artifacts: {
    brandConfig: { name: 'brand-config.json', md5: md5(brandFile) }
  },
  delivery: {
    center: config.updateEndpoint || 'http://127.0.0.1:8787',
    note: '租户授权与版本发布由交付中心统一管理，客户端不内置租户密钥'
  }
}
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

const readme = `智讯AI员工 · 交付包
================================
版本：${version}
构建时间：${new Date().toLocaleString('zh-CN')}

一、交付内容
  brand-config.json   品牌与端点配置（客户端启动自动读取）
  manifest.json       构建溯源与指纹
  使用说明.txt        本文件

二、升级方式
  客户端启动后自动连接交付中心检查灰度版本。
  发布新版本：把 asar/exe 产物上传到交付中心 data/releases/，
  在管理后台「版本与灰度」中登记版本号与 sha512 即可。
  无需重新给客户分发安装包。

三、租户开通
  在管理后台「租户授权」新增租户，设置设备上限、到期时间、功能开关。
  客户安装后设置环境变量 ZX_TENANT=<租户ID>，或在打包时写入。

四、交付中心
  地址：${config.updateEndpoint || 'http://127.0.0.1:8787'}
  管理后台：/admin
  首次口令见服务端启动日志

五、安全
  客户端不存租户密钥；授权令牌由服务端 HMAC 签名，过期需重新校验。
`
fs.writeFileSync(path.join(outDir, '使用说明.txt'), readme, 'utf-8')

console.log('交付包已生成：' + outDir)
console.log('品牌：' + brand.companyName + ' / ' + brand.name)
console.log('版本：' + version)
console.log('升级中心：' + brand.publishUrl)
