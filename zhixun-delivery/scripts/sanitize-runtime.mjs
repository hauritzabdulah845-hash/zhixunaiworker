'use strict'
// 清理主可执行文件内嵌的 PE 版本资源（产品名 / 公司名 / 版权 / 内部名）与图标，
// 去掉原厂商留在二进制里的品牌痕迹。可重复执行。
// 用法：node scripts/sanitize-runtime.mjs [exe路径] [版本号]
// 不传参数时默认处理 runtime/ZhixunAIEmployee.exe。

import { rcedit } from 'rcedit'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const exe = process.argv[2] || path.join(ROOT, 'runtime', 'ZhixunAIEmployee.exe')
const version = process.argv[3] || '1.0.0'
const icon = path.join(ROOT, 'runtime', 'resources', 'app-icon.ico')

// rcedit 只带 Windows 版二进制，非 Windows 上必定失败，先给出明确原因。
if (process.platform !== 'win32') {
  throw new Error('PE 资源重写只能在 Windows 上执行：rcedit 只有 Windows 二进制，当前平台是 ' + process.platform)
}

if (!fs.existsSync(exe)) throw new Error('找不到可执行文件：' + exe)
if (!fs.existsSync(icon)) throw new Error('找不到品牌图标：' + icon)

const fields = {
  FileDescription: '智讯AI员工',
  ProductName: '智讯AI员工',
  CompanyName: '智讯科技',
  LegalCopyright: 'Copyright (C) 2026 智讯科技',
  InternalName: 'ZhixunAIEmployee',
  OriginalFilename: 'ZhixunAIEmployee.exe',
  FileVersion: version,
  ProductVersion: version,
  PrivateBuild: '',
  SpecialBuild: '',
  Comments: '',
  LegalTrademarks: ''
}

await rcedit(exe, {
  'file-version': version,
  'product-version': version,
  'version-string': fields,
  icon
})

console.log('[PE 资源已清理] ' + exe)
console.log('  版本：' + version + ' / 产品：' + fields.ProductName + ' / 公司：' + fields.CompanyName)
