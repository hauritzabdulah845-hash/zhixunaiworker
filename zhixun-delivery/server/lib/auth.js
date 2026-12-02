'use strict'
// 授权与令牌：HMAC-SHA256 签名，设备按 租户+机器码 绑定。

const crypto = require('node:crypto')
const store = require('./store')

function b64url(buf) {
  return Buffer.from(buf).toString('base64url')
}

function sign(payload, secretKey = store.secret()) {
  const body = b64url(JSON.stringify(payload))
  const mac = b64url(crypto.createHmac('sha256', secretKey).update(body).digest())
  return `${body}.${mac}`
}

function verify(token, secretKey = store.secret()) {
  if (typeof token !== 'string' || !token.includes('.')) return null
  const [body, mac] = token.split('.')
  if (!body || !mac) return null
  const expected = b64url(crypto.createHmac('sha256', secretKey).update(body).digest())
  const a = Buffer.from(mac)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf-8'))
  } catch {
    return null
  }
}

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(password), s, 64).toString('hex')
  return `${s}:${hash}`
}

function checkPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false
  const [salt, hash] = stored.split(':')
  const actual = crypto.scryptSync(String(password), salt, 64).toString('hex')
  const a = Buffer.from(actual)
  const b = Buffer.from(hash)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function hashFile(file) {
  const hash = crypto.createHash('sha512')
  const fd = require('node:fs').openSync(file, 'r')
  const buf = Buffer.alloc(1024 * 1024)
  let n
  try {
    while ((n = require('node:fs').readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, n))
    }
  } finally {
    require('node:fs').closeSync(fd)
  }
  return hash.digest('hex')
}

// 授权判定：租户存在 + 未停用 + 未过期 + 设备未超限 + 设备未被单独禁用
function verifyTenant({ tenantId, deviceId }) {
  const tenants = store.collection('tenants')
  const devices = store.collection('devices')
  const tenant = tenants.find((t) => t.id === tenantId)
  if (!tenant) return { ok: false, reason: 'UNKNOWN_TENANT', message: '租户不存在' }
  if (tenant.status !== 'active') return { ok: false, reason: 'TENANT_DISABLED', message: '租户已停用' }
  if (tenant.expiresAt && Date.now() > Number(tenant.expiresAt)) {
    return { ok: false, reason: 'TENANT_EXPIRED', message: '租户授权已到期' }
  }
  let device = devices.find((d) => d.deviceId === deviceId && d.tenantId === tenantId)
  const now = Date.now()
  if (!device) {
    const count = devices.filter((d) => d.tenantId === tenantId && d.status !== 'revoked').length
    if (count >= Number(tenant.deviceLimit || 1)) {
      return { ok: false, reason: 'DEVICE_LIMIT', message: '设备数已超过授权上限' }
    }
    device = {
      id: crypto.randomUUID(),
      tenantId,
      deviceId,
      status: 'active',
      firstSeen: now,
      lastSeen: now,
      features: tenant.features || []
    }
    devices.push(device)
    store.save('devices')
    store.addAudit('device.register', { tenantId, deviceId })
  }
  if (device.status === 'revoked') {
    return { ok: false, reason: 'DEVICE_REVOKED', message: '该设备已被禁用' }
  }
  device.lastSeen = now
  device.features = tenant.features || []
  store.save('devices')
  return {
    ok: true,
    tenant: {
      id: tenant.id,
      name: tenant.name,
      expiresAt: tenant.expiresAt || null,
      features: tenant.features || []
    },
    device: { id: device.id, status: device.status }
  }
}

module.exports = { sign, verify, hashPassword, checkPassword, hashFile, verifyTenant }
