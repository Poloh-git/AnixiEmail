import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { database, domain } from '../../../lib/db.mjs'
import { currentUser, setSession } from '../../../lib/session.mjs'

const deriveKey = promisify(scrypt)
const usernamePattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default async function auth(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const { action } = req.query
  if (action === 'session' && req.method === 'GET') {
    return res.json({ domain, email: currentUser(req)?.email || null })
  }
  if (req.method !== 'POST') return res.status(405).end()
  if (req.headers['x-anixi'] !== '1' || !req.headers['content-type']?.startsWith('application/json')) {
    return res.status(403).end()
  }

  if (action === 'logout') {
    setSession(req, res, null)
    return res.status(204).end()
  }
  if (action !== 'register' && action !== 'login') return res.status(404).end()

  const { name, password } = req.body || {}
  if (typeof name !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Введите имя ящика и пароль' })
  }
  const local = name.trim().toLowerCase()
  if (local.length > 64 || !usernamePattern.test(local)) {
    return res.status(400).json({ error: 'Используйте латинские буквы и цифры. Между ними допустимы точка, дефис и подчёркивание.' })
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Пароль должен содержать от 8 до 128 символов' })
  }

  const email = local + '@' + domain
  const db = database()
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  const salt = user?.salt ?? randomBytes(16).toString('hex')
  const hash = await deriveKey(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })

  if (action === 'register') {
    const result = db.prepare(`
      INSERT INTO users (email, salt, hash) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING
    `).run(email, salt, hash.toString('hex'))
    if (!result.changes) return res.status(409).json({ error: 'Это имя уже занято. Выберите другое.' })
    setSession(req, res, result.lastInsertRowid)
    return res.status(201).json({ email })
  }

  if (!user || !timingSafeEqual(hash, Buffer.from(user.hash, 'hex'))) {
    return res.status(401).json({ error: 'Неверное имя ящика или пароль' })
  }
  setSession(req, res, user.id)
  return res.json({ email })
}
