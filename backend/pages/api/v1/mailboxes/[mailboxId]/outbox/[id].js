import { outgoingMessage } from '../../../../../../lib/outbox.mjs'
import { ledgerInbox } from '../../../../../../lib/ledger.mjs'

export default ledgerInbox(outgoingMessage)
