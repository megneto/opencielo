import sha3 from './vendor/js-sha3.cjs'
import { activity, delta, cleanSymbol, units, quotes } from './events.js'
import { pool, hex, rpcFor, safeError } from './rpc.js'
import { networks, short } from '../web/shared.js'
import { analyzeReceipt, addressInfo } from './classify.js'
export const APPROVAL = '0x' + sha3.keccak256('Approval(address,address,uint256)')
export const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const metadata = new Map()
export async function token(chain, id, rpc, height) {
  const key = chain + id
  if ((metadata.get(key)?.until || 0) > Date.now()) return metadata.get(key).promise
  const call = async (data) => {
    try {
      return await rpc('eth_call', [{ to: id, data }, height])
    } catch (e) {
      if (height === 'latest') throw e
      return rpc('eth_call', [{ to: id, data }, 'latest'])
    }
  }
  const entry = { until: Date.now() + 3600000 }
  entry.promise = (async () => {
    let d = null,
      symbol = ''
    try {
      const decimals = Number(BigInt(await call('0x313ce567')))
      if (decimals >= 0 && decimals <= 255) d = decimals
    } catch {
      entry.until = Date.now() + 30000
    }
    try {
      const b = Buffer.from((await call('0x95d89b41')).slice(2), 'hex')
      symbol = cleanSymbol(
        (b.length === 32 ? b : b.subarray(64, 64 + b.readUInt32BE(60))).toString(),
      )
    } catch {
      entry.until = Date.now() + 30000
    }
    return { d, symbol }
  })()
  if (metadata.size > 8192) metadata.delete(metadata.keys().next().value)
  metadata.set(key, entry)
  return entry.promise
}
// transferFrom can emit Approval(owner, spender, 0) when it consumes an
// allowance. Only a matching direct approve call indicates user intent.
async function allowance(chain, watched, tx, rc, time, lookup) {
  if (!tx?.input?.startsWith('0x095ea7b3') || !tx.to) return
  const address = tx.from.toLowerCase(),
    id = tx.to.toLowerCase()
  const input = tx.input.toLowerCase()
  if (!watched.has(address) || !/^0x095ea7b30{24}[a-f0-9]{104}$/.test(input)) return
  const owner = '0x' + address.slice(2).padStart(64, '0')
  const spender = '0x' + input.slice(10, 74)
  const value = '0x' + input.slice(74)
  if (
    !rc.logs.some(
      (l) =>
        !l.removed &&
        l.topics.length === 3 &&
        l.topics[0] === APPROVAL &&
        l.address.toLowerCase() === id &&
        l.topics[1].toLowerCase() === owner &&
        l.topics[2].toLowerCase() === spender &&
        l.data.toLowerCase() === value,
    )
  )
    return
  const raw = BigInt(value)
  const { d, symbol } = await lookup(id, rc.blockNumber)
  const peer = '0x' + spender.slice(-40)
  const pInfo = addressInfo(peer)
  return {
    chain,
    address,
    hash: rc.transactionHash,
    height: Number(rc.blockNumber),
    time,
    kind: raw === 0n ? 'revoke' : 'approve',
    peer,
    to: id,
    ...(pInfo?.name ? { peerLabel: pInfo.name } : {}),
    ...(pInfo?.protocol ? { protocol: pInfo.protocol } : {}),
    legs: [{ id, symbol: symbol || short(id), amount: raw === 0n ? '0' : units(raw, d) }],
    allowanceRaw: String(raw),
    unlimited: raw === (1n << 256n) - 1n,
    usd: null,
  }
}
export async function decode(chain, watched, tx, rc, time, lookup) {
  if (Number(rc.status) !== 1) return []
  const wallets = new Map()
  function add(address, peer, id, value) {
    if (!watched.has(address) || !value) return
    if (!wallets.has(address)) wallets.set(address, { map: new Map(), peers: new Set() })
    const w = wallets.get(address)
    if (peer) w.peers.add(peer)
    delta(w.map, id, value)
  }
  if (tx && BigInt(tx.value ?? 0)) {
    add(tx.from, tx.to, 'native', -BigInt(tx.value))
    add(tx.to, tx.from, 'native', BigInt(tx.value))
  }
  for (const { topics: t, data, address: id, removed } of rc.logs) {
    if (removed || t.length !== 3 || t[0] !== TRANSFER || !/^0x[0-9a-f]{64}$/i.test(data)) continue
    const from = '0x' + t[1].slice(-40),
      to = '0x' + t[2].slice(-40)
    add(from, to, id, -BigInt(data))
    add(to, from, id, BigInt(data))
  }
  const result = []
  const approval = await allowance(chain, watched, tx, rc, time, lookup)
  if (approval) result.push(approval)
  for (const [address, { map, peers }] of wallets) {
    const peer = peers.size === 1 ? [...peers][0] : ''
    const nonZero = [...map.values()].filter((l) => l.raw !== 0n)
    const meta = nonZero.length
      ? analyzeReceipt(chain, address, tx, rc, nonZero, peer, quotes)
      : null
    const txTo = tx?.to ? tx.to.toLowerCase() : ''
    const mergedMeta = txTo ? { ...(meta || {}), to: txTo } : meta
    if (meta?.counterLeg && !map.has(meta.counterLeg.id)) {
      delta(map, meta.counterLeg.id, meta.counterLeg.raw, null, null, true)
    }
    await pool([...map.values()], 5, async (l) => {
      if (!l.raw) return
      Object.assign(
        l,
        l.id === 'native'
          ? { d: 18, symbol: networks[chain][1] }
          : await lookup(l.id, rc.blockNumber),
      )
    })
    const e = activity(
      chain,
      address,
      rc.transactionHash,
      Number(rc.blockNumber),
      time,
      map,
      peer,
      mergedMeta,
    )
    if (e) result.push(e)
  }
  return result
}
// ERC-20 Transfer topics use left-padded wallet addresses. A positive bloom
// is only a candidate. The receipt is always checked before a notification.
function bloomMask(topic) {
  const digest = Buffer.from(sha3.keccak256(Buffer.from(topic.slice(2), 'hex')), 'hex')
  return [0, 2, 4].map((i) => digest.readUInt16BE(i) & 2047)
}
const transferMask = bloomMask(TRANSFER)
const approvalMask = bloomMask(APPROVAL)
const masks = new Map()
export function possible(bloom, topics) {
  if (!/^0x[a-f0-9]{512}$/i.test(bloom)) return true
  const bits = Buffer.from(bloom.slice(2), 'hex')
  const hit = (mask) => mask.every((bit) => bits[255 - (bit >> 3)] & (1 << bit % 8))
  return (
    (hit(transferMask) || hit(approvalMask)) &&
    topics.some((t) => {
      if (!masks.has(t)) {
        if (masks.size >= 5000) masks.clear()
        masks.set(t, bloomMask(t))
      }
      return hit(masks.get(t))
    })
  )
}
export function relevant(l, watched) {
  return (
    !l.removed &&
    l.topics?.length === 3 &&
    (l.topics[0] === TRANSFER || l.topics[0] === APPROVAL) &&
    (watched.has('0x' + l.topics[1].slice(-40)) ||
      (l.topics[0] === TRANSFER && watched.has('0x' + l.topics[2].slice(-40))))
  )
}
export async function scan(
  chain,
  watched,
  first,
  last,
  rpc = rpcFor(chain),
  full = process.env.NATIVE !== '0',
) {
  const hashes = new Set(),
    blocks = new Map(),
    txs = new Map(),
    nums = new Set(),
    receipts = new Map()
  const topics = [...watched].map((a) => '0x' + a.slice(2).padStart(64, '0'))
  const filters = []
  const size = Math.max(1, Number(process.env.TOPIC_BATCH) || 1000)
  if (!rpc.local)
    for (let i = 0; i < topics.length; i += size) {
      const batch = topics.slice(i, i + size)
      filters.push([[TRANSFER, APPROVAL], batch], [TRANSFER, null, batch])
    }
  async function block(n) {
    let b = await rpc('eth_getBlockByNumber', [hex(n), full || nums.has(n)])
    if (
      Number(b.number) !== n ||
      !b.hash ||
      !Array.isArray(b.transactions) ||
      !Number.isFinite(Number(b.timestamp))
    )
      throw Error('区块数据不完整')
    if (rpc.local && b.transactions.length && possible(b.logsBloom, topics)) {
      const all = await rpc('eth_getBlockReceipts', [hex(n)])
      if (!Array.isArray(all) || all.length !== b.transactions.length)
        throw Error('区块回执数量不一致')
      const expected = new Set(b.transactions.map((t) => t.hash || t))
      let found = false
      for (const rc of all) {
        if (
          rc.blockHash !== b.hash ||
          !expected.delete(rc.transactionHash) ||
          !Array.isArray(rc.logs)
        )
          throw Error('区块与回执不匹配')
        if (rc.logs.some((l) => relevant(l, watched))) {
          hashes.add(rc.transactionHash)
          receipts.set(rc.transactionHash, rc)
          found = true
        }
      }
      if (found && !full) {
        const next = await rpc('eth_getBlockByNumber', [hex(n), true])
        if (next.hash !== b.hash) throw Error('区块分叉，重试中')
        b = next
      }
    }
    blocks.set(n, { hash: b.hash, parentHash: b.parentHash, timestamp: b.timestamp })
    for (const t of b.transactions)
      if (watched.has(t.from) || watched.has(t.to) || hashes.has(t.hash)) {
        txs.set(t.hash, t)
        if (full && (watched.has(t.from) || watched.has(t.to)) && BigInt(t.value)) hashes.add(t.hash)
      }
  }
  const range = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const everyBlock = full || rpc.local
  const slots = Math.max(1, Math.min(10, Number(process.env.BLOCK_PARALLEL) || 5))
  await Promise.all([
    pool(filters, 3, async (topics) => {
      const logs = await rpc('eth_getLogs', [{ fromBlock: hex(first), toBlock: hex(last), topics }])
      for (const l of logs)
        if (!l.removed && l.topics.length === 3) {
          hashes.add(l.transactionHash)
          nums.add(Number(l.blockNumber))
        }
    }),
    everyBlock ? pool(range, slots, block) : null,
  ])
  if (!everyBlock) await pool([...new Set([first, last, ...nums])], slots, block)
  else
    for (const n of range.slice(1))
      if (blocks.get(n).parentHash !== blocks.get(n - 1).hash) throw Error('区块分叉，重试中')
  const events = (
    await pool([...hashes], 4, async (hash) => {
      const rc = receipts.get(hash) || (await rpc('eth_getTransactionReceipt', [hash]))
      const b = blocks.get(Number(rc.blockNumber))
      if (!b || rc.blockHash !== b.hash || rc.transactionHash !== hash)
        throw Error('交易回执与区块不一致')
      return decode(chain, watched, txs.get(hash), rc, Number(b.timestamp), (id, h) =>
        token(chain, id, rpc, h),
      )
    })
  ).flat()
  return {
    events,
    parent: blocks.get(first).parentHash,
    hash: blocks.get(last).hash,
    time: Number(blocks.get(last).timestamp),
  }
}
export function runEvm(chain, db, status) {
  const envPrefix = chain.toUpperCase()
  const logsOnly =
    chain === 'robin' && process.env.ROBIN_NATIVE !== '1' && process.env.EVM_MODE !== 'local'
  const defaultRps = chain === 'robin' && !process.env.ROBIN_RPC ? 2 : 0
  const maxRps = Number(process.env[envPrefix + '_REPAIR_RPS']) || defaultRps
  const rpc = rpcFor(chain, { maxRps })
  const full = logsOnly ? false : process.env.NATIVE !== '0'
  const depth = Number(
    process.env[envPrefix + '_DEPTH'] ??
      { eth: 2, bsc: 5, base: 4, arb: 10, hyper: 4, robin: 10 }[chain] ??
      4,
  )
  const maxSpan = Math.max(
    1,
    Number(process.env[envPrefix + '_BATCH']) || (!rpc.local && !full && chain === 'robin' ? 4000 : 32),
  )
  let span = maxSpan
  let target,
    errors = 0,
    verified = false
  if (!Number.isInteger(depth) || depth < 0) throw Error('无效确认深度 ' + chain)
  async function run() {
    let wait = chain === 'eth' || chain === 'robin' ? 4000 : 1800
    try {
      const watched = db.watch(chain)
      if (!watched.size) {
        status[chain] = { state: 'idle' }
        return
      }
      if (!verified) {
        if (Number(await rpc('eth_chainId')) !== networks[chain][3]) throw Error('RPC 网络 ID 不符')
        verified = true
      }
      const head = Number(BigInt(await rpc('eth_blockNumber'))) - depth
      target = head
      const cursor = db.cursor(chain)
      if (cursor && head < cursor.n) throw Error('节点高度落后于本地进度')
      const first = cursor ? cursor.n + 1 : head
      if (!cursor) db.commit(chain, { n: first - 1 }, [])
      const last = Math.min(head, first + span - 1)
      if (first <= last) {
        const data = await scan(chain, watched, first, last, rpc, full)
        if (cursor?.hash && data.parent !== cursor.hash) {
          db.rewind(chain, Math.max(0, first - Math.min(span, 32)))
          throw Error('区块重组，回退重扫')
        }
        if (!db.watch(chain).size) return
        db.commit(chain, { n: last, first, hash: data.hash, time: data.time }, data.events)
        if (span < maxSpan) span = Math.min(maxSpan, span * 2)
        if (last < head) wait = chain === 'robin' ? 300 : 150
      }
      const time = db.cursor(chain)?.time
      status[chain] = {
        state: !time || last < head || Date.now() / 1000 - time > 120 ? 'slow' : 'ok',
        ...rpc.info(),
        mode: rpc.local ? 'local' : 'logs',
        height: last,
        head,
        checkedAt: Date.now(),
        lag: head - last,
        time,
      }
      errors = 0
    } catch (e) {
      if (e.rangeLimit && span > 32) {
        span = Math.max(32, Math.floor(span / 2))
        wait = 500
      } else {
        wait = Math.max((e.retry || 0) * 1000, Math.min(60000, 1500 * 2 ** Math.min(6, ++errors)))
      }
      const cursor = db.cursor(chain)
      status[chain] = {
        ...rpc.info(),
        mode: rpc.local ? 'local' : 'logs',
        state: 'error',
        error: safeError(e),
        height: cursor?.n,
        time: cursor?.time,
        head: target,
        lag: cursor && target >= cursor.n ? target - cursor.n : null,
        attempt: errors,
        retryAt: Date.now() + wait,
      }
    } finally {
      setTimeout(run, wait).unref()
    }
  }
  run()
}
