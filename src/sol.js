import { rpcFor, urls, sleep, safeError } from './rpc.js'
import { budget, repairSeconds } from './budget.js'
import { delta, activity } from './events.js'

const WSOL = 'So11111111111111111111111111111111111111112'
const SOL_SYMBOLS = {
  [WSOL]: 'WSOL',
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH': 'USDG',
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: 'USD1',
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 'JUP',
  '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4': 'JLP',
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: 'JitoSOL',
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: 'mSOL',
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: 'bSOL',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'BONK',
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: 'WIF',
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': 'RAY',
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: 'PYTH',
  '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN': 'TRUMP',
  '2zMMhcVQEXDtdEjfvsFS7S7D5oUodfJHE8vd1gnBouau': 'PENGU',
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: 'cbBTC',
  '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh': 'WBTC',
  '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs': 'WETH',
}

// Verified Solana mainnet program directory (routers, DEXs, launchpads, lending, staking, bridges)
const SOL_PROGRAMS = new Map([
  ['JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', { name: 'Jupiter v6', protocol: 'Jupiter', role: 'router', prio: 10 }],
  ['JUP4Fb2cqiRUcaTHdrPC8h2gNsA2ETXiPDD33WcGuJB', { name: 'Jupiter v4', protocol: 'Jupiter', role: 'router', prio: 9 }],
  ['DCA265Vj8a9CEuX1eb1LWRnDT7uK6q1xLpFtGeoknQ3', { name: 'Jupiter DCA', protocol: 'Jupiter DCA', role: 'router', prio: 11 }],
  ['jupoNjAxXgZ4rjzxzPMP4oxduvQsQtZzyknqvzYNrNu', { name: 'Jupiter Limit', protocol: 'Jupiter Limit', role: 'router', prio: 11 }],
  ['6m2CDdhRgxpH4WjvdzxAYbGxwdGUz5MziiL5jek2kBma', { name: 'OKX DEX Router', protocol: 'OKX DEX', role: 'router', prio: 10 }],
  ['DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH', { name: 'DFlow Router', protocol: 'DFlow', role: 'router', prio: 9 }],
  ['proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u', { name: 'Titan Router', protocol: 'Titan', role: 'router', prio: 9 }],
  ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', { name: 'Pump.fun', protocol: 'Pump.fun', role: 'dex', prio: 8 }],
  ['pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', { name: 'PumpSwap', protocol: 'PumpSwap', role: 'dex', prio: 8 }],
  ['675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8', { name: 'Raydium AMM', protocol: 'Raydium', role: 'dex', prio: 7 }],
  ['CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', { name: 'Raydium CLMM', protocol: 'Raydium', role: 'dex', prio: 7 }],
  ['CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', { name: 'Raydium CPMM', protocol: 'Raydium', role: 'dex', prio: 7 }],
  ['LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj', { name: 'Raydium LaunchLab', protocol: 'Raydium', role: 'dex', prio: 8 }],
  ['whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc', { name: 'Orca Whirlpool', protocol: 'Orca', role: 'dex', prio: 7 }],
  ['LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo', { name: 'Meteora DLMM', protocol: 'Meteora', role: 'dex', prio: 7 }],
  ['Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB', { name: 'Meteora Pools', protocol: 'Meteora', role: 'dex', prio: 7 }],
  ['cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG', { name: 'Meteora DAMM v2', protocol: 'Meteora', role: 'dex', prio: 7 }],
  ['dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN', { name: 'Meteora DBC', protocol: 'Meteora', role: 'dex', prio: 8 }],
  ['PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY', { name: 'Phoenix', protocol: 'Phoenix', role: 'dex', prio: 7 }],
  ['opnb2LAfJYbRMAHHvqjCwQxanZn7ReEHp1k81EohpZb', { name: 'OpenBook v2', protocol: 'OpenBook', role: 'dex', prio: 6 }],
  ['MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG', { name: 'Moonshot', protocol: 'Moonshot', role: 'dex', prio: 8 }],
  ['KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD', { name: 'Kamino Lend', protocol: 'Kamino', role: 'lending', prio: 12 }],
  ['KVauGMspG5k6rtzrqqn7WNn3oZdyKqLKwK2XUWH9BFM', { name: 'Kamino Vault', protocol: 'Kamino', role: 'lending', prio: 12 }],
  ['MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA', { name: 'marginfi', protocol: 'marginfi', role: 'lending', prio: 12 }],
  ['So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo', { name: 'Save (Solend)', protocol: 'Save', role: 'lending', prio: 12 }],
  ['dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH', { name: 'Drift', protocol: 'Drift', role: 'lending', prio: 12 }],
  ['PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu', { name: 'Jupiter Perps', protocol: 'Jupiter Perps', role: 'defi', prio: 11 }],
  ['Stake11111111111111111111111111111111111111', { name: 'Solana Stake', protocol: 'Solana Stake', role: 'staking', prio: 11 }],
  ['MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD', { name: 'Marinade', protocol: 'Marinade', role: 'staking', prio: 11 }],
  ['SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy', { name: 'Stake Pool', protocol: 'Jito / StakePool', role: 'staking', prio: 11 }],
  ['Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb', { name: 'Jito', protocol: 'Jito', role: 'staking', prio: 11 }],
  ['src5qyZHqTqecJV4aY6Cb6zDZLMDzrDKKezs22MPHr4', { name: 'deBridge', protocol: 'deBridge', role: 'bridge', prio: 12 }],
  ['wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb', { name: 'Wormhole', protocol: 'Wormhole', role: 'bridge', prio: 12 }],
  ['CCTPiPYPc6AsJuwueEnWgSgucamXDZwBd53dQ11YiKX3', { name: 'Circle CCTP', protocol: 'Circle CCTP', role: 'bridge', prio: 12 }],
])

