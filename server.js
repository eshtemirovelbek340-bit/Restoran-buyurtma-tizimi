require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 5500;
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const AUDIT_FILE = path.join(DATA_DIR, 'audit.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]', 'utf8');
if (!fs.existsSync(ORDERS_FILE)) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(createInitialOrders(), null, 2), 'utf8');
}
if (!fs.existsSync(AUDIT_FILE)) fs.writeFileSync(AUDIT_FILE, '[]', 'utf8');

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

const sessions = new Map();
const readUsers = () => JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
const writeUsers = users => fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
const readOrders = () => JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
const writeOrders = orders => fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
const readAuditLog = () => JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf8'));
function createInitialOrders() {
  const now = new Date().toISOString();
  return [
    { id: '#1001', table: '7-stol', items: 'Osh ×2, Ayran', total: 88000, status: 'cooking', time: '12:24' },
    { id: '#1002', table: '3-stol', items: 'Manti ×1, Choy', total: 39000, status: 'new', time: '12:28' },
    { id: '#1003', table: '10-stol', items: 'Lag‘mon ×2', total: 72000, status: 'ready', time: '12:18' },
    { id: '#1004', table: '5-stol', items: 'Burger ×3', total: 102000, status: 'served', time: '12:05' }
  ].map(order => ({ ...order, ownerId: null, createdAt: now }));
}
const cookieName = 'taomix_session';
const oauthStateCookieName = 'taomix_oauth_state';
const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
const APP_ROLES = ['mijoz', 'ofitsiant', 'oshpaz', 'menejer'];
const STAFF_ROLES = ['ofitsiant', 'oshpaz', 'menejer'];
const ORDER_MENU_ITEMS = [
  { id: 1, name: 'Osh', price: 38000 },
  { id: 2, name: 'Manti', price: 32000 },
  { id: 3, name: 'Lag‘mon', price: 36000 },
  { id: 4, name: 'Chivapchichi', price: 42000 },
  { id: 5, name: 'Tovuq shashlik', price: 28000 },
  { id: 6, name: 'Burger “Taomix”', price: 34000 },
  { id: 7, name: 'Pizza “Pesto”', price: 46000 },
  { id: 8, name: 'Sezar salati', price: 26000 },
  { id: 9, name: 'Limonli ichimlik', price: 12000 }
];
const PASSWORD_HASH_COST = 12;
const PASSWORD_MIN_LENGTH = 10;
const commonPasswords = new Set([
  'password123', 'password123!', 'p@ssw0rd123', 'qwerty12345', 'qwertyuiop',
  '1234567890', '12345678910', '1111111111', '0000000000', 'abcdefghij',
  'abc123456789', 'admin123456', 'welcome1234', 'letmein1234', 'iloveyou123',
  'sunshine123', 'monkey12345', 'dragon12345', 'football123', 'zaq12wsx34',
  'password2024', 'password2025', 'password2026', 'toshkent1234', 'uzbekistan1'
]);

function readCookie(req, name = cookieName) {
  const header = req.headers.cookie || '';
  const pair = header.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : null;
}

