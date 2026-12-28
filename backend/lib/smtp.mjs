import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SMTPServer } from 'smtp-server'
import { simpleParser } from 'mailparser'
import { database, dataDir, hostname, storeMessage } from './db.mjs'

const sizeLimit = 15 * 1024 * 1024

function certificates() {
  const cert = 'certs/fullchain.pem'
  const key = 'certs/privkey.pem'
  if (existsSync(cert) || existsSync(key)) {
    return { cert: readFileSync(cert), key: readFileSync(key) }
  }

  const localKey = join(dataDir, 'smtp.key')
  const localCert = join(dataDir, 'smtp.crt')
  console.info('Using a self-signed STARTTLS certificate for', hostname)
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-days', '365', '-subj', '/CN=' + hostname,
    '-addext', 'subjectAltName=DNS:' + hostname, '-keyout', localKey, '-out', localCert
  ], { stdio: 'ignore' })
  return { cert: readFileSync(localCert), key: readFileSync(localKey) }
}

function smtpError(responseCode, message) {
  return Object.assign(new Error(message), { responseCode })
}

async function receive(stream, session) {
  const chunks = []
  for await (const chunk of stream) {
    if (!stream.sizeExceeded) chunks.push(chunk)
  }
  if (stream.sizeExceeded) throw smtpError(552, 'Message too large')

  const recipients = new Set(session.envelope.rcptTo.map(recipient => recipient.userId))
  const mail = await simpleParser(Buffer.concat(chunks), {
    skipImageLinks: true,
    skipTextToHtml: true,
    maxHtmlLengthToParse: sizeLimit
  })
  storeMessage(recipients, mail, session.envelope.mailFrom.address)
}

export function createReceiver() {
  const findUser = database().prepare('SELECT id FROM users WHERE email = ?')
  return new SMTPServer({
    name: hostname,
    ...certificates(),
    disabledCommands: ['AUTH'],
    authOptional: true,
    disableReverseLookup: true,
    size: sizeLimit,
    rejectOversized: true,
    maxClients: 20,
    maxRecipients: 100,
    socketTimeout: 120000,

    onRcptTo(recipient, session, done) {
      try {
        const user = findUser.get(recipient.address.toLowerCase())
        if (!user) return done(smtpError(550, 'Mailbox unavailable'))
        recipient.userId = user.id
        done()
      } catch (error) {
        console.error('Recipient lookup failed', error.code)
        done(smtpError(451, 'Temporary lookup failure'))
      }
    },

    onData(stream, session, done) {
      receive(stream, session).then(
        () => done(null, 'Delivered'),
        error => {
          if (error.responseCode === 552) return done(error)
          console.error('Delivery failed', error.code || error.name)
          done(smtpError(451, 'Temporary delivery failure'))
        }
      )
    }
  })
}