function analyzeSolTx(address, t, map) {
  const { meta: m, transaction: tx } = t
  const progIds = new Set()
  const addKey = (k) => {
    const id = typeof k === 'string' ? k : k?.pubkey
    if (id) progIds.add(id)
  }
  for (const k of tx.message?.accountKeys || []) addKey(k)
  for (const k of m.loadedAddresses?.writable || []) addKey(k)
  for (const k of m.loadedAddresses?.readonly || []) addKey(k)
  const allIx = [
    ...(tx.message?.instructions || []),
    ...(m.innerInstructions || []).flatMap((g) => g.instructions || []),
  ]
  for (const ix of allIx) if (ix?.programId) progIds.add(ix.programId)
  const logs = m.logMessages || []
  for (const line of logs) {
    const hit = /^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke /.exec(line)
    if (hit) progIds.add(hit[1])
  }

  let best = null,
    bestId = ''
  for (const pid of progIds) {
    const info = SOL_PROGRAMS.get(pid)
    if (info && (!best || info.prio > best.prio)) {
      best = info
      bestId = pid
    }
  }

  // Extract instruction names from program logs
  const ixNames = []
  for (const line of logs) {
    const match = /Instruction:\s*([A-Za-z0-9_]+)/i.exec(line)
    if (match) ixNames.push(match[1].toLowerCase())
  }
  const hasIx = (re) => ixNames.some((n) => re.test(n))

  const nonZero = [...map.values()].filter((l) => l.raw !== 0n)
  const hasIn = nonZero.some((l) => l.raw > 0n)
  const hasOut = nonZero.some((l) => l.raw < 0n)

  let kindOverride = ''
  if (best?.role === 'bridge') {
    kindOverride = 'bridge'
  } else if (best?.role === 'lending') {
    if (hasIx(/liquidat/)) kindOverride = 'liquidate'
    else if (hasIx(/borrow/)) kindOverride = 'borrow'
    else if (hasIx(/repay/)) kindOverride = 'repay'
    else if (hasIx(/withdraw|redeem/)) kindOverride = 'withdraw'
    else if (hasIx(/deposit|supply/)) kindOverride = 'deposit'
    else if (hasIx(/claim|harvest|reward/)) kindOverride = 'claim'
  } else if (best?.role === 'staking') {
    if (hasIx(/claim|harvest|reward/)) kindOverride = 'claim'
    else if (hasIx(/unstake|deactivate|withdraw/)) kindOverride = 'unstake'
    else if (hasIx(/stake|delegate|deposit/)) kindOverride = 'stake'
  } else if (best?.role === 'dex' || best?.role === 'router') {
    if (hasIx(/addliquidity|increaseliquidity|openposition|initposition/)) kindOverride = 'lp_add'
    else if (hasIx(/removeliquidity|decreaseliquidity|closeposition/)) kindOverride = 'lp_remove'
    else if (hasIx(/collectfee|claimfee|claimreward/)) kindOverride = 'claim'
  } else if (hasIx(/claim|airdrop|reward/) && hasIn && !hasOut) {
    kindOverride = 'claim'
  }

  // Extract direct transfer counterparty when no protocol matched
  let peer = bestId
  if (!best) {
    for (const ix of tx.message?.instructions || []) {
      const p = ix?.parsed
      if (!p || !['transfer', 'transferChecked'].includes(p.type)) continue
      const info = p.info || {}
      const src = info.source || info.authority
      const dst = info.destination
      if (src === address && dst && dst !== address) {
        peer = dst
        break
      }
      if (dst === address && src && src !== address) {
        peer = src
        break
      }
    }
  }

  if (!best && !kindOverride && !peer) return { peer: '', meta: null }
  return {
    peer,
    meta: {
      ...(kindOverride ? { kindOverride } : {}),
      ...(best?.protocol ? { protocol: best.protocol } : {}),
      ...(best?.name ? { peerLabel: best.name } : {}),
    },
  }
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
          SOL_SYMBOLS[b.mint],
        )
  }
  // When a Solana DEX swap uses WSOL and opens/closes a token account, strip tiny rent dust
  // (<= 0.003 SOL) from native SOL so the swap classifies cleanly as buy/sell instead of multi.
  const nonZero = [...map.values()].filter((l) => l.raw !== 0n)
  if (nonZero.length === 3 && map.has(WSOL) && map.has('native')) {
    const nat = map.get('native')
    if (nat && (nat.raw < 0n ? -nat.raw : nat.raw) <= 3_000_000n) map.delete('native')
  }
  const { peer, meta } = analyzeSolTx(address, t, map)
  return activity('sol', address, tx.signatures[0], slot, blockTime, map, peer, meta)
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