function setSessionCookie(res, id, maxAge) {
  res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(id)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`);
}

function clearOAuthStateCookie(res) {
  res.append('Set-Cookie', `${oauthStateCookieName}=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google/callback; Max-Age=0`);
}

function setSession(req, res, user) {
  const previousId = readCookie(req);
  if (previousId) sessions.delete(previousId);

  const id = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(id, { userId: user.id, role: user.role, createdAt: now, lastActivityAt: now });
  setSessionCookie(res, id, Math.ceil(SESSION_IDLE_TIMEOUT_MS / 1000));
}

function currentUser(req, res) {
  const id = readCookie(req);
  const session = id && sessions.get(id);
  if (!session) return null;

  const now = Date.now();
  if (now - session.lastActivityAt >= SESSION_IDLE_TIMEOUT_MS
    || now - session.createdAt >= SESSION_ABSOLUTE_TIMEOUT_MS) {
    sessions.delete(id);
    setSessionCookie(res, '', 0);
    return null;
  }

  const user = readUsers().find(u => u.id === session.userId) || null;
  if (!user) {
    sessions.delete(id);
    setSessionCookie(res, '', 0);
    return null;
  }

  session.lastActivityAt = now;
  setSessionCookie(res, id, Math.ceil(SESSION_IDLE_TIMEOUT_MS / 1000));
  return user;
}

function requireAuth(req, res, next) {
  const user = currentUser(req, res);
  if (!user) {
    writeAuditLog(req, 'access_denied', 'rad_etildi', null, '401: avtorizatsiya talab qilinadi');
    return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
  }
  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      writeAuditLog(req, 'access_denied', 'rad_etildi', req.user, `403: rol ${req.user.role} uchun ruxsat yo‘q`);
      return res.status(403).json({ error: 'Bu amal uchun huquqingiz yo‘q' });
    }
    next();
  };
}

const API_ACCESS_RULES = [
  { method: 'POST', path: '/auth/register', public: true },
  { method: 'POST', path: '/auth/login', public: true },
  { method: 'POST', path: '/auth/login/totp', public: true },
  { method: 'GET', path: '/auth/google', public: true },
  { method: 'GET', path: '/auth/google/callback', public: true },
  { method: 'POST', path: '/auth/google/link', public: true },
  { method: 'POST', path: '/auth/password/forgot', public: true },
  { method: 'POST', path: '/auth/password/reset', public: true },
  { method: 'POST', path: '/auth/logout', public: true },
  { method: 'GET', path: '/auth/me', roles: APP_ROLES },
  { method: 'POST', path: '/auth/logout-all', roles: APP_ROLES },
  { method: 'POST', path: '/auth/2fa/setup', roles: APP_ROLES },
  { method: 'POST', path: '/auth/2fa/verify', roles: APP_ROLES },
  { method: 'POST', path: '/auth/2fa/disable', roles: APP_ROLES },
  { method: 'GET', path: '/orders', roles: APP_ROLES },
  { method: 'POST', path: '/orders', roles: APP_ROLES },
  { method: 'PATCH', path: /^\/orders\/[^/]+\/status$/, roles: STAFF_ROLES },
  { method: 'POST', path: '/orders/reset', roles: ['menejer'] },
  { method: 'GET', path: '/reports', roles: ['menejer'] },
  { method: 'GET', path: '/users', roles: ['menejer'] },
  { method: 'PATCH', path: /^\/users\/[^/]+\/role$/, roles: ['menejer'] },
  { method: 'GET', path: '/audit', roles: ['menejer'] }
];

app.use('/api', (req, res, next) => {
  const rule = API_ACCESS_RULES.find(candidate => candidate.method === req.method
    && (typeof candidate.path === 'string' ? candidate.path === req.path : candidate.path.test(req.path)));
  if (!rule) return res.status(404).json({ error: 'API yo‘li topilmadi yoki ruxsat etilmagan' });
  if (rule.public) return next();
  return requireAuth(req, res, () => requireRole(...rule.roles)(req, res, next));
});

app.use(express.static(__dirname, { index: 'index.html' }));

const passwordPolicy = password => typeof password === 'string'
  && password.length >= PASSWORD_MIN_LENGTH
  && /[A-Za-z]/.test(password)
  && /\d/.test(password)
  && !commonPasswords.has(password.toLowerCase());
const passwordPolicyMessage = 'Parol kamida 10 belgi, harf va raqamdan iborat bo‘lsin hamda keng tarqalgan parollar ro‘yxatida bo‘lmasin';

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, login, password } = req.body;
    if (!name || !login || !password) return res.status(400).json({ error: 'Barcha maydonlarni to‘ldiring' });
    if (!passwordPolicy(password)) return res.status(400).json({ error: passwordPolicyMessage });

    const users = readUsers();
    const normalizedLogin = String(login).trim().toLowerCase().replace(/^@/, '');
    if (users.some(u => u.login === normalizedLogin)) return res.status(409).json({ error: 'Bu login band' });

    const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_COST);
    const user = { id: crypto.randomUUID(), name: String(name).trim(), login: normalizedLogin, passwordHash, emailVerified: false, role: 'mijoz', createdAt: new Date().toISOString() };
    users.push(user);
    writeUsers(users);
    setSession(req, res, user);
    res.status(201).json({ user: { id: user.id, name: user.name, login: user.login, role: user.role } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Ro‘yxatdan o‘tishda xatolik' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { login, password } = req.body;
  if (!login || !password) {
    writeAuditLog(req, 'login_failed', 'rad_etildi', null, 'Login yoki parol kiritilmadi');
    return res.status(400).json({ error: 'Login va parolni kiriting' });
  }

  const normalizedLogin = normalizeLogin(login);
  const limit = canAttempt(req, normalizedLogin);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    writeAuditLog(req, 'login_failed', 'bloklandi', null, 'Juda ko‘p muvaffaqiyatsiz urinish');
    return res.status(429).json({ error: 'Juda ko‘p muvaffaqiyatsiz urinish. 15 daqiqadan keyin qayta urinib ko‘ring', retryAfter: limit.retryAfter });
  }

  const user = readUsers().find(u => u.login === normalizedLogin);
  const passwordValid = user && user.passwordHash && await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    recordFailedAttempt(req, normalizedLogin);
    writeAuditLog(req, 'login_failed', 'rad_etildi', null, `Login: ${normalizedLogin}`);
    return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
  }

  clearAttempts(req, normalizedLogin);
  if (user.totpEnabled) {
    const pendingId = crypto.randomBytes(32).toString('hex');
    totpSetupSessions.set(pendingId, { userId: user.id, createdAt: Date.now(), purpose: 'login' });
    setTimeout(() => totpSetupSessions.delete(pendingId), 5 * 60 * 1000);
    return res.json({ requiresTotp: true, pendingId });
  }
  setSession(req, res, user);
  writeAuditLog(req, 'login_success', 'muvaffaqiyatli', user, 'Login/parol bilan kirildi');
  res.json({ user: { id: user.id, name: user.name, login: user.login, role: user.role } });
});

app.post('/api/auth/login/totp', (req, res) => {
  const { pendingId, code } = req.body;
  const pending = pendingId && totpSetupSessions.get(pendingId);
  if (!pending || pending.purpose !== 'login' || Date.now() - pending.createdAt > 5 * 60 * 1000) {
    if (pendingId) totpSetupSessions.delete(pendingId);
    return res.status(400).json({ error: '2FA sessiya muddati tugagan yoki noto‘g‘ri' });
  }

  const users = readUsers();
  const user = users.find(u => u.id === pending.userId);
  if (!user?.totpEnabled) {
    return res.status(401).json({ error: 'TOTP kodi noto‘g‘ri' });
  }

  const limit = canAttempt(req, user.login);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    writeAuditLog(req, 'login_failed', 'bloklandi', user, 'TOTP: juda ko‘p muvaffaqiyatsiz urinish');
    return res.status(429).json({ error: 'Juda ko‘p muvaffaqiyatsiz urinish. 15 daqiqadan keyin qayta urinib ko‘ring', retryAfter: limit.retryAfter });
  }
  const normalizedCode = String(code || '').trim();
  const validTotp = authenticator.check(normalizedCode.replace(/\s/g, ''), user.totpSecret);
  const backupCodeUsed = !validTotp && consumeBackupCode(user, normalizedCode);
  if (!validTotp && !backupCodeUsed) {
    recordFailedAttempt(req, user.login);
    writeAuditLog(req, 'login_failed', 'rad_etildi', user, 'TOTP yoki zaxira kodi noto‘g‘ri');
    return res.status(401).json({ error: 'TOTP kodi noto‘g‘ri' });
  }

  clearAttempts(req, user.login);
  if (backupCodeUsed) writeUsers(users);
  totpSetupSessions.delete(pendingId);
  setSession(req, res, user);
  writeAuditLog(req, 'login_success', 'muvaffaqiyatli', user, backupCodeUsed ? 'Zaxira kodi bilan kirildi' : 'TOTP kodi bilan kirildi');
  res.json({ user: { id: user.id, name: user.name, login: user.login, role: user.role }, backupCodeUsed });
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: { id: req.user.id, name: req.user.name, login: req.user.login, role: req.user.role } });
});

app.post('/api/auth/logout', (req, res) => {
  const id = readCookie(req);
  const user = req.user || currentUser(req, res);
  if (id) sessions.delete(id);
  setSessionCookie(res, '', 0);
  writeAuditLog(req, 'logout', 'muvaffaqiyatli', user, 'Joriy qurilmadan chiqildi');
  res.json({ ok: true });
});

app.post('/api/auth/logout-all', (req, res) => {
  for (const [sessionId, session] of sessions.entries()) {
    if (session.userId === req.user.id) sessions.delete(sessionId);
  }
  setSessionCookie(res, '', 0);
  writeAuditLog(req, 'logout_all', 'muvaffaqiyatli', req.user, 'Barcha qurilmalardan chiqildi');
  res.json({ ok: true, message: 'Barcha qurilmalardagi sessiyalar bekor qilindi' });
});

function getNextOrderStatus(role, currentStatus) {
  const transitions = {
    mijoz: {},
    ofitsiant: { ready: 'served', served: 'paid' },
    oshpaz: { new: 'cooking', cooking: 'ready' },
    menejer: { new: 'cooking', cooking: 'ready', ready: 'served', served: 'paid' }
  };
  return transitions[role]?.[currentStatus] || null;
}

function orderResponse(order, role) {
  const { ownerId, ...visibleOrder } = order;
  return { ...visibleOrder, nextStatus: getNextOrderStatus(role, order.status) };
}

function canViewOrder(order, user) {
  if (user.role !== 'mijoz') return true;
  return order.ownerId === user.id;
}

app.get('/api/orders', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const orders = readOrders()
    .filter(order => canViewOrder(order, req.user))
    .map(order => orderResponse(order, req.user.role));
  res.json({ orders });
});

app.post('/api/orders', (req, res) => {
  const { table, items } = req.body || {};
  if (typeof table !== 'string' || !/^[1-6]-stol$/.test(table)) {
    return res.status(400).json({ error: 'Stol raqami noto‘g‘ri' });
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > ORDER_MENU_ITEMS.length) {
    return res.status(400).json({ error: 'Buyurtma tarkibi noto‘g‘ri' });
  }

  const quantities = new Map();
  for (const item of items) {
    const id = item?.id;
    const quantity = item?.qty;
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99
      || !ORDER_MENU_ITEMS.some(menuItem => menuItem.id === id)) {
      return res.status(400).json({ error: 'Buyurtma tarkibidagi taom yoki miqdor noto‘g‘ri' });
    }
    const combinedQuantity = (quantities.get(id) || 0) + quantity;
    if (combinedQuantity > 99) return res.status(400).json({ error: 'Taom miqdori me’yordan oshdi' });
    quantities.set(id, combinedQuantity);
  }

  const orderLines = Array.from(quantities.entries(), ([id, quantity]) => {
    const menuItem = ORDER_MENU_ITEMS.find(item => item.id === id);
    return { menuItem, quantity };
  });
  const orders = readOrders();
  const nextNumber = orders.reduce((max, order) => {
    const match = /^#(\d+)$/.exec(order.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 1000) + 1;
  const now = new Date();
  const order = {
    id: `#${nextNumber}`,
    table,
    items: orderLines.map(({ menuItem, quantity }) => `${menuItem.name} ×${quantity}`).join(', '),
    total: orderLines.reduce((sum, { menuItem, quantity }) => sum + menuItem.price * quantity, 0),
    status: 'new',
    time: now.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
    ownerId: req.user.id,
    createdAt: now.toISOString()
  };
  orders.unshift(order);
  writeOrders(orders);
  res.status(201).json({ order: orderResponse(order, req.user.role) });
});

