'use strict'
// 版本与灰度：按 租户白名单 > 百分比灰度 > 稳定版 的顺序决定客户端应得版本。

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const store = require('./store')

function cmp(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0
    const y = pb[i] || 0
    if (x > y) return 1
    if (x < y) return -1
  }
  return 0
}

function released(r) {
  return r && r.status === 'published'
}

function bucket(key, percent) {
  const digest = crypto.createHash('sha256').update(String(key)).digest()
  return (digest.readUInt32BE(0) % 10000) / 100 < Number(percent || 0)
}

function pick(tenantId, deviceId, channel = 'stable') {
  const all = store.collection('releases').filter(released)
  for (const r of all) {
    if ((r.channel || 'stable') !== channel) continue
    if ((r.tenantWhitelist || []).includes(tenantId)) return r
  }
  for (const r of all) {
    if ((r.channel || 'stable') !== channel) continue
    if (!r.rolloutPercent || Number(r.rolloutPercent) >= 100) continue
    if (bucket(`${tenantId}:${deviceId}`, r.rolloutPercent)) return r
  }
  return all
    .filter((r) => (r.channel || 'stable') === channel && (!r.rolloutPercent || Number(r.rolloutPercent) >= 100))
    .sort((a, b) => cmp(b.version, a.version))[0] || null
}

function manifestOf(release, req) {
  const base = (req && req.baseUrl) || ''
  const file = `releases/${release.fileName}`
  return {
    version: release.version,
    channel: release.channel || 'stable',
    force: release.force === 1,
    publishedAt: release.publishedAt,
    size: release.size,
    sha512: release.sha512,
    url: `${base}/api/update/download/${encodeURIComponent(release.fileName)}`,
    notes: release.notes || '',
    artifactType: release.artifactType || 'asar'
  }
}

function addRelease(meta, file) {
  const list = store.collection('releases')
  const existing = list.find((r) => r.version === meta.version && r.channel === (meta.channel || 'stable'))
  if (existing) throw new Error(`版本 ${meta.version} 已存在，请先撤回`)
  const sha512 = require('./auth').hashFile(file)
  const release = {
    id: crypto.randomUUID(),
    version: meta.version,
    channel: meta.channel || 'stable',
    artifactType: meta.artifactType || 'asar',
    fileName: path.basename(file),
    size: fs.statSync(file).size,
    sha512,
    force: meta.force ? 1 : 0,
    rolloutPercent: Number(meta.rolloutPercent ?? 100),
    tenantWhitelist: meta.tenantWhitelist || [],
    notes: meta.notes || '',
    status: meta.status || 'published',
    publishedAt: Date.now()
  }
  list.push(release)
  store.save('releases')
  store.addAudit('release.publish', { version: release.version, channel: release.channel, sha512: release.sha512.slice(0, 16) })
  return release
}

module.exports = { cmp, pick, manifestOf, addRelease }
