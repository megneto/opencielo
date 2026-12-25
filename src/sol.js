import { rpcFor, urls, sleep, safeError } from './rpc.js'
import { budget, repairSeconds } from './budget.js'
import { delta, activity } from './events.js'
const symbols = {
  So11111111111111111111111111111111111111112: 'WSOL',
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
}
export function decodeSol(address, t) {
  const { meta: m, transaction: tx, slot, blockTime } = t
  if (!m || m.err || !blockTime) return
  const map = new Map()
  const i = tx.message.accountKeys.findIndex((k) => (k.pubkey || k) === address)
  if (i >= 0) {
    const lamports =
      BigInt(m.postBalances[i]) - BigInt(m.preBalances[i]) + (i === 0 ? BigInt(m.fee) : 0n)
    delta(map, 'native', lamports, 9, 'SOL')
  }
  for (const [list, sign] of [
    [m.preTokenBalances, -1n],
    [m.postTokenBalances, 1n],
  ]) {
    for (const b of list || [])
      if (b.owner === address)
        delta(
          map,
          b.mint,
          sign * BigInt(b.uiTokenAmount.amount),
          b.uiTokenAmount.decimals,
          symbols[b.mint],
        )
  }
  return activity('sol', address, tx.signatures[0], slot, blockTime, map)
}
const cfg = { commitment: 'confirmed', encoding: 'jsonParsed', maxSupportedTransactionVersion: 1 }
export async function repairIndexed(a, start, prev, call, consume) {
  let paginationToken,
    latest = prev?.slot || 0
  do {
    const filters = {
      status: 'succeeded',
      tokenAccounts: 'balanceChanged',
      ...(prev?.slot
        ? { slot: { gte: Math.max(0, prev.slot - 48) } }
        : { blockTime: { gte: start } }),
    }
    const page = await call('getTransactionsForAddress', [
      a,
      {
        transactionDetails: 'signatures',
        sortOrder: 'asc',
        limit: 1000,
        filters,
        ...(paginationToken ? { paginationToken } : {}),
      },
    ])
    for (const row of page.data) {
      if (!row.err && (!row.blockTime || row.blockTime >= start)) await consume(a, row.signature)
      latest = Math.max(latest, row.slot)
    }
    paginationToken = page.paginationToken
  } while (paginationToken)
  return { slot: latest }
}
export function heliusURL(key, ws = false) {
  if (!/^[\w-]{8,200}$/.test(key)) throw Error('Helius 配置错误')
  return (ws ? 'wss' : 'https') + '://mainnet.helius-rpc.com/?api-key=' + key
}
export function runSol(db, status, options = {}) {
  const key = options.key || process.env.HELIUS_API_KEY
  const meter = key ? budget(db, 'helius', Number(process.env.HELIUS_DAILY_CREDITS || 24000)) : null
  const rpc = rpcFor(
      'sol',
      key ? { endpoints: [heliusURL(key)], transport: options.transport } : {},
    ),
    wsURL = key ? heliusURL(key, true) : process.env.SOL_WS || urls.sol.replace(/^http/, 'ws')
  let sockets = [],
    list = [],
    queue = new Map(),
    seen = new Set(),
    index = 0,
    active = 0,
    warn = '',
    retryAt = 0,
    lastSlot,
    stopped = false,
    limited = false
  const indexed = process.env.SOL_INDEXED === '1'
  const cycle = () =>
    key
      ? repairSeconds(list.length, indexed, Number(process.env.SOL_REPAIR_SECONDS))
      : Math.max(10, Number(process.env.SOL_REPAIR_SECONDS) || (indexed ? 300 : 45))
  const limit = Math.max(1, Number(process.env.SOL_RPS) || 2)
  let next = 0,
    failures = 0
  async function call(...args) {
    const at = Math.max(next, Date.now(), retryAt)
    next = at + 1000 / limit
    await sleep(at - Date.now())
    if (stopped || (meter && !meter.charge(args[0] === 'getTransactionsForAddress' ? 10 : 1)))
      throw Error('今日预算已用完')
    try {
      const data = await rpc(...args)
      if (Date.now() > retryAt) failures = 0
      return data
    } catch (e) {
      warn = safeError(e)
      retryAt = Date.now() + Math.min(90000, 2000 * 2 ** Math.min(6, ++failures))
      throw e
    }
  }
  async function processOne(a, sig) {
    const key = a + ':' + sig
    if (seen.has(key)) return
    const t = await call('getTransaction', [sig, cfg])
    if (!t.blockTime || !t.meta) throw Error('交易详情尚未就绪')
    const e = decodeSol(a, t)
    if (e) {
      db.commit(null, null, [e])
    }
    seen.add(key)
    if (seen.size > 16000) seen.delete(seen.values().next().value)
  }
  function drain() {
    while (!limited && !stopped && active < 4 && queue.size && retryAt < Date.now()) {
      const [k, pair] = queue.entries().next().value
      queue.delete(k)
      active++
      processOne(...pair)
        .catch((e) => {
          warn = safeError(e)
          retryAt = Math.max(retryAt, Date.now() + 3000)
          // The independent sweep will revisit this signature.
        })
        .finally(() => {
          active--
          drain()
        })
    }
  }
  function connect(batch) {
    const obj = { count: 0, stop: false }
    sockets.push(obj)
    function open() {
      if (obj.stop) return
      obj.count = 0
      const ws = (obj.ws = new (options.Socket || WebSocket)(wsURL))
      const subs = new Map()
      let last = Date.now()
      const ping = setInterval(() => {
        if (Date.now() - last > 50000) ws.close()
        else if (ws.readyState === 1)
          ws.send(JSON.stringify({ id: 0, jsonrpc: '2.0', method: 'getHealth' }))
      }, 18000)
      ws.onopen = async () => {
        for (const [i, a] of batch.entries()) {
          if (obj.stop || ws.readyState !== 1) return
          ws.send(
            JSON.stringify({
              id: i + 1,
              jsonrpc: '2.0',
              method: 'logsSubscribe',
              params: [{ mentions: [a] }, { commitment: 'confirmed' }],
            }),
          )
          await sleep(key ? 65 : 35)
        }
      }
      ws.onmessage = ({ data }) => {
        if (obj.stop) return
        if (meter && !meter.charge((Buffer.byteLength(data) * 2) / 100000)) {
          ws.close()
          return
        }
        last = Date.now()
        try {
          const { id, result, params, error } = JSON.parse(data)
          if (id && error) {
            warn = 'WebSocket 订阅受限'
            ws.close()
          }
          if (id && result != null && id <= batch.length) {
            subs.set(result, batch[id - 1])
            obj.count = subs.size
          }
          const a = subs.get(params?.subscription),
            v = params?.result?.value
          if (a && v?.signature && !v.err && queue.size < 5000) {
            lastSlot = params.result.context.slot
            queue.set(a + v.signature, [a, v.signature])
            drain()
          }
        } catch {
          ws.close()
        }
      }
      ws.onerror = () => ws.close()
      ws.onclose = () => {
        clearInterval(ping)
        obj.count = 0
        if (!obj.stop) setTimeout(open, 12000).unref()
      }
    }
    open()
  }
  function refresh() {
    if (stopped) return
    const wallets = [...db.watch('sol')]
    const exhausted = meter?.full() || false
    if (wallets.join() !== list.join() || exhausted !== limited) {
      limited = exhausted
      for (const s of sockets) {
        s.stop = true
        s.ws.close()
      }
      sockets = []
      list = wallets
      index = 0
      const chunk = key ? 500 : 100
      if (!limited) for (let i = 0; i < list.length; i += chunk) connect(list.slice(i, i + chunk))
    }
    if (!limited) drain()
    const count = sockets.reduce((n, s) => n + s.count, 0)
    status.sol = {
      ...rpc.info(),
      provider: key ? 'Helius · WebSocket' : rpc.info().provider,
      usage: meter?.info(),
      cycle: cycle(),
      state: !list.length
        ? 'idle'
        : limited || retryAt > Date.now()
          ? 'error'
          : count === list.length && queue.size < limit * 10
            ? 'ok'
            : 'slow',
      subscriptions: count,
      total: list.length,
      indexed,
      backlog: queue.size,
      height: lastSlot,
      error: limited
        ? 'Helius 今日预算已用完'
        : retryAt > Date.now() || count < list.length
          ? warn
          : '',
    }
  }
  // WS never moves the durable cursor. Independently page back to the last successful checkpoint.
  async function repair() {
    let delay = 1000
    try {
      if (stopped || limited || !list.length || retryAt > Date.now()) return
      delay = Math.max(10, (cycle() * 1000) / list.length)
      const a = list[index++ % list.length],
        key = 'sol:' + a,
        prev = db.cursor(key)
      const start = db.since(a)
      if (start == null) return
      if (indexed) {
        const checkpoint = await repairIndexed(a, start, prev, call, processOne)
        if (db.since(a) === start) db.commit(key, checkpoint, [])
        return
      }
      let before,
        latest,
        done = false
      while (!done && db.since(a) === start) {
        const rows = await call('getSignaturesForAddress', [
          a,
          { before, until: prev?.signature, limit: 100, commitment: 'confirmed' },
        ])
        if (!rows.length) break
        latest ??= rows[0].signature
        for (const row of rows) {
          if (row.blockTime && row.blockTime < start) {
            done = true
            break
          }
          if (!row.err) await processOne(a, row.signature)
        }
        before = rows.at(-1).signature
        if (rows.length < 100) break
      }
      if (latest && db.since(a) === start) db.commit(key, { signature: latest }, [])
    } catch (e) {
      warn = safeError(e)
      retryAt = Math.max(retryAt, Date.now() + 10000)
    } finally {
      if (!stopped) setTimeout(repair, Math.min(delay, 2147483647)).unref()
    }
  }
  refresh()
  const timer = setInterval(refresh, 2500).unref()
  repair()
  return () => {
    stopped = true
    clearInterval(timer)
    for (const s of sockets) {
      s.stop = true
      s.ws.close()
    }
  }
}
