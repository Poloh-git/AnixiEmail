import { database } from '../../../../lib/db.mjs'
import { createMailboxes, integer, LedgerError, ledgerRoute } from '../../../../lib/ledger.mjs'

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } }

export default ledgerRoute({
  async POST(req, res) {
    const [mailbox] = await createMailboxes([req.body])
    res.status(201).json(mailbox)
  },

  GET(req, res) {
    const after = integer(req.query.after ?? '0', 0)
    const limit = integer(req.query.limit ?? '30', 1, 100)
    const { email } = req.query
    if (email !== undefined && (typeof email !== 'string' || !email.trim())) {
      throw new LedgerError(400, 'INVALID_PARAMETER', 'Проверьте параметр email')
    }
    const filter = email?.trim().toLowerCase() ?? null
    const rows = database().prepare(`
      SELECT users.id, email FROM ledger_mailboxes JOIN users ON users.id = user_id
      WHERE user_id > ? AND (? IS NULL OR email = ?)
      ORDER BY user_id ASC LIMIT ?
    `).all(after, filter, filter, limit + 1)
    res.json({ mailboxes: rows.slice(0, limit), more: rows.length > limit })
  }
})
