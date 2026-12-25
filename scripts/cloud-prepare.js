import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chainType } from '../web/shared.js'
const file = resolve(process.env.DATA_DIR || 'data', 'opencielo.sqlite')
const db = new DatabaseSync(file, { readOnly: true })
const wallets = db.prepare('SELECT address,label,grp AS "group" FROM wallets WHERE paused=0').all()
const rules = db
  .prepare('SELECT config FROM rules')
  .all()
  .map((r) => JSON.parse(r.config))
  .filter((r) => r.enabled)
db.close()
if (!wallets.length) throw Error('请先在网页添加监控钱包')
if (process.argv.includes('--all')) rules.push({ enabled: true, name: '全部动态' })
if (!rules.length) throw Error('请先新建并启用提醒规则，或通过 --all 明确选择全部动态')
const dir = resolve('cloudflare/private')
mkdirSync(dir, { recursive: true, mode: 0o700 })
function write(name, content) {
  writeFileSync(resolve(dir, name), content, { mode: 0o600 })
}
write('team.json', JSON.stringify({ wallets, rules }))
for (const key of ['evm', 'sol'])
  write(
    key + '.txt',
    wallets
      .filter((w) => chainType(w.address) === key)
      .map((w) => w.address)
      .join('\n'),
  )
console.log(
  '仅本地生成 cloudflare/private/，钱包 ' +
    wallets.length +
    ' 个，规则 ' +
    rules.length +
    ' 条。部署前请核对名单和接收群。',
)
