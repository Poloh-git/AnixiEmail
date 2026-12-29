import { randomUUID } from 'node:crypto'
import { domainToASCII } from 'node:url'
import isEmail from 'validator/lib/isEmail.js'
import { database, deliverToInbox, domain, transaction } from './db.mjs'

const summary = 'id, recipient AS "to", subject, created, sent, status, error'

function address(value) {
  if (typeof value !== 'string' || value.length > 320 || /[\r\n\0]/.test(value)) return null
  const email = value.trim()
  const parts = email.split('@')
  if (parts.length !== 2 || /[\s<>";,\\/:?#%\[\]]/.test(parts[1])) return null
  const host = domainToASCII(parts[1])
  const local = host === domain ? parts[0].toLowerCase() : parts[0]
  if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return null
  const normalized = local + '@' + host
  return isEmail(normalized, { allow_utf8_local_part: false }) ? normalized : null
}

function invalid(error) {
  return { status: 400, data: { code: 'INVALID_MESSAGE', error } }
}

function enqueue(user, input) {
  const to = address(input?.to)
  if (!to) return invalid('Укажите один почтовый адрес получателя')
  if ('from' in input || 'sender' in input) return invalid('Отправитель определяется по ящику')
  const { subject = '', body, requestId = randomUUID() } = input
  if (typeof subject !== 'string' || subject.length > 250 || /[\r\n\0]/.test(subject)) {
    return invalid('Тема должна занимать одну строку до 250 символов')
  }
  if (typeof body !== 'string' || !body.trim() || body.length > 100000 || body.includes('\0')) {
    return invalid('Введите текст письма до 100 000 символов')
  }
  if (typeof requestId !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(requestId)) {
    return invalid('Некорректный requestId')
  }

  return transaction(db => {
    const existing = db.prepare(`SELECT ${summary}, body FROM outbox WHERE user_id = ? AND request_id = ?`)
      .get(user.id, requestId)
    if (existing) {
      if (existing.to !== to || existing.subject !== subject || existing.body !== body) {
        return { status: 409, data: { code: 'REQUEST_CONFLICT', error: 'Этот requestId уже использован для другого письма' } }
      }
      delete existing.body
      return { status: 200, data: existing }
    }

    const now = Date.now()
    const recent = db.prepare('SELECT count(*) AS total FROM outbox WHERE user_id = ? AND created > ?')
      .get(user.id, now - 60000)
    if (recent.total >= 30) {
      return { status: 429, data: { code: 'SEND_LIMIT', error: 'Достигнут лимит отправки. Повторите через минуту.' } }
    }

    const local = to.endsWith('@' + domain)
    if (local) {
      const recipient = db.prepare('SELECT id FROM users WHERE email = ?').get(to)
      if (!recipient) return invalid('Такого ящика в AnixiEmail нет')
      deliverToInbox(db, [recipient.id], user.email, subject, body)
    }

    const message = db.prepare(`
      INSERT INTO outbox (user_id, request_id, message_id, recipient, subject, body, created, sent, status, next_try)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${summary}
    `).get(user.id, requestId, randomUUID() + '@' + domain, to, subject, body, now,
      local ? now : null, local ? 'sent' : 'queued', now)
    return { status: local ? 201 : 202, data: message }
  })
}

export function outbox(req, res, user) {
  if (req.method === 'POST') {
    if (req.headers['x-anixi-account'] && req.headers['x-anixi-account'] !== user.email) {
      return res.status(409).json({ code: 'ACCOUNT_CHANGED', error: 'Аккаунт изменился. Обновите страницу.' })
    }
    const { status, data } = enqueue(user, req.body)
    return res.status(status).json(data)
  }
  const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(before) || before <= 0) {
    return res.status(400).json({ code: 'INVALID_PARAMETER', error: 'Проверьте курсор before' })
  }
  const rows = database().prepare(`
    SELECT ${summary}, substr(body, 1, 150) AS preview FROM outbox
    WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT 31
  `).all(user.id, before)
  res.json({ email: user.email, messages: rows.slice(0, 30), more: rows.length > 30 })
}

export function outgoingMessage(req, res, user) {
  const id = Number(req.query.id)
  const message = Number.isSafeInteger(id) && database().prepare(`
    SELECT ${summary}, body FROM outbox WHERE user_id = ? AND id = ?
  `).get(user.id, id)
  if (!message) return res.status(404).json({ code: 'NOT_FOUND', error: 'Письмо не найдено' })
  res.json(message)
}
