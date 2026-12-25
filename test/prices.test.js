import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from '../src/db.js'
import { createPricer, poolQuote, startPricing } from '../src/prices.js'
import { setTimeout as sleep } from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const id = '0x' + 'bc'.repeat(20),
  address = '0x' + 'ef'.repeat(20)
const wbnb = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c'
const event = (hash = 'test') => ({
  address,
  chain: 'bsc',
  hash,
  kind: 'in',
  height: 1,
  time: Math.floor(Date.now() / 1000) + 1,
  usd: null,
  legs: [{ id, symbol: 'NEW', amount: '12' }],
})
const pair = {
  chainId: 'bsc',
  priceUsd: '2',
  baseToken: { address: id },
  quoteToken: { address: wbnb },
  pairAddress: 'pair1',
  liquidity: { usd: 12000 },
  volume: { h1: 200, m5: 3 },
  dexId: 'dex',
}
const reply = (data) => ({ ok: true, json: async () => data })
test('missing and low-confidence quotes fall back by contract, deduplicate, cache, never send wallet', async () => {
  const urls = []
  const price = createPricer(async (url) => {
    urls.push(url)
    return url.includes('llama')
      ? reply({
          coins: { ['bsc:' + id]: { price: 999, timestamp: event().time, confidence: 0.1 } },
        })
      : reply([pair])
  })
  const a = event(),
    b = event('two')
  await price([a, b])
  const c = event('three')
  await price([c])
  assert.equal(urls.length, 2)
  assert(!urls.join('').includes(address))
  assert(urls[1].endsWith('/bsc/' + id))
  for (const e of [a, b, c]) {
    assert.equal(e.usd, 24)
    assert.equal(e.priceSource, 'DexScreener')
    assert.equal(e.pricePool.liquidity, 12000)
    assert.equal(e.pricePool.address, 'pair1')
  }
})
test('reject illiquid, wrong-chain, wrong-side, inactive, counterfeit quote, disagreement and wrong-case Solana pools', () => {
  const check = (rows) => poolQuote('bsc', id, 'DexScreener', rows)
  for (const p of [
    { chainId: 'base' },
    { priceUsd: 'Infinity' },
    { priceUsd: 0 },
    { liquidity: { usd: 999 } },
    { baseToken: { address: wbnb } },
    { quoteToken: { address, symbol: 'USDT' } },
    { volume: { h1: 0 } },
  ])
    assert.equal(check([{ ...pair, ...p }]), null)
  assert(check([pair, { ...pair, priceUsd: 5, pairAddress: 'pair2' }]).conflict)
  assert.equal(check([pair, { ...pair, priceUsd: 5, liquidity: { usd: 1500 } }]).price, 2)
  const mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  const sol = {
    ...pair,
    chainId: 'solana',
    baseToken: { address: mint },
    quoteToken: { address: 'So11111111111111111111111111111111111111112' },
  }
  assert.equal(poolQuote('sol', mint, 'DexScreener', [sol]).price, 2)
  assert.equal(poolQuote('sol', mint.toLowerCase(), 'DexScreener', [sol]), null)
})
test('timeout and 429 fall back to GeckoTerminal, no reverse or newer pool, no old spot backfill', async () => {
  const gt = {
    attributes: {
      address: 'pool',
      base_token_price_usd: '3',
      volume_usd: { h1: '30' },
      reserve_in_usd: '4567',
    },
    relationships: {
      base_token: { data: { id: 'bsc_' + id } },
      quote_token: { data: { id: 'bsc_' + wbnb } },
    },
  }
  const calls = []
  const price = createPricer(async (url) => {
    calls.push(url)
    if (url.includes('llama')) throw Error('timeout')
    if (url.includes('dexscreener')) return { ok: false, status: 429 }
    return reply({ data: [gt] })
  })
  const a = event(),
    b = event()
  b.time -= 100
  await price([a, b])
  assert.equal(a.usd, 36)
  assert.equal(a.priceSource, 'GeckoTerminal')
  assert.equal(b.usd, null)
  assert.equal(calls.length, 3)
  assert.equal(poolQuote('eth', id, 'GeckoTerminal', [gt]), null)
  const c = event()
  await createPricer(async (url) =>
    url.includes('llama')
      ? reply({ coins: {} })
      : reply([{ ...pair, pairCreatedAt: Date.now() + 60000 }]),
  )([c])
  assert.equal(c.usd, null)
})
test('approval, multi and old history skip external pricing, disabled fallback respects preferences', async (t) => {
  let n = 0
  const price = createPricer(async () => {
    n++
    return reply({ coins: {} })
  })
  await price([
    { ...event(), kind: 'approve' },
    { ...event(), kind: 'revoke' },
    { ...event(), kind: 'multi' },
    { ...event(), historical: true },
    { ...event(), time: 1 },
  ])
  assert.equal(n, 0)
  const old = process.env.DEX_PRICES
  t.after(() => {
    if (old === undefined) delete process.env.DEX_PRICES
    else process.env.DEX_PRICES = old
  })
  process.env.DEX_PRICES = '0'
  await price([event()])
  assert.equal(n, 1)
})
test('blocked provider cannot block feed or cursor, repricing re-filters and survives confirmation', async (t) => {
  let release
  const gate = new Promise((r) => (release = r))
  const changes = []
  const db = open(':memory:', (x) => changes.push(x), true, true)
  db.update('add', { rows: [{ address }] })
  db.update('rule', { name: 'threshold', min: 10 })
  let started = false
  const stop = startPricing(db, async (events) => {
    started = true
    await gate
    for (const e of events)
      Object.assign(e, { usd: 24, priceSource: 'DexScreener', pricePool: { liquidity: 10000 } })
  })
  t.after(() => {
    stop()
    db.close()
  })
  const first = event()
  db.commit(null, null, [{ ...first, early: true }])
  await sleep(220)
  assert(started)
  db.commit('bsc', { n: 2 }, [event('second')])
  assert.equal(db.cursor('bsc').n, 2)
  assert.equal(db.feed().items.length, 2)
  assert(db.feed().items.every((e) => e.pricePending))
  assert.equal(db.feed({ min: 10 }).items.length, 0)
  assert.equal(db.feed({ min: 10, unknown: '1' }).items.length, 2)
  release()
  for (let i = 0; i < 30 && db.priceCount(); i++) await sleep(50)
  assert.equal(db.priceCount(), 0)
  db.commit('bsc', { first: 1, n: 2 }, [first])
  assert.equal(db.feed({ min: 10 }).items.length, 2)
  assert(
    db.feed().items.every((e) => !e.pricePending && !e.early && e.priceSource === 'DexScreener'),
  )
  assert.equal(db.pending(), 2)
  assert.equal(changes.at(-1), 'feed')
})
test('a stale worker result never undoes a confirmation or deletion, retry persists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oc-prices-')),
    file = join(dir, 'test.sqlite')
  let db = open(file, () => {}, false, true)
  try {
    db.update('add', { rows: [{ address }] })
    const e = event()
    db.commit(null, null, [{ ...e, early: true }])
    const early = db.priceJobs()
    db.commit('bsc', { first: 1, n: 1 }, [e])
    early[0].event.usd = 4
    assert.equal(db.completePrices(early), 0)
    const jobs = db.priceJobs()
    db.completePrices(jobs)
    assert.equal(db.priceJobs().length, 0)
    db.close()
    db = open(file, () => {}, false, true)
    assert.equal(db.priceCount(), 1)
    db.update('delete', { addresses: [address] })
    assert.equal(db.completePrices(jobs), 0)
    assert.equal(db.priceCount(), 0)
    assert.equal(db.feed().items.length, 0)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
