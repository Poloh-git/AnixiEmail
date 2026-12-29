import { createHash, randomBytes } from 'node:crypto'
import { database } from './db.mjs'

const lifetime = 30 * 24 * 60 * 60

function digest(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function currentUser(req) {
  const token = req.cookies.anixi
  if (!token) return null
  return database().prepare(`
    SELECT users.id, users.email FROM sessions JOIN users ON sessions.user_id = users.id
    WHERE sessions.token = ? AND sessions.expires > ?
  `).get(digest(token), Date.now())
}

export function setSession(req, res, userId) {
  const db = database()
  const token = userId ? randomBytes(32).toString('hex') : ''
  const previous = req.cookies.anixi
  if (previous) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(previous))
  if (userId) {
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
    db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)')
      .run(digest(token), userId, Date.now() + lifetime * 1000)
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host)
  res.setHeader('Set-Cookie',
    `anixi=${token}; Path=/; Max-Age=${userId ? lifetime : 0}; HttpOnly; SameSite=Lax${local ? '' : '; Secure'}`)
}

export function inboxRoute(handler, methods = ['GET']) {
  return (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (!methods.includes(req.method)) return res.status(405).end()
    if (req.method === 'POST' && (req.headers['x-anixi'] !== '1' || !req.headers['content-type']?.startsWith('application/json'))) {
      return res.status(403).end()
    }
    const user = currentUser(req)
    if (!user) return res.status(401).json({ error: 'Войдите в почту' })
    return handler(req, res, user)
  }
}
