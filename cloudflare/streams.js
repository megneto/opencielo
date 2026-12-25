import { timingSafeEqual } from 'node:crypto'
import sha3 from '../src/vendor/js-sha3.cjs'
import { networks, addressOf, matches } from '../web/shared.js'
import { activity, delta, cleanSymbol } from '../src/events.js'

export function verified(raw, signature, secret) {
  if (!secret || !/^0x[\da-fA-F]{64}$/.test(signature)) return false
  const provided = Buffer.from(signature.slice(2), 'hex')
  const valid = (body) => timingSafeEqual(Buffer.from(sha3.keccak256(body + secret), 'hex'), provided)
  if (valid(raw)) return true
  try {
    return valid(JSON.stringify(JSON.parse(raw)))
  } catch {
    return false
  }
}
const normalize = (s) => (typeof s === 'string' ? addressOf(s) : '')
function decimal(d) {
  return d !== '' && d != null && Number.isInteger(+d) && +d >= 0 && +d <= 255 ? +d : null
}
export function unpack(payload, team) {
  if (payload.confirmed !== true) return []
  const chain =
    payload.chainId === 'solana_mainnet'
      ? 'sol'
      : Object.keys(networks).find((k) => k !== 'sol' && networks[k][3] === Number(payload.chainId))
  if (!chain) return []
  const wallets = new Map(team.wallets.filter((w) => !w.paused).map((w) => [w.address, w]))
  const changes = new Map()
  function add(hash, a, id, raw, d, symbol) {
    a = normalize(a)
    if (!wallets.has(a) || !hash || !id) return
    if (typeof raw === 'number' && !Number.isSafeInteger(raw)) throw Error('unsafe units')
    const k = hash + '/' + a
    if (!changes.has(k)) changes.set(k, { hash, a, map: new Map() })
    delta(changes.get(k).map, id, raw, decimal(d), cleanSymbol(symbol || ''))
  }
  if (chain === 'sol') {
    for (const t of payload.transactions || []) {
      if (t.err) continue
      for (const [arr, sign] of [
        [t.preTokenBalances, -1n],
        [t.postTokenBalances, 1n],
      ]) {
        for (const b of arr || []) {
          if (!wallets.has(b.owner)) continue
          const amt = b.uiTokenAmount || b
          if (typeof amt.amount === 'number' && !Number.isSafeInteger(amt.amount))
            throw Error('unsafe amount')
          add(t.signature, b.owner, b.mint, sign * BigInt(amt.amount), amt.decimals, '')
        }
      }
      // Some streams only include SPL deltas. Never infer missing SOL amounts.
      for (const [i, a] of (t.accountKeys || []).entries()) {
        if (!wallets.has(a)) continue
        const pre = t.preBalances?.[i],
          post = t.postBalances?.[i]
        if (
          pre == null ||
          post == null ||
          [pre, post].some((n) => typeof n === 'number' && !Number.isSafeInteger(n))
        )
          continue
        add(
          t.signature,
          a,
          'native',
          BigInt(post) - BigInt(pre) + (i === 0 ? BigInt(t.fee || 0) : 0n),
          9,
          'SOL',
        )
      }
    }
  } else {
    const failed = new Set()
    function transfer(hash, from, to, id, value, d, symbol) {
      if (value == null || (typeof value === 'number' && !Number.isSafeInteger(value)))
        throw Error('unsafe value')
      const n = BigInt(value)
      if (!n) return
      add(hash, from, id, -n, d, symbol)
      add(hash, to, id, n, d, symbol)
    }
    for (const t of payload.txs || []) {
      if (Number(t.receiptStatus) === 0) {
        failed.add(t.hash)
        continue
      }
      if (Number(t.receiptStatus) === 1)
        transfer(t.hash, t.fromAddress, t.toAddress, 'native', t.value, 18, networks[chain][1])
    }
    for (const l of payload.erc20Transfers || []) {
      if (!failed.has(l.transactionHash))
        transfer(
          l.transactionHash,
          l.from,
          l.to,
          normalize(l.contract),
          l.value,
          l.tokenDecimals,
          l.tokenSymbol,
        )
    }
  }
  const time = Number(payload.block?.timestamp ?? payload.block?.blockTime)
  const height = Number(payload.block?.number ?? payload.block?.slot)
  if (changes.size && (!Number.isSafeInteger(time) || time < 1 || !Number.isSafeInteger(height)))
    throw Error('invalid block')
  const result = []
  for (const { hash, a, map } of changes.values()) {
    const event = activity(chain, a, hash, height, time, map)
    if (event) result.push({ ...wallets.get(a), ...event })
  }
  return result
}
export const allowed = (e, team) => team.rules.some((r) => r.enabled && matches(e, r))
