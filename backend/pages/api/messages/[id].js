import { database } from '../../../lib/db.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export const config = { api: { responseLimit: false } }

export default inboxRoute((req, res, user) => {
  const id = Number(req.query.id)
  if (!Number.isSafeInteger(id)) return res.status(404).end()
  const db = database()
  const message = db.prepare(`
    SELECT id, sender, subject, received, body FROM messages
    JOIN inbox ON messages.id = inbox.message_id WHERE user_id = ? AND message_id = ?
  `).get(user.id, id)
  if (!message) return res.status(404).end()

  db.prepare('UPDATE inbox SET opened = 1 WHERE user_id = ? AND message_id = ?').run(user.id, id)
  message.files = db.prepare('SELECT id, name, length(content) AS size FROM files WHERE message_id = ?').all(id)
  res.json(message)
})
