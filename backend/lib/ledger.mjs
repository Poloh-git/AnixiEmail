import { randomBytes } from 'node:crypto'
import { hashPassword, insertUser, matchesSecret, parseAccount } from './accounts.mjs'
import { database, transaction } from './db.mjs'

export class LedgerError extends Error {
  constructor(status, code, message, index) {
    super(message)
    this.status = status
    this.code = code
    this.index = index
  }
}

export function ledgerRoute(handlers) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    const token = process.env.LEDGER_API_TOKEN?.trim()
    if (!token || token === process.env.REGISTRATION_CODE?.trim()) {
      return res.status(503).json({ code: 'API_DISABLED', error: 'API Ledger отключён' })
    }
    const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')
    if (!matchesSecret(match?.[1], token)) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      return res.status(401).json({ code: 'UNAUTHORIZED', error: 'Нужен токен Ledger' })
    }

    const handler = handlers[req.method]
    if (!handler) {
      res.setHeader('Allow', Object.keys(handlers).join(', '))
      return res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Неподдерживаемый метод' })
    }
    if (req.method === 'POST' && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
      return res.status(415).json({ code: 'JSON_REQUIRED', error: 'Укажите Content-Type application/json' })
    }

    try {
      await handler(req, res)
    } catch (error) {
      if (error instanceof LedgerError) {
        const { status, code, index, message } = error
        return res.status(status).json({ code, error: message, index })
      }
      console.error('Ledger API error', error.code || error.name)
      res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Ошибка сервера' })
    }
  }
}

export function integer(value, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const num = Number(value)
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(num) || num < min || num > max) {
    throw new LedgerError(400, 'INVALID_PARAMETER', 'Проверьте ID и параметры страницы')
  }
  return num
}

export function ledgerInbox(handler, methods = ['GET']) {
  function withMailbox(req, res) {
    const id = integer(req.query.mailboxId)
    const mailbox = database().prepare(`
      SELECT users.id, email FROM users JOIN ledger_mailboxes ON users.id = user_id
      WHERE user_id = ?
    `).get(id)
    if (!mailbox) throw new LedgerError(404, 'NOT_FOUND', 'Ящик не найден')
    return handler(req, res, mailbox)
  }
  return ledgerRoute(Object.fromEntries(methods.map(method => [method, withMailbox])))
}

export async function createMailboxes(entries) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 50) {
    throw new LedgerError(400, 'INVALID_BATCH', 'Передайте от 1 до 50 ящиков')
  }
  const names = new Set()
  const accounts = entries.map((entry, index) => {
    const generated = entry?.password === undefined
    const password = generated ? randomBytes(24).toString('base64url') : entry.password
    const { email, error } = parseAccount(entry?.name, password)
    if (error) throw new LedgerError(400, 'INVALID_MAILBOX', error, index)
    if (names.has(email)) throw new LedgerError(400, 'DUPLICATE_NAME', 'Повтор адреса в списке', index)
    names.add(email)
    return { email, password, generated }
  })

  // Keep the scrypt work queue short so normal logins can run alongside a batch.
  const credentials = []
  for (let i = 0; i < accounts.length; i += 2) {
    const pair = accounts.slice(i, i + 2)
    credentials.push(...await Promise.all(pair.map(account => hashPassword(account.password))))
  }

  return transaction(db => {
    const link = db.prepare('INSERT INTO ledger_mailboxes (user_id) VALUES (?)')
    return accounts.map(({ email, password, generated }, index) => {
      const id = insertUser(email, credentials[index])
      if (!id) throw new LedgerError(409, 'EMAIL_TAKEN', 'Это имя уже занято', index)
      link.run(id)
      return generated ? { id, email, password } : { id, email }
    })
  })
}
