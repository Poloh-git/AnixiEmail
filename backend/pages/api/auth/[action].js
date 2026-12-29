import { database, domain, transaction } from '../../../lib/db.mjs'
import { hashPassword, insertUser, matchesSecret, parseAccount } from '../../../lib/accounts.mjs'
import { currentUser, setSession } from '../../../lib/session.mjs'

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default async function auth(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  const { action } = req.query
  if (action === 'session' && req.method === 'GET') {
    return res.json({
      domain,
      email: currentUser(req)?.email || null,
      registrationOpen: Boolean(process.env.REGISTRATION_CODE?.trim())
    })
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

  const { name, password, code } = req.body || {}
  if (action === 'register') {
    const expected = process.env.REGISTRATION_CODE?.trim()
    if (!expected) return res.status(403).json({ error: 'Регистрация сейчас закрыта' })
    if (!matchesSecret(code, expected)) {
      return res.status(403).json({ error: 'Неверный код приглашения' })
    }
  }

  const { email, error } = parseAccount(name, password)
  if (error) return res.status(400).json({ error })

  if (action === 'register') {
    const credentials = await hashPassword(password)
    const created = transaction(() => {
      const id = insertUser(email, credentials)
      if (id) setSession(req, res, id)
      return id
    })
    if (!created) return res.status(409).json({ error: 'Это имя уже занято. Выберите другое.' })
    return res.status(201).json({ email })
  }

  const user = database().prepare('SELECT * FROM users WHERE email = ?').get(email)
  const { hash } = await hashPassword(password, user?.salt)
  if (!user || !matchesSecret(hash, user.hash)) {
    return res.status(401).json({ error: 'Неверное имя ящика или пароль' })
  }
  setSession(req, res, user.id)
  return res.json({ email })
}
