import { database } from './db.mjs'

export function listMessages(userId, { before, after, limit }) {
  // Consumers polling for new messages must walk forward to avoid skipping a page.
  const forward = after !== undefined
  const rows = database().prepare(`
    SELECT id, sender, subject, received, opened, substr(body, 1, 150) AS preview
    FROM inbox JOIN messages ON messages.id = inbox.message_id
    WHERE user_id = ? AND message_id ${forward ? '>' : '<'} ?
    ORDER BY message_id ${forward ? 'ASC' : 'DESC'} LIMIT ?
  `).all(userId, after ?? before ?? Number.MAX_SAFE_INTEGER, limit + 1)

  return { messages: rows.slice(0, limit), more: rows.length > limit }
}

export function getMessage(userId, id) {
  const db = database()
  const message = db.prepare(`
    SELECT id, sender, subject, received, body FROM messages
    JOIN inbox ON messages.id = inbox.message_id WHERE user_id = ? AND message_id = ?
  `).get(userId, id)
  if (!message) return null
  message.files = db.prepare('SELECT id, name, length(content) AS size FROM files WHERE message_id = ?').all(id)
  return message
}

export function getFile(userId, id) {
  return database().prepare(`
    SELECT name, content FROM files JOIN inbox USING (message_id)
    WHERE user_id = ? AND files.id = ?
  `).get(userId, id)
}

export function sendFile(res, file) {
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(file.name))
  res.end(file.content)
}
