import { database } from '../../../lib/db.mjs'
import { getMessage } from '../../../lib/inbox.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export const config = { api: { responseLimit: false } }

export default inboxRoute((req, res, user) => {
  const id = Number(req.query.id)
  if (!Number.isSafeInteger(id)) return res.status(404).end()
  const message = getMessage(user.id, id)
  if (!message) return res.status(404).end()
  database().prepare('UPDATE inbox SET opened = 1 WHERE user_id = ? AND message_id = ?').run(user.id, id)
  res.json(message)
})
