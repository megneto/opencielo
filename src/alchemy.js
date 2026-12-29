import { createHmac, timingSafeEqual } from 'node:crypto'
import { rpcFor, sleep } from './rpc.js'
import { TRANSFER, APPROVAL, relevant, decode, token } from './evm.js'
import { budget } from './budget.js'

const names = { eth: 'eth', bsc: 'bnb', base: 'base', arb: 'arb' }
const nets = {
  eth: ['ETH_MAINNET'],
  bsc: ['BNB_MAINNET', 'BSC_MAINNET'],
  base: ['BASE_MAINNET'],
  arb: ['ARB_MAINNET', 'ARBITRUM_MAINNET'],
}
const hashRE = /^0x[a-f0-9]{64}$/i
export function endpoint(chain, key, ws = false) {
  if (!Object.hasOwn(names, chain) || !/^[\w-]{8,200}$/.test(key)) throw Error('Alchemy 配置错误')
  return (ws ? 'wss' : 'https') + '://' + names[chain] + '-mainnet.g.alchemy.com/v2/' + key
}
export function subscriptions(chain, wallets, native = true) {
  const out = []
  for (let i = 0; i < wallets.length; i += 100) {
    const a = wallets.slice(i, i + 100)
    const topics = a.map((w) => '0x' + w.slice(2).padStart(64, '0'))
    out.push(
      ['logs', { topics: [[TRANSFER, APPROVAL], topics] }],
      ['logs', { topics: [TRANSFER, null, topics] }],
    )
    if (native && ['eth', 'arb'].includes(chain))
      out.push([
        'alchemy_minedTransactions',
        {
          addresses: a.flatMap((w) => [{ from: w }, { to: w }]),
          hashesOnly: true,
          includeRemoved: true,
        },
      ])
  }
  return out
}
export function signedEvents(chain, raw, signature, key, watched) {
  if (!key || !/^[\da-f]{64}$/i.test(signature || '')) return null
  const mac = createHmac('sha256', key).update(raw).digest()
  if (!timingSafeEqual(mac, Buffer.from(signature, 'hex'))) return null
  const { type, event } = JSON.parse(raw.toString('utf8'))
  if (
    type !== 'ADDRESS_ACTIVITY' ||
    !nets[chain]?.includes(event?.network) ||
    !Array.isArray(event.activity)
  )
    throw Error('payload')
  return event.activity
    .filter(
      (a) =>
        hashRE.test(a?.hash) &&
        [a.fromAddress, a.toAddress].some((w) => watched.has(String(w).toLowerCase())),
    )
    .map((a) => ({ hash: a.hash.toLowerCase(), removed: !!a.log?.removed }))
}
export async function fetchHit(chain, hash, watched, rpc, early = true) {
  const rc = await rpc('eth_getTransactionReceipt', [hash])
  if (rc.transactionHash !== hash || !rc.blockHash || !Array.isArray(rc.logs))
    throw Error('receipt')
  if (Number(rc.status) !== 1) return []
  const [tx, block] = await Promise.all([
    rpc('eth_getTransactionByHash', [hash]),
    rpc('eth_getBlockByNumber', [rc.blockNumber, false]),
  ])
  if (
    tx.hash !== hash ||
    tx.blockHash !== rc.blockHash ||
    block.hash !== rc.blockHash ||
    Number(block.number) !== Number(rc.blockNumber) ||
    !Number.isSafeInteger(Number(block.timestamp))
  )
    throw Error('reorg')
  if (process.env.NATIVE === '0' && !rc.logs.some((l) => relevant(l, watched))) return []
  const hits = await decode(chain, watched, tx, rc, Number(block.timestamp), (id, h) =>
    token(chain, id, rpc, h),
  )
  for (const e of hits) e.early = early
  return hits
}

