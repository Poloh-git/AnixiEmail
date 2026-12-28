import { getFile, sendFile } from '../../../lib/inbox.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export const config = { api: { responseLimit: false } }

export default inboxRoute((req, res, user) => {
  const id = Number(req.query.id)
  if (!Number.isSafeInteger(id)) return res.status(404).end()
  const file = getFile(user.id, id)
  if (!file) return res.status(404).end()
  sendFile(res, file)
})
