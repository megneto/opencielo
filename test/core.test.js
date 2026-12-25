import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from '../src/db.js'
import { units } from '../src/events.js'
import { price } from '../src/prices.js'
import { decode, TRANSFER, APPROVAL, scan } from '../src/evm.js'
import { subscriptions, fetchHit } from '../src/alchemy.js'
import { decodeSol, repairIndexed } from '../src/sol.js'
import { deliver } from '../src/telegram.js'
import { parseCSV, chainType, matches } from '../web/shared.js'

const a = '0x' + 'ab'.repeat(20),
  b = '0x' + 'cd'.repeat(20)
const sol = 'So11111111111111111111111111111111111111112'
const usd = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const time = Math.floor(Date.now() / 1000) + 5
const leg = { id: usd, symbol: 'USDC', amount: '12' }
const ev = {
  chain: 'eth',
  hash: 'hash',
  address: a,
  kind: 'in',
  legs: [leg],
  time,
  height: 25,
  usd: 12,
}
function start() {
  const db = open(':memory:', () => {}, true)
  db.update('add', { rows: [{ address: a, label: 'alpha', group: 'one' }, { address: sol }] })
  return db
}
test('CSV, mixed case, quoted label, tabs, invalid address', () => {
  assert.equal(chainType(sol), 'sol')
  assert.equal(chainType('z'.repeat(44)), null)
  assert.equal(chainType('O'.repeat(44)), null)
  const rows = parseCSV(
    'address,label,group\n' + a.replaceAll('ab', 'Ab') + ',"a, ""b""",red\n' + sol + '\tsol',
  )
  assert.deepEqual(rows[0], { address: a, label: 'a, "b"', group: 'red' })
  assert.equal(rows[1].address, sol)
  assert.throws(() => parseCSV(a + '\n0x42'), /2/)
})
test('exact units and missing decimals', () => {
  assert.equal(units(123000000000000000001n, 18), '123.000000000000000001')
  assert.equal(units(-1000n, 2), '-10')
  assert.equal(units(0n, 0), '0')
  assert.equal(units(123n, null), '123 raw')
})
const topic = (a) => '0x' + a.slice(2).padStart(64, '0')
const log = (id, x, y, n) => ({
  topics: [TRANSFER, topic(x), topic(y)],
  address: id,
  data: '0x' + n.toString(16).padStart(64, '0'),
  transactionHash: 'hash',
  blockNumber: '0x19',
})
const rc = {
  logs: [log(usd, a, b, 2000000), log(usd, b, a, 500000), log(b, b, a, 8500000)],
  status: '0x1',
  transactionHash: 'hash',
  blockNumber: '0x19',
  blockHash: 'block',
}
const lookup = async () => ({ d: 6, symbol: 'T' })
function approvalPair(n) {
  const entry = { ...log(usd, a, b, n), topics: [APPROVAL, topic(a), topic(b)] }
  const tx = {
    from: a,
    to: usd,
    hash: 'hash',
    value: '0x0',
    blockHash: 'block',
    input: '0x095ea7b3' + topic(b).slice(2) + entry.data.slice(2),
  }
  return { tx, entry }
}
test('direct ERC20 approvals, explicit revoke and unlimited are exact and never priced', async () => {
  for (const n of [0n, 2300000n, (1n << 256n) - 1n]) {
    const { tx, entry } = approvalPair(n)
    const es = await decode('bsc', new Set([a, b]), tx, { ...rc, logs: [entry] }, time, lookup)
    assert.equal(es.length, 1)
    const [e] = es
    assert.equal(e.kind, n ? 'approve' : 'revoke')
    assert.equal(e.address, a)
    assert.equal(e.peer, b)
    assert.equal(e.legs[0].id, usd)
    assert.equal(e.legs[0].amount, units(n, 6))
    assert.equal(e.unlimited, n > 2300000n)
    let calls = 0
    await price(es, () => {
      calls++
    })
    assert.equal(calls, 0)
    assert.equal(e.usd, null)
  }
})
test('approval log alone, different arguments, NFT, revert and spending an allowance do not imply intent', async () => {
  const { tx, entry } = approvalPair(0)
  const read = (t, l, status = '0x1') =>
    decode('eth', new Set([a]), t, { ...rc, status, logs: [l] }, time, lookup)
  for (const l of [
    { ...entry, removed: true },
    { ...entry, topics: [...entry.topics, topic(a)] },
    { ...entry, address: b },
    approvalPair(1).entry,
    { ...entry, topics: [APPROVAL, topic(a), topic(a)] },
  ])
    assert.deepEqual(await read(tx, l), [])
  assert.deepEqual(await read(tx, entry, '0x0'), [])
  assert.deepEqual(await read(null, entry), [])
  const spent = await decode(
    'bsc',
    new Set([a]),
    { ...tx, to: b, input: '0xfa980945' },
    { ...rc, logs: [entry, log(usd, a, b, 1000000)] },
    time,
    lookup,
  )
  assert.deepEqual(
    spent.map((e) => e.kind),
    ['out'],
  )
})
test('logs subscriptions, receipt replay and block repair agree with native tracking disabled', async (t) => {
  const { tx, entry } = approvalPair(0)
  const block = { number: 25, timestamp: time, hash: 'block', transactions: [tx] }
  const receipt = { ...rc, logs: [entry] }
  const rpc = async (m, p) => {
    if (m === 'eth_getLogs') return p[0].topics[0].includes(APPROVAL) ? [entry] : []
    if (m === 'eth_getBlockByNumber') return block
    if (m === 'eth_getTransactionReceipt') return receipt
    if (m === 'eth_getBlockReceipts') return [receipt]
    if (m === 'eth_getTransactionByHash') return tx
    if (m === 'eth_call') return '0x06'
    throw Error(m)
  }
  const watched = new Set([a])
  assert.deepEqual(subscriptions('bsc', [a], false)[0][1].topics, [
    [TRANSFER, APPROVAL],
    [topic(a)],
  ])
  const old = process.env.NATIVE
  t.after(() => {
    if (old == null) delete process.env.NATIVE
    else process.env.NATIVE = old
  })
  process.env.NATIVE = '0'
  assert.equal((await fetchHit('bsc', 'hash', watched, rpc))[0].kind, 'revoke')
  for (rpc.local of [false, true])
    assert.equal((await scan('bsc', watched, 25, 25, rpc, false)).events[0].kind, 'revoke')
})
test('approval and movement share a hash, reconcile independently, USD options apply before paging', () => {
  const db = start()
  const auth = { ...ev, kind: 'approve', peer: b, usd: null }
  db.update('rule', { name: 'asset changes only' })
  const both = [ev, auth]
  assert.equal(
    db.commit(
      null,
      null,
      both.map((e) => ({ ...e, early: true })),
    ),
    2,
  )
  db.removeEarly('eth', ev.hash)
  assert.equal(db.feed().items.length, 0)
  db.commit(
    null,
    null,
    both.map((e) => ({ ...e, early: true })),
  )
  db.commit('eth', { first: 25, n: 25 }, both)
  assert.equal(db.commit(null, null, both), 0)
  assert.equal(db.pending(), 1)
  assert.deepEqual(
    db.feed().items.map((e) => e.hash),
    ['hash', 'hash'],
  )
  assert.equal(db.feed({ q: b }).items[0].kind, 'approve')
  assert(!db.feed().items.some((e) => e.early))
  const other = [
    { ...ev, hash: 'missing', usd: null },
    { ...ev, hash: 'low', usd: 11.999 },
  ]
  db.commit(null, null, other)
  for (const f of [
    { min: 12 },
    { min: 12, unknown: '1' },
    { min: 12, keepAuth: '1' },
    { min: 12, keepAuth: '1', unknown: '1' },
  ]) {
    const items = db.feed(f).items
    assert.equal(items.length, 1 + Number(!!f.unknown) + Number(!!f.keepAuth))
    assert(items.every((e) => matches(e, f)))
    assert(!items.some((e) => e.hash === 'low'))
  }
  db.close()
})
test('collapse multi-hop transfers and refunds per tracked wallet', async () => {
  const es = await decode('eth', new Set([a, b]), null, rc, time, lookup)
  assert.equal(es.length, 2)
  assert.equal(es[0].kind, 'buy')
  assert.equal(es[1].kind, 'sell')
  assert.deepEqual(
    es[0].legs.map((l) => l.amount),
    ['-1.5', '8.5'],
  )
})
test('reverts, NFT and self transfers are excluded', async () => {
  assert.deepEqual(
    await decode('eth', new Set([a]), null, { ...rc, status: '0x0' }, time, lookup),
    [],
  )
  const nft = log(b, b, a, 1)
  nft.topics.push('0x123')
  assert.deepEqual(
    await decode(
      'eth',
      new Set([a]),
      null,
      { ...rc, logs: [nft, log(usd, a, a, 50)] },
      time,
      lookup,
    ),
    [],
  )
})
test('one receipt per hash even when both topic filters hit, native transfer', async () => {
  let calls = 0
  const rpc = async (method) => {
    if (method === 'eth_getLogs') return rc.logs
    if (method === 'eth_getBlockByNumber')
      return {
        number: 25,
        hash: 'block',
        timestamp: 1,
        transactions: [{ from: a, to: b, value: '0x1', hash: 'hash' }],
      }
    if (method === 'eth_getTransactionReceipt') {
      calls++
      return { ...rc, logs: [] }
    }
    throw Error(method)
  }
  const result = await scan('eth', new Set([a]), 25, 25, rpc, true)
  assert.equal(result.events[0].legs[0].amount, '-0.000000000000000001')
  assert.equal(calls, 1)
})
test('SPL by owner, fee removed only for fee payer, failure skipped', () => {
  const t = {
    transaction: { message: { accountKeys: [{ pubkey: sol }] }, signatures: ['sig'] },
    slot: 1,
    blockTime: 1,
    meta: {
      preBalances: [20000],
      postBalances: [15000],
      fee: 5000,
      postTokenBalances: [
        { owner: sol, mint: 'mint', uiTokenAmount: { amount: '1001', decimals: 3 } },
      ],
    },
  }
  const e = decodeSol(sol, t)
  assert.equal(e.legs.length, 1)
  assert.equal(e.legs[0].amount, '1.001')
  t.meta.err = {}
  assert.equal(decodeSol(sol, t), undefined)
})
test('price uses one side, no stablecoin par fallback, no stale prices', async () => {
  const e = {
    ...ev,
    legs: [
      { ...leg, quote: true },
      { id: b, amount: '9' },
    ],
    usd: null,
    kind: 'buy',
  }
  const stale = { ...e, time: time - 3600 }
  await price([e, stale], async () => ({
    ok: true,
    json: async () => ({
      coins: {
        ['ethereum:' + usd]: { price: 0.9, timestamp: time },
        ['ethereum:' + b]: { price: 11, timestamp: time },
      },
    }),
  }))
  assert.equal(e.usd, 10.8)
  assert.equal(stale.usd, null)
  assert(!matches(stale, { min: 1 }))
  assert(matches(e, { token: 'usdc', min: 10 }))
})
test('reject incomplete bulk update atomically, dedup, rewind and cascade', () => {
  const db = start()
  assert.throws(() => db.update('add', { rows: [{ address: b }, { address: 'bad' }] }))
  assert.equal(db.watch('eth').size, 1)
  assert.equal(db.commit('eth', { n: 25 }, [ev, ev]), 1)
  assert.equal(db.commit('eth', { n: 26 }, [ev]), 0)
  assert.equal(db.cursor('eth').n, 26)
  assert.equal(db.feed({ group: 'one', min: 10, q: 'USDC' }).items.length, 1)
  assert.equal(db.feed({ q: '%' }).items.length, 0)
  db.rewind('eth', 25)
  assert.equal(db.feed().items.length, 0)
  db.update('pause', { addresses: [a] })
  assert.equal(db.commit(null, null, [ev]), 0)
  db.update('resume', { addresses: [a] })
  db.commit(null, null, [ev])
  db.update('delete', { addresses: [a] })
  assert.equal(db.feed().items.length, 0)
  db.close()
})
test('pagination with identical timestamps', () => {
  const db = start()
  db.commit(
    null,
    null,
    Array.from({ length: 75 }, (_, i) => ({ ...ev, hash: String(i) })),
  )
  const { items, more } = db.feed()
  assert(more)
  assert.equal(items.length, 60)
  const page2 = db.feed({ before: time + ',' + items.at(-1).id })
  assert.equal(page2.items.length, 15)
  assert.equal(page2.items[0].hash, '14')
  db.close()
})
test('Telegram multiple rules create one job, success, suppression and retry', async () => {
  const db = start()
  db.update('rule', { name: 'A', kind: 'in', min: 10 })
  db.update('rule', { name: 'B', group: 'one', token: usd })
  db.commit(null, null, [ev, ev])
  assert.equal(db.pending(), 1)
  let text
  await deliver(db, {}, async (_, options) => {
    text = JSON.parse(options.body).text
    return { ok: true, json: async () => ({ ok: true }) }
  })
  assert.match(text, /etherscan.io\/tx\/hash/)
  assert.equal(db.pending(), 0)
  db.commit(null, null, [{ ...ev, hash: 'another' }])
  await deliver(db, {}, async () => {
    throw Error('offline')
  })
  assert.equal(db.pending(), 1)
  assert(!db.job())
  db.update('delete', { addresses: [a] })
  assert.equal(db.pending(), 0)
  db.close()
})
test('indexed owner-only SPL repair follows pagination and returns a durable slot', async () => {
  let n = 0
  const sigs = []
  const cursor = await repairIndexed(
    sol,
    99,
    { slot: 250 },
    async (m, [address, config]) => {
      assert.equal(address, sol)
      assert.equal(config.filters.tokenAccounts, 'balanceChanged')
      assert.equal(config.filters.slot.gte, 202)
      if (!n++) return { data: [{ signature: 'a', slot: 251 }], paginationToken: '251:1' }
      assert.equal(config.paginationToken, '251:1')
      return { data: [{ signature: 'b', slot: 270 }] }
    },
    (_, sig) => sigs.push(sig),
  )
  assert.deepEqual(sigs, ['a', 'b'])
  assert.equal(cursor.slot, 270)
})