app.patch('/api/orders/:orderId/status', (req, res) => {
  const orders = readOrders();
  const order = orders.find(item => item.id === req.params.orderId);
  if (!order) return res.status(404).json({ error: 'Buyurtma topilmadi' });
  if (!canViewOrder(order, req.user)) {
    return res.status(403).json({ error: 'Bu buyurtmani o‘zgartirishga ruxsat yo‘q' });
  }

  const nextStatus = getNextOrderStatus(req.user.role, order.status);
  if (!nextStatus || req.body?.status !== nextStatus) {
    return res.status(403).json({ error: 'Bu rol buyurtmani ushbu holatga o‘tkaza olmaydi' });
  }

  order.status = nextStatus;
  writeOrders(orders);
  res.json({ order: orderResponse(order, req.user.role) });
});

app.post('/api/orders/reset', (req, res) => {
  const savedOrders = readOrders().filter(order => Boolean(order.ownerId));
  const orders = [...createInitialOrders(), ...savedOrders];
  writeOrders(orders);
  res.json({ ok: true, orders: orders.map(order => orderResponse(order, req.user.role)) });
});

app.get('/api/reports', (req, res) => {
  const orders = readOrders();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todaysOrders = orders.filter(order => new Date(order.createdAt) >= today);
  const paidOrders = todaysOrders.filter(order => order.status === 'paid');
  const dailyRevenue = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const customerCount = readUsers().filter(user => user.role === 'mijoz').length;
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    dailyRevenue,
    ordersToday: todaysOrders.length,
    customerCount,
    averageOrderValue: paidOrders.length ? Math.round(dailyRevenue / paidOrders.length) : 0
  });
});

