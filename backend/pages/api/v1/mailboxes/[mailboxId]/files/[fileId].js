import { getFile, sendFile } from '../../../../../../lib/inbox.mjs'
import { integer, LedgerError, ledgerInbox } from '../../../../../../lib/ledger.mjs'

export const config = { api: { responseLimit: false } }

export default ledgerInbox((req, res, mailbox) => {
  const file = getFile(mailbox.id, integer(req.query.fileId))
  if (!file) throw new LedgerError(404, 'NOT_FOUND', 'Вложение не найдено')
  sendFile(res, file)
})
