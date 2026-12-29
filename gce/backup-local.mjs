import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, readdirSync, unlinkSync, chmodSync } from 'node:fs'
import { join } from 'node:path'

const src = process.env.SRC_DB || '/var/lib/opencielo/opencielo.sqlite'
const dir = process.env.BACKUP_DIR || '/var/backups/opencielo'
const keep = Math.max(1, Number(process.env.BACKUP_KEEP || 7))

mkdirSync(dir, { recursive: true, mode: 0o700 })
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + 'Z'
const dest = join(dir, `opencielo-${stamp}.sqlite`)

const db = new DatabaseSync(src, { readOnly: true })
try {
  await backup(db, dest)
} finally {
  db.close()
}
chmodSync(dest, 0o600)

const verify = new DatabaseSync(dest, { readOnly: true })
try {
  const res = verify.prepare('PRAGMA quick_check').get()
  if (res.quick_check !== 'ok') throw Error('Backup integrity check failed: ' + res.quick_check)
  const w = verify.prepare('SELECT count(*) c FROM wallets').get().c
  const e = verify.prepare('SELECT count(*) c FROM events').get().c
  console.log(`opencielo-backup ok: ${dest} (wallets=${w}, events=${e})`)
} finally {
  verify.close()
}

const files = readdirSync(dir)
  .filter((f) => /^opencielo-.*\.sqlite$/.test(f))
  .sort()
while (files.length > keep) {
  const old = files.shift()
  unlinkSync(join(dir, old))
}
