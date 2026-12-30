import { networks, short } from '../web/shared.js'
export const quotes = new Set([
  'eth:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  'eth:0xdac17f958d2ee523a2206206994597c13d831ec7',
  'eth:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  'base:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  'base:0x4200000000000000000000000000000000000006',
  'bsc:0x55d398326f99059ff775485246999027b3197955',
  'bsc:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
  'bsc:0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
  'arb:0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9',
  'arb:0xaf88d065e77c8cc2239327c5edb3a432268e5831',
  'arb:0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
  'hyper:0x5555555555555555555555555555555555555555',
  'hyper:0xb8ce59fc3717ada4c02eadf9682a9e934f625ebb',
  'hyper:0xb88339cb7199b77e23db6e890353e22632ba630f',
  'robin:0x0bd7d308f8e1639fab988df18a8011f41eacad73',
  'robin:0x5fc5360d0400a0fd4f2af552add042d716f1d168',
  'sol:So11111111111111111111111111111111111111112',
  'sol:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'sol:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  'sol:2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH',
  'sol:USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB',
])
export function units(raw, d) {
  const n = BigInt(raw),
    sign = n < 0n ? '-' : ''
  if (d == null) return sign + (n < 0n ? -n : n) + ' raw'
  const str = (n < 0n ? -n : n).toString().padStart(d + 1, '0')
  return sign + (d ? (str.slice(0, -d) + '.' + str.slice(-d)).replace(/\.?0+$/, '') : str)
}
export function delta(map, id, value, d, symbol, inferred = false) {
  const prev = map.get(id)
  map.set(id, {
    id,
    raw: (prev?.raw || 0n) + BigInt(value),
    d: d ?? prev?.d,
    symbol: symbol || prev?.symbol,
    inferred: prev ? prev.inferred && inferred : inferred,
  })
}
export function activity(chain, address, hash, height, time, map, peer = '', meta = null) {
  const legs = [...map.values()]
    .filter((l) => l.raw !== 0n)
    .map(({ id, raw, d, symbol, inferred }) => ({
      id,
      amount: units(raw, d),
      symbol: symbol || short(id),
      quote: id === 'native' || quotes.has(chain + ':' + id),
      ...(inferred ? { inferred: true } : {}),
    }))
    .sort((a, b) => Number(b.amount.startsWith('-')) - Number(a.amount.startsWith('-')))
  if (!legs.length) return
  let kind = 'multi'
  if (legs.length === 1) kind = legs[0].amount.startsWith('-') ? 'out' : 'in'
  if (legs.length === 2 && legs[0].amount.startsWith('-') && !legs[1].amount.startsWith('-'))
    kind = legs[0].quote === legs[1].quote ? 'swap' : legs[0].quote ? 'buy' : 'sell'
  if (meta?.kindOverride) kind = meta.kindOverride
  return {
    chain,
    address,
    hash,
    height,
    time,
    kind,
    legs,
    peer,
    ...(meta?.to ? { to: meta.to } : {}),
    ...(meta?.peerLabel ? { peerLabel: meta.peerLabel } : {}),
    ...(meta?.protocol ? { protocol: meta.protocol } : {}),
    ...(meta?.note ? { note: meta.note } : {}),
    usd: null,
  }
}
export const cleanSymbol = (s) =>
  String(s)
    .replace(/[\p{C}\s]/gu, '')
    .slice(0, 20)
