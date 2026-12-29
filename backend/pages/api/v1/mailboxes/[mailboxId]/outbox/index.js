import { outbox } from '../../../../../../lib/outbox.mjs'
import { ledgerInbox } from '../../../../../../lib/ledger.mjs'

export default ledgerInbox(outbox, ['GET', 'POST'])
