import { database } from '../../../lib/db.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export const config = { api: { responseLimit: false } }

export default inboxRoute((req, res, user) => {
  const id = Number(req.query.id)
  if (!Number.isSafeInteger(id)) return res.status(404).end()
  const file = database().prepare(`
    SELECT name, content FROM files JOIN inbox USING (message_id)
    WHERE user_id = ? AND files.id = ?
  `).get(user.id, id)
  if (!file) return res.status(404).end()
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(file.name))
  res.end(file.content)
})
