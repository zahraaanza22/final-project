
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import url from 'url';

dotenv.config();

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 4000;
const DB_FILE = process.env.DB_FILE || './data.sqlite';
const JWT_SECRET = process.env.JWT_SECRET || 'changeme';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || 'http://localhost:8080';

// open SQLite
let db;
async function getDb() {
  if (!db) {
    db = await open({ filename: DB_FILE, driver: sqlite3.Database });
  }
  return db;
}

async function initDb() {
  const sql = fs.readFileSync(path.join(__dirname, 'db_init.sql'), 'utf8');
  const dbi = await getDb();
  await dbi.exec(sql);
  console.log('DB initialized.');
}

// JWT middleware
function auth(requiredRole=null) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'No token' });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (requiredRole && payload.role !== requiredRole && payload.role !== 'admin') {
        return res.status(403).json({ error: 'Forbidden' });
      }
      req.user = payload;
      next();
    } catch (e) {
      return res.status(401).json({ error: 'Invalid token' });
    }
  };
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cors({ origin: ALLOW_ORIGIN, credentials: true }));

// health
app.get('/health', (_, res) => res.json({ ok: true }));

// auth routes
app.post('/api/auth/register', async (req, res) => {
  const { email, password, role } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email/password required' });
  const roleSafe = ['buyer','merchant','admin'].includes(role) ? role : 'buyer';
  const dbi = await getDb();
  const hash = bcrypt.hashSync(password, 10);
  try {
    const result = await dbi.run('INSERT INTO users(email,password_hash,role) VALUES(?,?,?)', [email, hash, roleSafe]);
    const id = result.lastID;
    const token = jwt.sign({ id, email, role: roleSafe }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token, user: { id, email, role: roleSafe } });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Email exists' });
    return res.status(500).json({ error: 'Register failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email/password required' });
  const dbi = await getDb();
  const user = await dbi.get('SELECT * FROM users WHERE email=?', [email]);
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
});

app.get('/api/me', auth(), async (req, res) => {
  res.json({ user: req.user });
});

// products CRUD
app.post('/api/products', auth('merchant'), async (req, res) => {
  const { name, description, image_url, model3d_url, nft_contract, token_id, price_wei } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const dbi = await getDb();
  const r = await dbi.run(
    `INSERT INTO products(owner_id,name,description,image_url,model3d_url,nft_contract,token_id,price_wei) 
     VALUES(?,?,?,?,?,?,?,?)`,
    [req.user.id, name, description||'', image_url||'', model3d_url||'', nft_contract||'', token_id||'', price_wei||'']
  );
  const id = r.lastID;
  const product = await dbi.get('SELECT * FROM products WHERE id=?', [id]);
  res.json(product);
});

app.get('/api/products', async (req, res) => {
  const dbi = await getDb();
  const list = await dbi.all('SELECT * FROM products ORDER BY created_at DESC');
  res.json(list);
});

app.get('/api/products/:id', async (req, res) => {
  const dbi = await getDb();
  const item = await dbi.get('SELECT * FROM products WHERE id=?', [req.params.id]);
  if (!item) return res.status(404).json({ error: 'Not found' });
  res.json(item);
});

app.put('/api/products/:id', auth(), async (req, res) => {
  const dbi = await getDb();
  const existing = await dbi.get('SELECT * FROM products WHERE id=?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.owner_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const fields = ['name','description','image_url','model3d_url','nft_contract','token_id','price_wei'];
  const updates = {};
  for (const f of fields) if (f in req.body) updates[f] = req.body[f];
  const set = Object.keys(updates).map(k => `${k}=?`).join(',');
  const vals = Object.values(updates);
  await dbi.run(`UPDATE products SET ${set} WHERE id=?`, [...vals, req.params.id]);
  const item = await dbi.get('SELECT * FROM products WHERE id=?', [req.params.id]);
  res.json(item);
});

app.delete('/api/products/:id', auth(), async (req, res) => {
  const dbi = await getDb();
  const existing = await dbi.get('SELECT * FROM products WHERE id=?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.owner_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  await dbi.run('DELETE FROM products WHERE id=?', [req.params.id]);
  res.json({ ok: true });
});

// Boot
const args = process.argv.slice(2);
if (args.includes('--initdb')) {
  initDb().then(() => process.exit(0));
} else {
  (async () => {
    await initDb();
    app.listen(PORT, () => console.log('API listening on', PORT));
  })();
}
