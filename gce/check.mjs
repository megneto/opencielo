import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { valid } from '../src/keys.js'

const env = process.env
if (
  !/^[a-f0-9]{48}$/.test(env.TEAM_PASSWORD || '') ||
  !['ALCHEMY_API_KEY', 'HELIUS_API_KEY'].every((k) => valid(k, env[k] || '')) ||
  env.TG_BOT_TOKEN || env.TG_CHAT_ID
) throw Error('Unexpected deployment credentials')
const db = new DatabaseSync(join(env.DATA_DIR, 'opencielo.sqlite'), { readOnly: true })
if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('Database corrupt')
for (const table of ['wallets', 'rules', 'events', 'cursors', 'meter', 'incoming', 'price_jobs', 'jobs'])
  db.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get()
db.close()