app.get('/api/users', (req, res) => {
  const users = readUsers().map(user => ({
    id: user.id,
    name: user.name,
    login: user.login,
    role: user.role,
    createdAt: user.createdAt
  }));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ users });
});

app.get('/api/audit', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ entries: readAuditLog().slice(0, 500) });
});

app.patch('/api/users/:userId/role', (req, res) => {
  const { role } = req.body || {};
  if (!APP_ROLES.includes(role)) {
    writeAuditLog(req, 'role_change_denied', 'rad_etildi', req.user, `Noto‘g‘ri rol: ${String(role)}`);
    return res.status(400).json({ error: 'Rol noto‘g‘ri' });
  }
  if (req.params.userId === req.user.id) {
    writeAuditLog(req, 'role_change_denied', 'rad_etildi', req.user, 'Foydalanuvchi o‘z rolini o‘zgartira olmadi');
    return res.status(403).json({ error: 'O‘zingizning rolingizni o‘zgartira olmaysiz' });
  }

  const users = readUsers();
  const target = users.find(user => user.id === req.params.userId);
  if (!target) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });

  const previousRole = target.role;
  target.role = role;
  writeUsers(users);

  for (const [sessionId, session] of sessions.entries()) {
    if (session.userId === target.id) session.role = role;
  }
  writeAuditLog(req, 'role_change', 'muvaffaqiyatli', req.user, `${target.login}: ${previousRole} -> ${role}`);

  res.json({
    user: {
      id: target.id,
      name: target.name,
      login: target.login,
      role: target.role,
      createdAt: target.createdAt
    }
  });
});

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/api/auth/google/callback`;
const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const oauthTransactions = new Map();
const pendingGoogleLinks = new Map();

function base64Url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest();
}

app.get('/api/auth/google', (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(503).send(
      'Google OAuth sozlanmagan. Loyihaning ildizida .env.example faylini .env deb nusxalang, '
      + 'GOOGLE_CLIENT_ID va GOOGLE_CLIENT_SECRET qiymatlarini kiriting, so‘ng serverni qayta ishga tushiring.'
    );
  }

  const state = base64Url(crypto.randomBytes(32));
  const nonce = base64Url(crypto.randomBytes(32));
  const codeVerifier = base64Url(crypto.randomBytes(64));
  const codeChallenge = base64Url(sha256(codeVerifier));

  oauthTransactions.set(state, { nonce, codeVerifier, createdAt: Date.now() });
  setTimeout(() => oauthTransactions.delete(state), 10 * 60 * 1000);
  res.setHeader('Set-Cookie', `${oauthStateCookieName}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google/callback; Max-Age=600`);

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account'
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

app.get('/api/auth/google/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    if (typeof state !== 'string' || state !== readCookie(req, oauthStateCookieName)) {
      throw new Error('OAuth state tekshiruvi bajarilmadi');
    }

    const transaction = oauthTransactions.get(state);
    if (!transaction || Date.now() - transaction.createdAt > 10 * 60 * 1000) {
      oauthTransactions.delete(state);
      throw new Error('OAuth state noto‘g‘ri yoki muddati tugagan');
    }
    oauthTransactions.delete(state);

    if (error) throw new Error(`Google xatosi: ${error}`);
    if (typeof code !== 'string') throw new Error('OAuth javobida code yo‘q');

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
        code_verifier: transaction.codeVerifier
      })
    });

    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.id_token) throw new Error(tokens.error_description || 'Google tokeni olinmadi');

    const { payload } = await jwtVerify(tokens.id_token, googleJwks, {
      algorithms: ['RS256'],
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: GOOGLE_CLIENT_ID,
      requiredClaims: ['exp']
    });

    if (payload.nonce !== transaction.nonce) throw new Error('OAuth nonce tekshiruvi bajarilmadi');
    if (payload.email_verified !== true) throw new Error('Google email tasdiqlanmagan');
    if (!payload.sub || !payload.email) throw new Error('Google foydalanuvchi identifikatori olinmadi');

    const users = readUsers();
    const login = normalizeLogin(payload.email);
    let user = users.find(u => u.googleSub === payload.sub);
    if (!user) user = users.find(u => u.login === login);

    if (user?.passwordHash && user.googleSub !== payload.sub) {
      const pendingId = crypto.randomBytes(32).toString('hex');
      pendingGoogleLinks.set(pendingId, {
        userId: user.id,
        googleSub: payload.sub,
        login,
        createdAt: Date.now()
      });
      setTimeout(() => pendingGoogleLinks.delete(pendingId), 5 * 60 * 1000);
      clearOAuthStateCookie(res);
      return res.redirect(`/?google_link=${encodeURIComponent(pendingId)}`);
    }

    if (user && user.googleSub !== payload.sub && user.emailVerified !== true) {
      throw new Error('Bu hisobning emaili tasdiqlanmagan, Google hisobi avtomatik bog‘lanmadi');
    }

    if (!user) {
      user = {
        id: crypto.randomUUID(),
        name: String(payload.name || payload.email).trim(),
        login,
        googleSub: payload.sub,
        emailVerified: true,
        role: 'mijoz',
        createdAt: new Date().toISOString()
      };
      users.push(user);
    } else if (!user.googleSub) {
      user.googleSub = payload.sub;
    } else if (user.googleSub !== payload.sub) {
      throw new Error('Bu email boshqa Google hisobiga bog‘langan');
    }
    user.emailVerified = true;

    writeUsers(users);
    if (user.totpEnabled) {
      const pendingId = crypto.randomBytes(32).toString('hex');
      totpSetupSessions.set(pendingId, { userId: user.id, createdAt: Date.now(), purpose: 'login' });
      setTimeout(() => totpSetupSessions.delete(pendingId), 5 * 60 * 1000);
      clearOAuthStateCookie(res);
      return res.redirect(`/?totp_required=${encodeURIComponent(pendingId)}`);
    }
    setSession(req, res, user);
    writeAuditLog(req, 'login_success', 'muvaffaqiyatli', user, 'Google OAuth bilan kirildi');
    clearOAuthStateCookie(res);
    res.redirect('/');
  } catch (error) {
    clearOAuthStateCookie(res);
    writeAuditLog(req, 'login_failed', 'rad_etildi', null, 'Google OAuth kirish muvaffaqiyatsiz');
    res.redirect(`/?auth_error=${encodeURIComponent(error.message)}`);
  }
});

app.post('/api/auth/google/link', async (req, res) => {
  const { pendingId, password } = req.body || {};
  const pending = typeof pendingId === 'string' && pendingGoogleLinks.get(pendingId);
  if (!pending || Date.now() - pending.createdAt > 5 * 60 * 1000) {
    if (pending) pendingGoogleLinks.delete(pendingId);
    return res.status(400).json({ error: 'Google bog‘lash so‘rovi noto‘g‘ri yoki muddati tugagan' });
  }

  const limit = canAttempt(req, pending.login);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({ error: 'Juda ko‘p muvaffaqiyatsiz urinish. 15 daqiqadan keyin qayta urinib ko‘ring' });
  }

  const users = readUsers();
  const user = users.find(u => u.id === pending.userId);
  if (!user?.passwordHash || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    recordFailedAttempt(req, pending.login);
    return res.status(401).json({ error: 'Hisob paroli noto‘g‘ri' });
  }

  const alreadyLinked = users.find(u => u.googleSub === pending.googleSub && u.id !== user.id);
  if (alreadyLinked || (user.googleSub && user.googleSub !== pending.googleSub)) {
    pendingGoogleLinks.delete(pendingId);
    return res.status(409).json({ error: 'Bu Google hisobi boshqa hisobga bog‘langan' });
  }

  clearAttempts(req, pending.login);
  user.googleSub = pending.googleSub;
  user.emailVerified = true;
  writeUsers(users);
  pendingGoogleLinks.delete(pendingId);

  if (user.totpEnabled) {
    const totpPendingId = crypto.randomBytes(32).toString('hex');
    totpSetupSessions.set(totpPendingId, { userId: user.id, createdAt: Date.now(), purpose: 'login' });
    setTimeout(() => totpSetupSessions.delete(totpPendingId), 5 * 60 * 1000);
    return res.json({ requiresTotp: true, pendingId: totpPendingId });
  }

  setSession(req, res, user);
  writeAuditLog(req, 'login_success', 'muvaffaqiyatli', user, 'Google hisobini bog‘lash orqali kirildi');
  res.json({ user: { id: user.id, name: user.name, login: user.login, role: user.role } });
});

const loginAttempts = new Map();
const totpSetupSessions = new Map();
const resetTokens = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

function getClientIp(req) {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function sanitizeAuditDetails(details) {
  let safeDetails = String(details || '')
    .replace(/(password|token|secret|client_secret|code|totp)[\s:=]+[^\s,;]+/gi, '$1=[maxfiy]')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[maxfiy]');
  if (/password|token|secret|client_secret|totp|backup/i.test(safeDetails)) {
    safeDetails = safeDetails
      .replace(/password/gi, 'parol')
      .replace(/token/gi, 'token')
      .replace(/client_secret/gi, 'maxfiy kalit');
  }
  return safeDetails.slice(0, 500);
}

function writeAuditLog(req, action, result, user, details = '') {
  const entries = readAuditLog();
  entries.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    userId: user?.id || null,
    login: user?.login || null,
    ip: getClientIp(req),
    action,
    result,
    details: sanitizeAuditDetails(details)
  });
  fs.writeFileSync(AUDIT_FILE, JSON.stringify(entries.slice(0, 2000), null, 2), 'utf8');
}

function attemptKey(req, login) {
  return `${getClientIp(req)}:${String(login || '').trim().toLowerCase()}`;
}

function canAttempt(req, login) {
  const key = attemptKey(req, login);
  const record = loginAttempts.get(key);
  if (!record) return { allowed: true };
  if (record.until > Date.now()) return { allowed: false, retryAfter: Math.ceil((record.until - Date.now()) / 1000) };
  if (record.until) loginAttempts.delete(key);
  return { allowed: true };
}

function recordFailedAttempt(req, login) {
  const key = attemptKey(req, login);
  const record = loginAttempts.get(key) || { count: 0, until: 0 };
  record.count += 1;
  if (record.count >= MAX_LOGIN_ATTEMPTS) record.until = Date.now() + LOCK_MS;
  loginAttempts.set(key, record);
  return record;
}

function clearAttempts(req, login) {
  loginAttempts.delete(attemptKey(req, login));
}

function normalizeLogin(login) {
  return String(login).trim().toLowerCase().replace(/^@/, '');
}

function sha256Text(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generateBackupCodes() {
  const codes = Array.from({ length: 10 }, () => {
    const rawCode = crypto.randomBytes(8).toString('hex').toUpperCase();
    return rawCode.match(/.{4}/g).join('-');
  });
  return { codes, hashes: codes.map(code => sha256Text(code.replace(/-/g, ''))) };
}

function consumeBackupCode(user, code) {
  const normalizedCode = String(code || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-F0-9]{16}$/.test(normalizedCode) || !Array.isArray(user.backupCodeHashes)) return false;

  const candidateHash = Buffer.from(sha256Text(normalizedCode), 'hex');
  let matchedIndex = -1;
  user.backupCodeHashes.forEach((hash, index) => {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/i.test(hash)) return;
    if (crypto.timingSafeEqual(candidateHash, Buffer.from(hash, 'hex'))) matchedIndex = index;
  });
  if (matchedIndex < 0) return false;
  user.backupCodeHashes.splice(matchedIndex, 1);
  return true;
}

app.post('/api/auth/2fa/setup', async (req, res) => {
  if (req.user.totpEnabled) return res.status(400).json({ error: 'TOTP allaqachon yoqilgan' });
  const secret = authenticator.generateSecret();
  const setupId = crypto.randomBytes(32).toString('hex');
  totpSetupSessions.set(setupId, { userId: req.user.id, secret, createdAt: Date.now(), purpose: 'setup' });
  setTimeout(() => totpSetupSessions.delete(setupId), 10 * 60 * 1000);

  const issuer = 'Taomix';
  const otpauth = authenticator.keyuri(req.user.login, issuer, secret);
  const qrDataUrl = await QRCode.toDataURL(otpauth);
  res.json({ setupId, qrDataUrl, secret });
});

app.post('/api/auth/2fa/verify', (req, res) => {
  const { setupId, code } = req.body;
  const setup = setupId && totpSetupSessions.get(setupId);
  if (!setup || setup.purpose !== 'setup' || setup.userId !== req.user.id || Date.now() - setup.createdAt > 10 * 60 * 1000) {
    return res.status(400).json({ error: '2FA sozlash sessiyasi noto‘g‘ri yoki muddati tugagan' });
  }
  const limit = canAttempt(req, req.user.login);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({ error: 'Juda ko‘p muvaffaqiyatsiz urinish. 15 daqiqadan keyin qayta urinib ko‘ring', retryAfter: limit.retryAfter });
  }
  if (!authenticator.check(String(code || '').replace(/\s/g, ''), setup.secret)) {
    recordFailedAttempt(req, req.user.login);
    return res.status(401).json({ error: 'TOTP kodi noto‘g‘ri' });
  }

  clearAttempts(req, req.user.login);
  const users = readUsers();
  const user = users.find(u => u.id === req.user.id);
  const backupCodes = generateBackupCodes();
  user.totpSecret = setup.secret;
  user.totpEnabled = true;
  user.backupCodeHashes = backupCodes.hashes;
  writeUsers(users);
  totpSetupSessions.delete(setupId);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, message: 'TOTP 2FA yoqildi', backupCodes: backupCodes.codes });
});

app.post('/api/auth/2fa/disable', async (req, res) => {
  const { password } = req.body;
  if (!password || !req.user.passwordHash || !(await bcrypt.compare(password, req.user.passwordHash))) {
    return res.status(401).json({ error: 'Parol noto‘g‘ri' });
  }
  const users = readUsers();
  const user = users.find(u => u.id === req.user.id);
  if (user) {
    delete user.totpSecret;
    delete user.totpEnabled;
    delete user.backupCodeHashes;
    writeUsers(users);
  }
  res.json({ ok: true, message: 'TOTP 2FA o‘chirildi' });
});

app.post('/api/auth/password/forgot', async (req, res) => {
  const login = normalizeLogin(req.body.login);
  const user = login ? readUsers().find(u => u.login === login) : null;

  if (user) {
    const rawToken = base64Url(crypto.randomBytes(32));
    resetTokens.set(sha256Text(rawToken), { userId: user.id, expiresAt: Date.now() + 15 * 60 * 1000 });

    const resetUrl = `${req.protocol}://${req.get('host')}/?reset_token=${encodeURIComponent(rawToken)}`;
    const smtpHost = process.env.SMTP_HOST;
    if (smtpHost && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      });
      transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: user.login,
        subject: 'Taomix — parolni tiklash',
        text: `Parolni tiklash havolasi: ${resetUrl}\nHavola 15 daqiqadan keyin amal qilmaydi.`
      }).catch(error => console.error('Parol tiklash xatini yuborishda xatolik:', error));
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, message: 'Agar hisob mavjud bo‘lsa, tiklash ko‘rsatmalari yuborildi' });
});

