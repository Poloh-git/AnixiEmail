import { createServer } from 'node:http'
import next from 'next'
import { createReceiver } from './lib/smtp.mjs'
import { startDelivery } from './lib/delivery.mjs'

const dev = process.argv.includes('--dev')
const host = process.env.BIND_HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3001)
const smtpPort = Number(process.env.SMTP_PORT || 2525)
const app = next({ dev, hostname: host, port })
await app.prepare()

const http = createServer(app.getRequestHandler())
const smtp = createReceiver()
const stopDelivery = startDelivery()
smtp.on('error', error => {
  console.error('SMTP error', error.code || error.message)
  if (error.code === 'EADDRINUSE' || error.code === 'EACCES') process.exit(1)
})
smtp.listen(smtpPort, host, () => console.log('SMTP ready on port', smtpPort))
http.listen(port, host, () => console.log('API ready on port', port))

async function shutdown() {
  setTimeout(() => process.exit(1), 15000).unref()
  await Promise.all([
    stopDelivery(),
    new Promise(resolve => http.close(resolve)),
    new Promise(resolve => smtp.close(resolve))
  ])
  process.exit(0)
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
