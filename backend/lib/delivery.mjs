import { createPublicKey, generateKeyPairSync } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ipaddr from 'ipaddr.js'
import nodemailer from 'nodemailer'
import { dataDir, database, domain } from './db.mjs'

const dns = new Resolver({ timeout: 5000, tries: 2 })
const relayHost = process.env.SMTP_RELAY_HOST?.trim()
const retryMinutes = [1, 5, 15, 60, 120, 240, 360, 600]

function signingKey() {
  const keyPath = join(dataDir, 'dkim.pem')
  if (!existsSync(keyPath)) {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' })
  }
  const privateKey = readFileSync(keyPath, 'utf8')
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  writeFileSync(join(dataDir, 'dkim.txt'), 'v=DKIM1; k=rsa; p=' + publicKey.toString('base64') + '\n')
  return { domainName: domain, keySelector: 'anixi', privateKey }
}

function permanent(message) {
  return Object.assign(new Error(message), { permanent: true, publicMessage: message })
}

async function exchanges(host) {
  let records
  try {
    records = await dns.resolveMx(host)
  } catch (error) {
    if (error.code === 'ENOTFOUND') throw permanent('Домен получателя не найден')
    if (error.code !== 'ENODATA') throw error
  }
  // An absent MX implies the domain itself. A null MX explicitly declines mail.
  if (!records?.length) return [host]
  const targets = records.sort((a, b) => a.priority - b.priority)
    .map(record => record.exchange).filter(name => name && name !== '.')
  if (!targets.length) throw permanent('Домен получателя не принимает почту')
  return targets
}

function publicAddress(value) {
  const ip = ipaddr.parse(value)
  if (ip.range() !== 'unicast') return false
  return ip.kind() === 'ipv4' || ip.match(ipaddr.parse('2000::'), 3)
}

async function transmit(target, mail, dkim) {
  const transport = nodemailer.createTransport({
    ...target,
    name: 'smtp.' + domain,
    requireTLS: true,
    connectionTimeout: 12000,
    greetingTimeout: 20000,
    socketTimeout: 60000,
    disableFileAccess: true,
    disableUrlAccess: true,
    dkim
  })
  const info = await transport.sendMail(mail)
  if (!info.accepted?.length) throw permanent('Сервер отклонил получателя')
}

async function deliverDirect(mail, dkim) {
  const targets = await exchanges(mail.to.split('@')[1])
  let lastError
  let attempts = 0
  for (const servername of targets.slice(0, 10)) {
    // Pin the checked public IP for the socket. Keep the MX name for TLS verification.
    const answers = await Promise.allSettled([dns.resolve4(servername), dns.resolve6(servername)])
    for (const answer of answers) {
      if (answer.status === 'rejected') {
        if (!['ENODATA', 'ENOTFOUND'].includes(answer.reason.code)) lastError = answer.reason
        continue
      }
      for (const host of answer.value.filter(publicAddress)) {
        try {
          return await transmit({ host, servername, port: 25, secure: false }, mail, dkim)
        } catch (error) {
          if (error.permanent || error.responseCode >= 500 || error.command === 'DATA') throw error
          lastError = error
          attempts++
          if (attempts >= 5) throw error
        }
      }
    }
  }
  throw lastError || permanent('Для почтового сервера не найден публичный адрес')
}

async function deliver(row, dkim) {
  const mail = {
    from: row.sender,
    to: row.recipient,
    envelope: { from: row.sender, to: [row.recipient] },
    subject: row.subject,
    text: row.body,
    date: new Date(row.created),
    messageId: '<' + row.message_id + '>'
  }

  const user = process.env.SMTP_RELAY_USER
  const pass = process.env.SMTP_RELAY_PASSWORD
  if (!relayHost && !user && !pass) return deliverDirect(mail, dkim)
  const port = Number(process.env.SMTP_RELAY_PORT || 587)
  if (!relayHost || !Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass)) {
    throw permanent('Проверьте параметры SMTP-провайдера')
  }
  return transmit({ host: relayHost, port, secure: port === 465, auth: user ? { user, pass } : undefined }, mail, dkim)
}

function failureMessage(error) {
  if (error.publicMessage) return error.publicMessage
  if (error.code === 'EAUTH') return 'Провайдер отклонил авторизацию SMTP'
  if (error.responseCode) return 'Почтовый сервер вернул код SMTP ' + error.responseCode
  if (error.code === 'ETLS') return 'Не удалось установить защищённое соединение'
  if (error.code === 'ETIMEDOUT') return 'Почтовый сервер не ответил вовремя'
  return 'Не удалось соединиться с почтовым сервером'
}

export function startDelivery() {
  const db = database()
  const dkim = signingKey()
  const claim = db.prepare(`
    UPDATE outbox SET status = 'sending', attempts = attempts + 1, error = NULL
    WHERE id = (
      SELECT id FROM outbox WHERE status = 'queued' AND next_try <= ? ORDER BY next_try, id LIMIT 1
    )
    RETURNING *, (SELECT email FROM users WHERE users.id = outbox.user_id) AS sender
  `)
  const finish = db.prepare('UPDATE outbox SET status = ?, sent = ?, error = ?, next_try = ? WHERE id = ?')
  // There is one delivery process per SQLite volume. Recover work interrupted by a restart.
  db.prepare("UPDATE outbox SET status = 'queued' WHERE status = 'sending'").run()
  let stopping = false
  let timer
  let current

  async function sendNext() {
    const row = claim.get(Date.now())
    if (!row) return false
    try {
      await deliver(row, dkim)
    } catch (error) {
      const delay = retryMinutes[row.attempts - 1]
      const retry = delay && !error.permanent && (error.responseCode ?? 0) < 500
      const next = retry ? Date.now() + delay * 60000 : 0
      finish.run(retry ? 'queued' : 'failed', null, failureMessage(error), next, row.id)
      console.warn('Outgoing mail', row.id, retry ? 'deferred' : 'failed', error.code, error.responseCode)
      return true
    }
    finish.run('sent', Date.now(), null, 0, row.id)
    return true
  }

  function tick() {
    current = sendNext().catch(error => {
      console.error('Outbox storage failure', error.code)
      process.exit(1)
    }).then(busy => {
      if (!stopping) timer = setTimeout(tick, busy ? 0 : 1000)
    })
  }
  tick()
  return () => {
    stopping = true
    clearTimeout(timer)
    return current
  }
}
