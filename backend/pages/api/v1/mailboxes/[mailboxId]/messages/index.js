import { listMessages } from '../../../../../../lib/inbox.mjs'
import { integer, LedgerError, ledgerInbox } from '../../../../../../lib/ledger.mjs'

export default ledgerInbox((req, res, mailbox) => {
  const { after, before } = req.query
  if (after !== undefined && before !== undefined) {
    throw new LedgerError(400, 'INVALID_PARAMETER', 'Укажите один курсор, after или before')
  }

  const page = listMessages(mailbox.id, {
    limit: integer(req.query.limit ?? '30', 1, 100),
    after: after === undefined ? undefined : integer(after, 0),
    before: before === undefined ? undefined : integer(before)
  })
  res.json({ email: mailbox.email, ...page })
})
