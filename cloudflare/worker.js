import { DurableObject } from 'cloudflare:workers'
import team from './private/team.json'
import { verified, unpack, allowed } from './streams.js'
import { price } from '../src/prices.js'
import { message } from '../src/telegram.js'

const reply = (status) => new Response(null, { status })
export default {
  async fetch(req, env) {
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/moralis') return reply(404)
    if (!env.MORALIS_SECRET || !env.TG_BOT_TOKEN || !/^-\d+$/.test(env.TG_CHAT_ID || ''))
      return reply(503)
    if (Number(req.headers.get('content-length')) > 2000000) return reply(413)
    const raw = await req.text()
    if (raw.length > 2000000) return reply(413)
    if (!verified(raw, req.headers.get('x-signature'), env.MORALIS_SECRET)) return reply(401)
    try {
      const data = JSON.parse(raw)
      if (!data.confirmed || !data.block) return reply(200)
      const events = unpack(data, team)
      if (!events.length) return reply(200)
      const queue = env.OUTBOX.get(env.OUTBOX.idFromName('team'))
      await queue.enqueue(events)
      return reply(200)
    } catch {
      return reply(503)
    }
  },
}

export class TeamOutbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, body TEXT, due INTEGER, tries INTEGER DEFAULT 0, sent INTEGER)',
    )
    this.sql.exec('CREATE INDEX IF NOT EXISTS waiting ON jobs(sent,due)')
  }
  async enqueue(events) {
    const now = Date.now()
    for (const e of events) {
      const id = [e.chain, e.address, e.hash].join(':')
      if (e.time * 1000 < now - 7 * 86400000) continue
      this.sql.exec('INSERT OR IGNORE INTO jobs(id,body,due) VALUES(?,?,?)', id, JSON.stringify(e), now)
    }
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + 100)
  }
  next() {
    return this.sql.exec('SELECT * FROM jobs WHERE sent IS NULL ORDER BY due,rowid LIMIT 1').toArray()[0]
  }
  async alarm() {
    const now = Date.now()
    this.sql.exec('DELETE FROM jobs WHERE sent < ?', now - 8 * 86400000)
    const job = this.next()
    if (!job) return
    if (job.due > now) return this.ctx.storage.setAlarm(job.due)
    await this.ctx.storage.setAlarm(now + 60000)
    const e = JSON.parse(job.body)
    if (this.env.PRICES !== '0') await price([e])
    let delay = 0
    if (team.wallets.some((w) => !w.paused && w.address === e.address) && allowed(e, team)) {
      try {
        const r = await fetch('https://api.telegram.org/bot' + this.env.TG_BOT_TOKEN + '/sendMessage', {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({
            chat_id: this.env.TG_CHAT_ID,
            text: message(e),
            link_preview_options: { is_disabled: true },
          }),
        })
        const data = await r.json()
        if (!r.ok || !data.ok) delay = Math.max(5, Number(data.parameters?.retry_after) || 0)
      } catch {
        delay = 10
      }
    }
    if (delay) {
      delay = Math.max(delay, Math.min(900, 5 * 2 ** Math.min(8, job.tries)))
      this.sql.exec('UPDATE jobs SET tries=tries+1,due=? WHERE id=?', Date.now() + delay * 1000, job.id)
    } else {
      this.sql.exec('UPDATE jobs SET body=NULL,sent=? WHERE id=?', Date.now(), job.id)
    }
    const next = this.next()
    if (next)
      await this.ctx.storage.setAlarm(Math.max(next.due, Date.now() + Math.max(3100, delay * 1000)))
    else await this.ctx.storage.deleteAlarm()
  }
}
