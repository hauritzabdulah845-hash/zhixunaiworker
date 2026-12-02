// 智讯AI员工 — 本地独立服务
// 不再请求任何外部后端：账号、会话、品牌与业务接口全部由本文件或本地数据库提供。
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gateway = require('./ai-gateway');

const ROOT = __dirname;
const ASSETS = path.join(ROOT, 'assets');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = process.env.PORT || 3000;

const PRODUCT_NAME = '智讯AI员工';
const COMPANY_NAME = '智讯科技';
const BRAND_LOGO = '/zhixun-logo.svg';
const BRAND_ICON = '/zhixun-favicon.svg';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

function loadDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    const fresh = { version: 1, users: [], sessions: {}, records: {}, createdAt: new Date().toISOString() };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(fresh, null, 2));
    return fresh;
  }
}

let db = loadDb();

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function md5(value) {
  return crypto.createHash('md5').update(String(value)).digest('hex');
}

// 原站前端在提交前用 crypto-js 对密码做 MD5（32 位十六进制），
// 因此这里同时支持：前端提交的 MD5 哈希 与 直接调用的明文密码。
function verifyPassword(user, password) {
  const input = String(password || '');
  const storedMd5 = user.passwordMd5 || (user.passwordHash || '').split('$').pop();
  if (/^[0-9a-fA-F]{32}$/.test(input) && storedMd5) {
    return input.toLowerCase() === String(storedMd5).toLowerCase();
  }
  const [algorithm, salt, expected] = String(user.passwordHash || '').split('$');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const actual = hashPassword(input, salt);
  const a = Buffer.from(actual, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function setUserPassword(user, plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const plain = String(plainPassword || '');
  user.passwordHash = `scrypt$${salt}$${hashPassword(plain, salt)}`;
  user.passwordMd5 = md5(plain);
}

function publicUser(user, token) {
  const result = {
    id: user.id,
    phone: user.phone,
    name: user.name,
    realname: user.realname,
    avatar: user.avatar,
    role: user.role,
    isAdmin: !!user.isAdmin,
    company: user.company || {},
    menus: user.menus || [],
  };
  if (token) result.token = token;
  return result;
}

function userFromRequest(req, url) {
  const token = req.headers.token || req.headers.st || url.searchParams.get('token');
  if (!token) return { user: null, token: null };
  const session = db.sessions[token];
  if (!session || session.expiresAt < Date.now()) {
    if (session) { delete db.sessions[token]; saveDb(); }
    return { user: null, token: null };
  }
  const user = db.users.find((u) => u.id === session.userId);
  return { user: user || null, token: user ? token : null };
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const ok = (res, data) => sendJson(res, 200, { success: true, data });
const fail = (res, error, status = 200) => sendJson(res, status, { success: false, error });

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

const AGREEMENT = `# ${PRODUCT_NAME}用户协议

欢迎您使用${PRODUCT_NAME}（以下简称"本系统"）。本系统由${COMPANY_NAME}独立运营。

1. 用户账户：您应使用本人真实信息注册并妥善保管登录凭据。
2. 使用规范：您不得利用本系统从事违法违规或侵害他人权益的活动。
3. 数据说明：您在本系统产生的数据保存在本系统本地数据库中。
4. 服务变更：本系统可根据运营需要对功能进行调整。

如您对本协议有疑问，请联系系统管理员。`;

const PRIVACY = `# 隐私政策

${COMPANY_NAME}重视并保护您的个人信息。

1. 收集范围：仅收集实现登录与业务功能所必需的信息。
2. 存储方式：数据保存在本系统本地数据库，不会上传至任何第三方服务。
3. 使用目的：仅用于账号识别、权限控制与业务功能实现。
4. 您的权利：您可联系系统管理员查询、更正或删除您的个人信息。`;

function brandingData() {
  return {
    systemName: PRODUCT_NAME,
    loginBg: '',
    logo: BRAND_LOGO,
    loginLogo: BRAND_LOGO,
    ico: BRAND_ICON,
    companyName: COMPANY_NAME,
    companyShortName: COMPANY_NAME,
    tel: '',
    email: '',
    loginTitle: `欢迎使用${PRODUCT_NAME}`,
    loginDescription: '',
    agreementContent: AGREEMENT,
    privacyContent: PRIVACY,
  };
}

function mockData(pathname, body, user) {
  // 通用模拟数据：让各模块页面可打开、可操作，但不连接任何真实外部服务。
  if (pathname === '/api/dashboard/stats') {
    const zero = { total: 0, count: 0 };
    return {
      contentGeneration: { today: zero, week: zero, month: zero },
      platformPublish: { today: zero, week: zero, month: zero },
      commentStats: { count: 0 },
      douyinDMStats: { total: 0 },
      chatServiceStats: { wechat: { conversations: 0 }, douyin: { conversations: 0 } },
      wechatAddFriendStats: { total: 0 },
      momentsPublishStats: { count: 0 },
      momentsInteractionStats: { total: 0 },
    };
  }
  if (pathname === '/api/material/list') return { data: [], total: 0 };
  if (pathname === '/api/compute/balance') {
    return {
      balanceMinor: 1000000,
      balance: 10000,
      used: 0,
      total: 10000,
      quota: 10000,
    };
  }
  if (pathname === '/api/user/company/get') return { name: COMPANY_NAME, shortName: COMPANY_NAME };
  if (pathname === '/api/upload-policy') return { uploadUrl: '', token: '', mode: 'local' };
  if (pathname === '/api/llm/vision_models') {
    return gateway.modelList(String(body.type || ''));
  }
  if (pathname === '/api/llm-gateway/models' || pathname === '/api/image-generation/capabilities') {
    return gateway.modelList('image');
  }
  if (pathname.includes('/stats') || pathname.includes('/overview') || pathname.includes('/summary')) {
    return { total: 0, count: 0, today: 0, month: 0 };
  }
  if (pathname.endsWith('/list') || pathname.endsWith('/records') || pathname.endsWith('/conversations') || pathname.endsWith('/logs')) {
    return [];
  }
  if (pathname.includes('/create') || pathname.includes('/save') || pathname.includes('/update') || pathname.includes('/set') || pathname.includes('/remove') || pathname.includes('/delete') || pathname.includes('/toggle')) {
    return { id: crypto.randomUUID(), success: true };
  }
  return {};
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const body = await readBody(req);
  const { user, token } = userFromRequest(req, url);

  if (pathname === '/api/sync_time') return ok(res, { time: Math.floor(Date.now() / 1000) });
  if (pathname === '/api/branding_config') return ok(res, brandingData());

  if (pathname === '/api/login') {
    const phone = String(body.phone || '').trim();
    const type = Number(body.type || 1);
    let matched = null;
    if (type === 2) {
      // 验证码登录：本地固定验证码，便于独立系统演示。
      if (String(body.code) === '123456') matched = db.users.find((u) => u.phone === phone);
      if (!matched) return fail(res, '验证码错误');
    } else {
      matched = db.users.find((u) => u.phone === phone);
      if (!matched || !verifyPassword(matched, body.password || '')) return fail(res, '手机号或密码错误');
    }
    const newToken = crypto.randomBytes(32).toString('hex');
    db.sessions[newToken] = { userId: matched.id, createdAt: Date.now(), expiresAt: Date.now() + 7 * 24 * 3600 * 1000 };
    saveDb();
    return ok(res, publicUser(matched, newToken));
  }

  if (pathname === '/api/dev-login') return fail(res, '开发免登录已停用');
  if (pathname === '/api/sms/login' || pathname === '/api/sms/reset') return ok(res, { status: 'Success', message: '本地验证码：123456' });

  if (pathname === '/api/reset_passwd') {
    const phone = String(body.phone || '').trim();
    const target = db.users.find((u) => u.phone === phone);
    if (!target || String(body.code) !== '123456') return fail(res, '验证码错误或用户不存在');
    setUserPassword(target, body.password);
    saveDb();
    return ok(res, { success: true });
  }

  if (pathname === '/api/logout') {
    const raw = req.headers.token || req.headers.st;
    if (raw && db.sessions[raw]) { delete db.sessions[raw]; saveDb(); }
    return ok(res, { success: true });
  }

  if (pathname === '/api/user/auth') {
    if (!user) return ok(res, { status: 'Unauthorized' });
    return ok(res, publicUser(user, token));
  }

  if (pathname === '/api/user/change_password') {
    if (!user) return fail(res, '请先登录');
    if (!verifyPassword(user, body.oldPassword || '')) return fail(res, '原密码错误');
    setUserPassword(user, body.password);
    saveDb();
    return ok(res, { success: true });
  }

  if (pathname === '/api/user/change_avatar') {
    if (!user) return fail(res, '请先登录');
    if (body.avatar) user.avatar = String(body.avatar);
    if (body.name) user.realname = String(body.name);
    saveDb();
    return ok(res, publicUser(user, token));
  }

  // 受保护业务接口统一要求登录，避免匿名访问模拟数据。
  if (!user && pathname.startsWith('/api/admin/')) return ok(res, { status: 'Unauthorized' });

  // AI 能力接口：文本对话事件流、生图/生视频任务。
  if (pathname === '/api/agent/chat' || pathname === '/api/llm/generate' || pathname === '/api/llm/completion') {
    if (!user) return fail(res, '请先登录');
    const content = String(body.content || '');
    const history = Array.isArray(body.history) ? body.history : [];
    return gateway.streamChat(res, {
      content,
      model: body.model,
      history,
      thinking: pathname === '/api/agent/chat',
      signal: req.eventName ? null : null,
    });
  }

  if (pathname === '/api/image-generation/create') {
    if (!user) return fail(res, '请先登录');
    db.records.imageTasks = db.records.imageTasks || [];
    const task = {
      _id: crypto.randomUUID(),
      userId: user.id,
      status: gateway.STATUS.pending,
      prompt: String(body.prompt || ''),
      model: body.model,
      count: body.count,
      size: body.size,
      aspectRatio: body.aspectRatio,
      referenceImage: body.referenceImage,
      generatedImages: [],
      createdAt: Date.now(),
    };
    db.records.imageTasks.unshift(task);
    saveDb();
    setImmediate(() => gateway.runImageTask(task, ASSETS, saveDb));
    return ok(res, task);
  }

  if (pathname === '/api/image-generation/list' || pathname === '/api/image-generation/get') {
    const tasks = db.records.imageTasks || [];
    if (pathname.endsWith('/get')) {
      return ok(res, tasks.find((t) => t._id === body.id) || null);
    }
    return ok(res, { list: tasks, docs: tasks, total: tasks.length });
  }

  if (pathname === '/api/video-generation/tasks/create') {
    if (!user) return fail(res, '请先登录');
    db.records.videoTasks = db.records.videoTasks || [];
    const task = {
      _id: crypto.randomUUID(),
      userId: user.id,
      status: gateway.STATUS.pending,
      prompt: String(body.prompt || ''),
      model: body.model,
      duration: body.duration,
      size: body.size,
      generatedVideos: [],
      createdAt: Date.now(),
    };
    db.records.videoTasks.unshift(task);
    saveDb();
    setImmediate(() => gateway.runVideoTask(task, ASSETS, saveDb));
    return ok(res, task);
  }

  if (pathname.startsWith('/api/video-generation/tasks/')) {
    const tasks = db.records.videoTasks || [];
    if (pathname.endsWith('/list')) return ok(res, { list: tasks, docs: tasks, total: tasks.length });
    const id = pathname.split('/').pop();
    const task = tasks.find((t) => t._id === id);
    if (task && pathname.endsWith('/retry')) {
      task.status = gateway.STATUS.pending;
      saveDb();
      setImmediate(() => gateway.runVideoTask(task, ASSETS, saveDb));
    }
    return ok(res, task || null);
  }

  db.records.chatSessions = db.records.chatSessions || [];
  if (pathname === '/api/chatsession/list') {
    const list = db.records.chatSessions.filter((s) => !user || s.userId === user.id);
    return ok(res, { docs: list, totalPages: 1, total: list.length });
  }
  if (pathname === '/api/chatsession/set') {
    const id = String(body._id || '');
    let session = db.records.chatSessions.find((s) => s._id === id);
    if (!session) {
      session = { _id: id || crypto.randomUUID(), userId: user ? user.id : '', deviceId: 'local-device' };
      db.records.chatSessions.unshift(session);
    }
    if (body.title) session.title = String(body.title);
    saveDb();
    return ok(res, session);
  }
  if (pathname === '/api/chatsession/remove') {
    db.records.chatSessions = db.records.chatSessions.filter((s) => s._id !== String(body.id || ''));
    saveDb();
    return ok(res, { success: true });
  }

  if (pathname === '/api/agent/device') return ok(res, { deviceId: 'local-device' });
  if (pathname === '/api/knowledge/config/check') {
    return ok(res, { configured: gateway.configured(), message: gateway.configured() ? '已配置模型' : '未配置模型密钥' });
  }

  return ok(res, mockData(pathname, body, user));
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (rel === '' || rel === 'index.html') {
    const entry = path.join(ROOT, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    fs.createReadStream(entry).pipe(res);
    return;
  }
  const full = path.resolve(ASSETS, rel);
  if (!full.startsWith(ASSETS + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    if (path.extname(rel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const entry = path.join(ROOT, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    fs.createReadStream(entry).pipe(res);
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, `http://${req.headers.host || 'localhost'}`); }
  catch { res.writeHead(400); res.end('Bad request'); return; }
  if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
    handleApi(req, res, url).catch((err) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      fail(res, `server error: ${err.message}`, 500);
    });
    return;
  }
  serveStatic(req, res, url.pathname);
});

// 本地 WebSocket 占位握手，避免前端 socket.io 客户端不断报错；不转发任何数据。
server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'] || '';
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.on('data', () => {});
  socket.on('error', () => {});
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`${PRODUCT_NAME} 独立系统已启动: http://localhost:${PORT}`);
  console.log(`本地数据库: ${DB_FILE}`);
  console.log(`管理员账号: ${db.users.find((u) => u.isAdmin)?.phone || '未创建'}`);
});