app.post('/api/auth/password/reset', async (req, res) => {
  const { token, password } = req.body;
  if (!token) return res.status(400).json({ error: 'Tiklash havolasi noto‘g‘ri yoki muddati tugagan' });
  if (!passwordPolicy(password)) return res.status(400).json({ error: passwordPolicyMessage });

  const record = resetTokens.get(sha256Text(token));
  resetTokens.delete(sha256Text(token));
  if (!record || record.expiresAt < Date.now()) return res.status(400).json({ error: 'Tiklash havolasi noto‘g‘ri yoki muddati tugagan' });

  const users = readUsers();
  const user = users.find(u => u.id === record.userId);
  if (!user) return res.status(400).json({ error: 'Foydalanuvchi topilmadi' });

  user.passwordHash = await bcrypt.hash(password, PASSWORD_HASH_COST);
  delete user.totpSecret;
  delete user.totpEnabled;
  delete user.backupCodeHashes;
  writeUsers(users);

  for (const [sessionId, session] of sessions.entries()) {
    if (session.userId === user.id) sessions.delete(sessionId);
  }

  res.json({ ok: true, message: 'Parol muvaffaqiyatli yangilandi' });
});

app.listen(PORT, () => {
  console.log(`Taomix serveri ishga tushdi: http://localhost:${PORT}`);
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    console.warn(
      'Google OAuth sozlanmagan. GOOGLE_CLIENT_ID va GOOGLE_CLIENT_SECRET ni .env faylida belgilang.'
    );
  }
});
