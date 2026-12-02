require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { createRemoteJWKSet, jwtVerify } = require('jose');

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

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/api/auth/google/callback`;
const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const oauthTransactions = new Map();

function base64Url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest();
}

app.get('/api/auth/google', (req, res) => {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return res.status(503).send('Google OAuth sozlanmagan. GOOGLE_CLIENT_ID va GOOGLE_CLIENT_SECRET ni belgilang.');
  }

  const state = base64Url(crypto.randomBytes(32));
  const nonce = base64Url(crypto.randomBytes(32));
  const codeVerifier = base64Url(crypto.randomBytes(64));
  const codeChallenge = base64Url(sha256(codeVerifier));

  oauthTransactions.set(state, { nonce, codeVerifier, createdAt: Date.now() });
  setTimeout(() => oauthTransactions.delete(state), 10 * 60 * 1000);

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
    if (error) throw new Error(`Google xatosi: ${error}`);
    if (!code || !state) throw new Error('OAuth javobida code yoki state yo‘q');

    const transaction = oauthTransactions.get(String(state));
    oauthTransactions.delete(String(state));
    if (!transaction) throw new Error('OAuth state noto‘g‘ri yoki muddati tugagan');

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
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: GOOGLE_CLIENT_ID
    });

    if (payload.nonce !== transaction.nonce) throw new Error('OAuth nonce tekshiruvi bajarilmadi');
    if (payload.email_verified !== true) throw new Error('Google email tasdiqlanmagan');
    if (!payload.sub || !payload.email) throw new Error('Google foydalanuvchi identifikatori olinmadi');

    const users = readUsers();
    let user = users.find(u => u.googleSub === payload.sub);
    if (!user) {
      user = users.find(u => u.login === String(payload.email).toLower().replace(/^@/, ''));
    }

    const login = String(payload.email).trim().toLower().replace(/^@/, '');
    if (!user) {
      user = {
        id: crypto.randomUUID(),
        name: String(payload.name || payload.email).trim(),
        login,
        googleSub: payload.sub,
        role: 'mijoz',
        createdAt: new Date().toISOString()
      };
      users.push(user);
    } else if (!user.googleSub) {
      user.googleSub = payload.sub;
    }

    writeUsers(users);
    setSession(req, res, user);
    res.redirect('/');
  } catch (error) {
    res.redirect(`/?auth_error=${encodeURIComponent(error.message)}`);
  }
});

app.listen(PORT, () => console.log(`Taomix serveri ishga tushdi: http://localhost:${PORT}`));
