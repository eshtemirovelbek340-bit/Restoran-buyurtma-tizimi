const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = process.env.PORT || 5500;
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]', 'utf8');

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(__dirname, { index: 'index.html' }));

const sessions = new Map();
const readUsers = () => JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
const writeUsers = users => fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
const cookieName = 'taomix_session';

function readCookie(req) {
  const header = req.headers.cookie || '';
  const pair = header.split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='));
  return pair ? decodeURIComponent(pair.slice(cookieName.length + 1)) : null;
}

function setSession(req, res, user) {
  const id = crypto.randomBytes(32).toString('hex');
  sessions.set(id, { userId: user.id, role: user.role, createdAt: Date.now() });
  res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(id)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}

function currentUser(req) {
  const id = readCookie(req);
  const session = id && sessions.get(id);
  if (!session) return null;
  return readUsers().find(u => u.id === session.userId) || null;
}

function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });
  req.user = user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Bu amal uchun huquqingiz yo‘q' });
    next();
  };
}

const passwordPolicy = password => typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, login, password } = req.body;
    if (!name || !login || !password) return res.status(400).json({ error: 'Barcha maydonlarni to‘ldiring' });
    if (!passwordPolicy(password)) return res.status(400).json({ error: 'Parol kamida 8 belgidan, harf va raqamdan iborat bo‘lsin' });

    const users = readUsers();
    const normalizedLogin = String(login).trim().toLower().replace(/^@/, '');
    if (users.some(u => u.login === normalizedLogin)) return res.status(409).json({ error: 'Bu login band' });

    const passwordHash = await bcrypt.hash(password, 12);
    const user = { id: crypto.randomUUID(), name: String(name).trim(), login: normalizedLogin, passwordHash, role: 'mijoz', createdAt: new Date().toISOString() };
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
  if (!login || !password) return res.status(400).json({ error: 'Login va parolni kiriting' });
  const normalizedLogin = String(login).trim().toLower().replace(/^@/, '');
  const user = readUsers().find(u => u.login === normalizedLogin);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'Login yoki parol noto‘g‘ri' });
  setSession(req, res, user);
  res.json({ user: { id: user.id, name: user.name, login: user.login, role: user.role } });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: { id: req.user.id, name: req.user.name, login: req.user.login, role: req.user.role } });
});

app.post('/api/auth/logout', (req, res) => {
  const id = readCookie(req);
  if (id) sessions.delete(id);
  res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`Taomix serveri ishga tushdi: http://localhost:${PORT}`));