// Only match notifications and their details use the Alchemy key. Never route the block scanner through it.
export function alchemy(db, key, options = {}) {
  const meter = budget(db, 'alchemy', Number(process.env.ALCHEMY_DAILY_CU || 750000))
  const states = {},
    hooks = {},
    stops = []
  let nextCall = 0
  function add(chain, repair = true) {
    const signing = process.env['ALCHEMY_SIGNING_' + chain.toUpperCase()]
    const state = (states[chain] = {
      mode: signing ? 'webhook' : 'ws',
      active: 0,
      total: 0,
      repair,
      received: 0,
      missed: 0,
    })
    const getRpc = options.rpc || rpcFor(chain, { endpoints: [endpoint(chain, key)] })
    async function rpc(method, params) {
      const at = Math.max(nextCall, Date.now())
      nextCall = at + 220
      await sleep(at - Date.now())
      if (!meter.charge(40)) throw Error('budget')
      return getRpc(method, params)
    }
    let ws,
      previous = '',
      retry = 0,
      failures = 0,
      busy = false,
      stopped = false
    let currentHash,
      cancelled = false
    const schedule = (hash, removed) => {
      if (!hashRE.test(hash)) return
      hash = hash.toLowerCase()
      if (removed) {
        if (currentHash === hash) cancelled = true
        db.removeEarly(chain, hash)
      } else db.enqueue(chain, hash)
      state.last = Date.now()
      state.received++
    }
    async function drain() {
      if (stopped || busy || meter.full()) return
      const job = db.next(chain)
      if (!job) return
      busy = true
      currentHash = job.hash
      cancelled = false
      try {
        const watched = db.watch(chain)
        if (watched.size) {
          const hits = await fetchHit(chain, job.hash, watched, rpc)
          if (
            !cancelled &&
            hits.length &&
            (!repair || (db.cursor(chain)?.n ?? -1) < hits[0].height)
          )
            db.commit(null, null, hits)
        }
        db.complete(chain, job.hash)
        state.jobError = ''
      } catch {
        state.jobError = '回执暂不可用，等待重试'
        if (job.attempt >= 7 && !meter.full()) {
          state.missed++
          db.complete(chain, job.hash)
        } else db.complete(chain, job.hash, Math.min(300, 2 ** (job.attempt + 1)))
      } finally {
        busy = false
        currentHash = null
        if (!stopped) setTimeout(drain, 20).unref()
      }
    }
    if (signing)
      hooks[chain] = (raw, sig) => {
        const batch = signedEvents(chain, raw, sig, signing, db.watch(chain))
        if (!batch) return 401
        state.lastHook = Date.now()
        if (!batch.length) return 200
        if (!meter.charge(raw.length * 0.04) || db.queued(chain) + batch.length > 10000) return 503
        for (const e of batch) schedule(e.hash, e.removed)
        drain()
        return 200
      }
    function close() {
      const old = ws
      ws = null
      state.active = 0
      old?.close()
    }
    function connect(wallets) {
      const requests = subscriptions(chain, wallets, process.env.NATIVE !== '0' && !state.logsOnly)
      state.total = requests.length
      const socket = (ws = new (options.Socket || WebSocket)(endpoint(chain, key, true)))
      let last = Date.now(),
        start = last
      const ids = new Set()
      const fail = () => {
        if (ws !== socket) return
        close()
        retry = Date.now() + Math.min(120000, 2000 * 2 ** Math.min(6, failures++))
        state.error = '连接中断或订阅被拒绝，自动重连中'
      }
      const pulse = setInterval(() => {
        if (ws !== socket) {
          clearInterval(pulse)
          return
        }
        if (
          Date.now() - last > 85000 ||
          (state.active < requests.length && Date.now() - start > 60000)
        )
          return fail()
        if (socket.readyState === 1 && meter.charge(12))
          socket.send(JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'eth_chainId', params: [] }))
      }, 30000)
      pulse.unref()
      socket.onerror = fail
      socket.onclose = () => {
        clearInterval(pulse)
        fail()
      }
      socket.onopen = async () => {
        for (const [i, params] of requests.entries()) {
          if (ws !== socket || socket.readyState !== 1 || !meter.charge(15)) return
          socket.send(
            JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'eth_subscribe', params }),
          )
          await sleep(140)
        }
      }
      socket.onmessage = ({ data }) => {
        if (ws !== socket) return
        last = Date.now()
        try {
          if (!meter.charge(Buffer.byteLength(data) * 0.04)) return close()
          const msg = JSON.parse(data)
          if (msg.error) {
            if (
              requests[msg.id - 1]?.[0] === 'alchemy_minedTransactions' &&
              [-32601, -32602, -32004].includes(msg.error.code)
            )
              state.logsOnly = true
            return fail()
          }
          if (msg.id === 0) return
          if (msg.id > 0 && msg.id <= requests.length && typeof msg.result === 'string') {
            ids.add(msg.result)
            state.active = ids.size
            if (ids.size === requests.length) {
              failures = 0
              state.error = ''
            }
          } else if (msg.method === 'eth_subscription' && ids.has(msg.params?.subscription)) {
            const r = msg.params.result
            if (r.topics && r.topics.length !== 3) return
            if (db.queued(chain) >= 10000) {
              state.missed++
              return
            }
            schedule(r.transactionHash || r.transaction?.hash || r.hash, r.removed)
            drain()
          }
        } catch {
          fail()
        }
      }
    }
    function tick() {
      if (stopped) return
      state.pending = db.queued(chain)
      if (meter.full()) {
        close()
        return
      }
      drain()
      if (signing) return
      const wallets = [...db.watch(chain)]
      const stamp = wallets.join()
      if (previous !== stamp) {
        previous = stamp
        close()
        retry = 0
        state.total = 0
        state.error = ''
      }
      if (wallets.length && !ws && Date.now() >= retry) connect(wallets)
    }
    const timer = setInterval(tick, 1500)
    timer.unref()
    stops.push(() => {
      stopped = true
      clearInterval(timer)
      close()
    })
    tick()
  }
  return {
    add,
    supports: (chain) => Object.hasOwn(names, chain),
    hooks,
    states,
    usage: meter.info,
    stop: () => stops.forEach((s) => s()),
  }
}
