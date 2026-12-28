import { listMessages } from '../../../lib/inbox.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export default inboxRoute((req, res, user) => {
  const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER)
  if (!Number.isSafeInteger(before) || before <= 0) return res.status(400).end()
  res.json({ ...listMessages(user.id, { before, limit: 30 }), email: user.email })
})
