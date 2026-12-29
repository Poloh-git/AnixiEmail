import { outgoingMessage } from '../../../lib/outbox.mjs'
import { inboxRoute } from '../../../lib/session.mjs'

export default inboxRoute(outgoingMessage)
