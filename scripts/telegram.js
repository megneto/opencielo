// CLI only: do not echo token or chat contents. No outbound message without --send-test.
import '../src/load.js'
const token = process.env.TG_BOT_TOKEN,
  chat = process.env.TG_CHAT_ID
async function call(method, params = {}) {
  const r = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(12000),
  })
  const b = await r.json()
  if (!r.ok || !b.ok) throw Error('Telegram ' + method + ' 失败，HTTP ' + r.status)
  return b.result
}
try {
  if (!token) throw Error('请在本地 .env 填写 TG_BOT_TOKEN，不要发到聊天或 GitHub')
  const bot = await call('getMe')
  console.log('机器人 @' + bot.username)
  if (!chat) {
    console.log('先在目标群发送 /start@' + bot.username + '，使用未设置 webhook 的专用机器人。')
    const info = await call('getWebhookInfo')
    if (info.url) throw Error('该机器人已使用 webhook，请从原系统查询 Chat ID。')
    const updates = await call('getUpdates', { limit: 100, timeout: 0 })
    const groups = new Map()
    for (const u of updates) {
      const c = u.message?.chat || u.my_chat_member?.chat
      if (c && ['group', 'supergroup'].includes(c.type)) groups.set(c.id, c.title)
    }
    for (const [id, title] of groups)
      console.log(String(title).replace(/\p{C}/gu, ''), 'TG_CHAT_ID=' + id)
    if (!groups.size) console.log('暂无群组记录。发送命令后再次运行。')
  } else {
    const g = await call('getChat', { chat_id: chat })
    console.log('目标', g.type, g.title || g.id)
    if (process.argv.includes('--send-test')) {
      await call('sendMessage', { chat_id: chat, text: 'opencielo · 团队监控推送测试成功' })
      console.log('测试消息已发送。')
    } else console.log('已核对目标，未发送消息。')
  }
} catch (e) {
  console.error(
    /^(Telegram |请在本地|该机器人)/.test(e.message)
      ? e.message
      : '连接 Telegram 失败，请检查网络及 .env',
  )
  process.exitCode = 1
}
