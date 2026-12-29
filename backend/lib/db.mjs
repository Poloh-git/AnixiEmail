import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const domain = (process.env.MAIL_DOMAIN || 'anixi.lol').toLowerCase()
export const hostname = process.env.SMTP_HOSTNAME || 'mail.' + domain
export const dataDir = process.env.DATA_DIR || './data'

let connection

export function database() {
  if (connection) return connection

  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dataDir, 'mail.sqlite'))
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL,
      hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ledger_mailboxes (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY,
      sender TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      received INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inbox (
      user_id INTEGER NOT NULL REFERENCES users(id),
      message_id INTEGER NOT NULL REFERENCES messages(id),
      opened INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, message_id)
    );
    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY,
      message_id INTEGER NOT NULL REFERENCES messages(id),
      name TEXT NOT NULL,
      content BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS files_by_message ON files(message_id);
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      request_id TEXT NOT NULL,
      message_id TEXT NOT NULL UNIQUE,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      created INTEGER NOT NULL,
      sent INTEGER,
      status TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
      error TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_try INTEGER NOT NULL,
      UNIQUE (user_id, request_id)
    );
    CREATE INDEX IF NOT EXISTS outbox_owner ON outbox(user_id, id);
    CREATE INDEX IF NOT EXISTS outbox_rate ON outbox(user_id, created);
    CREATE INDEX IF NOT EXISTS outbox_queue ON outbox(status, next_try);
  `)
  connection = db
  return db
}

// Run synchronous SQLite work only. Do all asynchronous preparation before BEGIN.
export function transaction(work) {
  const db = database()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function deliverToInbox(db, recipients, sender, subject, body) {
  const message = db.prepare(`
    INSERT INTO messages (sender, subject, body, received) VALUES (?, ?, ?, ?)
  `).run(sender, subject?.trim() || 'Без темы', body, Date.now())
  const deliver = db.prepare('INSERT INTO inbox (user_id, message_id) VALUES (?, ?)')
  for (const id of recipients) deliver.run(id, message.lastInsertRowid)
  return message.lastInsertRowid
}

export function storeMessage(recipients, mail, envelopeFrom) {
  const sender = mail.from?.text || envelopeFrom || 'Неизвестный отправитель'
  transaction(db => {
    const id = deliverToInbox(db, recipients, sender, mail.subject, mail.text || mail.html || '')
    const attach = db.prepare('INSERT INTO files (message_id, name, content) VALUES (?, ?, ?)')
    for (const file of mail.attachments) {
      const name = (file.filename || 'Вложение').replace(/[\\/\x00-\x1f\x7f]/g, '_')
      attach.run(id, name, file.content)
    }
  })
}
