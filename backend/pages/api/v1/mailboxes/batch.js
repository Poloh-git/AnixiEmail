import { createMailboxes, ledgerRoute } from '../../../../lib/ledger.mjs'

export const config = { api: { bodyParser: { sizeLimit: '128kb' } } }

export default ledgerRoute({
  async POST(req, res) {
    const mailboxes = await createMailboxes(req.body?.mailboxes)
    res.status(201).json({ mailboxes })
  }
})
