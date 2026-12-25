import { DatabaseSync, backup } from 'node:sqlite'
import { resolve } from 'node:path'
import { mkdirSync, existsSync } from 'node:fs'
const source = resolve(process.env.DATA_DIR || 'data', 'opencielo.sqlite')
const dest = resolve('private-backups', 'opencielo-' + Date.now() + '.sqlite')
mkdirSync('private-backups', { recursive: true, mode: 0o700 })
if (existsSync(dest)) throw Error('备份已存在')
const db = new DatabaseSync(source, { readOnly: true })
await backup(db, dest)
db.close()
const copy = new DatabaseSync(dest, { readOnly: true })
if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('数据校验失败')
console.log('已校验备份，含私有数据，请勿提交到仓库。', dest)
copy.close()
