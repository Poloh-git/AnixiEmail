import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { database, domain } from './db.mjs'

const deriveKey = promisify(scrypt)
const usernamePattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/

export function matchesSecret(input, secret) {
  if (!secret || typeof input !== 'string') return false
  const digest = value => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(input), digest(secret))
}

export function parseAccount(name, password) {
  if (typeof name !== 'string' || typeof password !== 'string') {
    return { error: 'Введите имя ящика и пароль' }
  }
  const local = name.trim().toLowerCase()
  if (local.length > 64 || !usernamePattern.test(local)) {
    return { error: 'Используйте до 64 латинских букв и цифр. Между ними допустимы точка, дефис и подчёркивание.' }
  }
  if (password.length < 8 || password.length > 128) {
    return { error: 'Пароль должен содержать от 8 до 128 символов' }
  }
  return { email: local + '@' + domain, password }
}

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = await deriveKey(password, salt, 64, {
    N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024
  })
  return { salt, hash: hash.toString('hex') }
}

export function insertUser(email, { salt, hash }) {
  const result = database().prepare(`
    INSERT INTO users (email, salt, hash) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING
  `).run(email, salt, hash)
  return result.changes ? result.lastInsertRowid : null
}
