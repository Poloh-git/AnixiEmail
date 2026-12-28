import { getMessage } from '../../../../../../lib/inbox.mjs'
import { integer, LedgerError, ledgerInbox } from '../../../../../../lib/ledger.mjs'

export const config = { api: { responseLimit: false } }

export default ledgerInbox((req, res, mailbox) => {
  const message = getMessage(mailbox.id, integer(req.query.messageId))
  if (!message) throw new LedgerError(404, 'NOT_FOUND', 'Письмо не найдено')
  res.json(message)
})
