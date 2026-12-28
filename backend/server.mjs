import { createServer } from 'node:http'
import next from 'next'
import { createReceiver } from './lib/smtp.mjs'

const dev = process.argv.includes('--dev')
const host = process.env.BIND_HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3001)
const smtpPort = Number(process.env.SMTP_PORT || 2525)
const app = next({ dev, hostname: host, port })
await app.prepare()

const http = createServer(app.getRequestHandler())
const smtp = createReceiver()
smtp.on('error', error => {
  console.error('SMTP error', error.code || error.message)
  if (error.code === 'EADDRINUSE' || error.code === 'EACCES') process.exit(1)
})
smtp.listen(smtpPort, host, () => console.log('SMTP ready on port', smtpPort))
http.listen(port, host, () => console.log('API ready on port', port))

function shutdown() {
  http.close()
  smtp.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 15000).unref()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
