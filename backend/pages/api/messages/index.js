import { database } from '../../../lib/db.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export default inboxRoute((req, res, user) => {
  const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(before) || before <= 0) return res.status(400).end()

  const rows = database().prepare(`
    SELECT id, sender, subject, received, opened, substr(body, 1, 150) AS preview
    FROM inbox JOIN messages ON messages.id = inbox.message_id
    WHERE user_id = ? AND message_id < ?
    ORDER BY message_id DESC LIMIT 31
  `).all(user.id, before)

  res.json({ messages: rows.slice(0, 30), more: rows.length > 30, email: user.email })
})
