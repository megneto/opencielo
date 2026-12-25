import { actions, networks, short } from '../web/shared.js'
import { sleep } from './rpc.js'
export const telegram = !!(process.env.TG_BOT_TOKEN && process.env.TG_CHAT_ID)
export function message(e) {
  const type = actions[e.kind] + (['buy', 'sell', 'swap'].includes(e.kind) ? '（推断）' : '')
  const amount =
    e.usd == null ? '未估值' : '≈ $' + e.usd.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const legs = e.legs
    .slice(0, 8)
    .map(
      (l) =>
        (l.amount.startsWith('-') ? '' : '+') +
        l.amount +
        ' ' +
        l.symbol +
        (l.id === 'native' ? '' : ' · ' + short(l.id)),
    )
  return [
    `${networks[e.chain][0]} · ${type} · ${amount}${e.early ? ' · 刚入块，可能重组' : ''}`,
    [e.group, e.label].filter(Boolean).join(' / '),
    e.address,
    ...legs,
    new Date(e.time * 1000).toISOString(),
    networks[e.chain][2] + '/tx/' + e.hash,
  ]
    .filter(Boolean)
    .join('\n')
}
export async function deliver(db, state, request = fetch) {
  const job = db.job()
  if (!job) return
  if (!job.send) {
    db.finish(job.id)
    return
  }
  let delay = Math.min(900, 5 * 2 ** Math.min(8, job.attempt))
  try {
    const r = await request('https://api.telegram.org/bot' + process.env.TG_BOT_TOKEN + '/sendMessage', {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        chat_id: process.env.TG_CHAT_ID,
        text: message(job.event),
        link_preview_options: { is_disabled: true },
      }),
    })
    const body = await r.json()
    if (r.ok && body.ok) {
      db.finish(job.id)
      state.error = ''
      state.last = Date.now()
      return
    }
    delay = Math.max(delay, body.parameters?.retry_after || 0)
    state.error = 'Telegram HTTP ' + r.status
  } catch {
    state.error = 'Telegram 请求超时'
  }
  db.finish(job.id, delay)
  if (delay > 5 && request === fetch) await sleep(Math.min(60000, delay * 1000))
}
export async function runTelegram(db, state) {
  while (true) {
    if (!db.job()) {
      await sleep(300)
      continue
    }
    await deliver(db, state)
    await sleep(3100)
  }
}
