import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from '../src/db.js'
import { units } from '../src/events.js'
import { price } from '../src/prices.js'
import { decode, TRANSFER, APPROVAL, scan } from '../src/evm.js'
import { subscriptions, fetchHit } from '../src/alchemy.js'
import { decodeSol, repairIndexed } from '../src/sol.js'
import { deliver } from '../src/telegram.js'
import { parseCSV, reviewCSV, chainType, matches } from '../web/shared.js'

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
test('Cielo import previews every issue and excludes Alerts from the group', () => {
  const tron = 'T' + 'A'.repeat(33)
  const csv = ['\uFEFFWallet,Label,List name,Alerts', a + ',"a,b",,Bot #Free', '', sol + ',s,list,',
    tron + ',unsupported,,Bot', a.toUpperCase().replace('0X', '0x') + ',again,,',
    '0x42,broken', sol + ',"open', a + ',' + 'a'.repeat(65), a + ',ok,' + 'x'.repeat(41)].join('\r\n')
  const preview = reviewCSV(csv, '', [a])
  assert.deepEqual(preview.issues.map(x => x.line), [5, 7, 8, 9, 10])
  assert.match(preview.issues[0].problem, /TRON/)
  assert.match(preview.issues[2].problem, /引号/)
  assert.equal(preview.rows[0].group, '')
  assert.equal(preview.rows[0].label, 'a,b')
  assert.equal(preview.rows[1].group, 'list')
  assert.equal(preview.duplicates, 2)
  assert.equal(preview.additions, 1)
  assert.equal(preview.evm, 2)
  assert.equal(preview.sol, 1)
  assert.equal(reviewCSV(csv, 'team').rows[1].group, 'team')
  assert.throws(() => parseCSV(csv), /第 5 行/)
  assert.equal(reviewCSV(tron).additions, 0)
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
test('router/cross-chain swaps, Flap dividends, and Aave borrow/repay are classified accurately', async () => {
  const bscUsdc = '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d'
  const meme = '0x1e3b06b979879c7f28cd21b8c04a8ffdfdd07777'
  const pfRouter = '0x836b336fca26913176efc45a5a6e5e72cd7bd13b'
  const relayRouter = '0x0729e2a4716d9f7dd17858d5d504426d228697f7'
  const flapDist = '0x12ff3eca831cc78c1c96729ce52e7a95f0ae1452'
  const solver = '0xf70da97812cb96acdf810712aa562db8dfa3dbef'
  const v4Pool = '0x28e2ea090877bf75740558f6bfb36a5ffee9e9df'
  const aavePool = '0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2'
  const sym = async (id) =>
    id === bscUsdc ? { d: 18, symbol: 'USDC' } : { d: 18, symbol: 'MEME' }

  // 1. Settlement swap sell via PF router (outflow meme -> router receives USDC after Uniswap V4 Swap)
  const sellRc = {
    ...rc,
    logs: [
      log(meme, a, pfRouter, 4622972n * 10n ** 18n),
      { address: v4Pool, topics: ['0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'], data: '0x' },
      log(bscUsdc, v4Pool, pfRouter, 1478n * 10n ** 18n),
    ],
  }
  const [sellEv] = await decode('bsc', new Set([a]), { from: b, to: a, value: '0x0', input: '0x' }, sellRc, time, sym)
  assert.equal(sellEv.kind, 'sell')
  assert.equal(sellEv.protocol, 'PF')
  assert.equal(sellEv.peerLabel, 'PF Settlement Router')
  assert.equal(sellEv.legs.length, 2)
  assert.equal(sellEv.legs[0].symbol, 'MEME')
  assert.equal(sellEv.legs[1].symbol, 'USDC')
  assert.equal(sellEv.legs[1].amount, '1478')
  assert.equal(sellEv.legs[1].inferred, true)

  // 2. Cross-chain solver swap buy via RelayRouter (solver sends USDC -> RelayRouter -> wallet gets MEME)
  const buyRc = {
    ...rc,
    logs: [
      log(bscUsdc, solver, relayRouter, 2993n * 10n ** 18n),
      { address: v4Pool, topics: ['0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f'], data: '0x' },
      log(meme, relayRouter, a, 9620657n * 10n ** 18n),
    ],
  }
  const [buyEv] = await decode('bsc', new Set([a]), { from: solver, to: relayRouter, value: '0x0', input: '0x' }, buyRc, time, sym)
  assert.equal(buyEv.kind, 'buy')
  assert.equal(buyEv.protocol, 'Relay')
  assert.equal(buyEv.peerLabel, 'Relay Router')
  assert.equal(buyEv.legs.length, 2)
  assert.equal(buyEv.legs[0].symbol, 'USDC')
  assert.equal(buyEv.legs[0].amount, '-2993')
  assert.equal(buyEv.legs[1].symbol, 'MEME')

  // 3. Flap dividend distribution -> claim (分红/领奖)
  const claimRc = {
    ...rc,
    logs: [
      log(meme, flapDist, a, 17n * 10n ** 16n),
      {
        address: flapDist,
        topics: ['0xb4f84034f421f03a9c4364810c8787355d32df2e0d63d0f568bf54ea91736db8', topic(meme)],
        data: '0x000000000000000000000000' + a.slice(2),
      },
    ],
  }
  const [claimEv] = await decode('bsc', new Set([a]), { from: b, to: flapDist, value: '0x0', input: '0x' }, claimRc, time, sym)
  assert.equal(claimEv.kind, 'claim')
  assert.equal(claimEv.peerLabel, 'Flap Dividend Distributor')

  // 4. Aave V3 Borrow & Repay
  const borrowTopic = '0x' + (await import('../src/vendor/js-sha3.cjs')).default.keccak256('Borrow(address,address,address,uint256,uint8,uint256,uint16)')
  const repayTopic = '0x' + (await import('../src/vendor/js-sha3.cjs')).default.keccak256('Repay(address,address,address,uint256,bool)')
  const borrowRc = {
    ...rc,
    logs: [
      log(usd, aavePool, a, 5000000000n),
      { address: aavePool, topics: [borrowTopic], data: '0x' },
    ],
  }
  const [borrowEv] = await decode('eth', new Set([a]), { from: a, to: aavePool, value: '0x0', input: '0x' }, borrowRc, time, lookup)
  assert.equal(borrowEv.kind, 'borrow')
  assert.equal(borrowEv.protocol, 'Aave V3')

  const repayRc = {
    ...rc,
    logs: [
      log(usd, a, aavePool, 5000000000n),
      { address: aavePool, topics: [repayTopic], data: '0x' },
    ],
  }
  const [repayEv] = await decode('eth', new Set([a]), { from: a, to: aavePool, value: '0x0', input: '0x' }, repayRc, time, lookup)
  assert.equal(repayEv.kind, 'repay')
  assert.equal(repayEv.protocol, 'Aave V3')
})
test('token icons match strictly by chain + contract and flag spoofed symbols', async () => {
  const { tokenIcon, verifiedIconKey, isSpoofToken } = await import('../web/art.js')
  assert.equal(verifiedIconKey('eth', 'native'), 'ETH')
  assert.equal(verifiedIconKey('eth', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'), 'USDC')
  assert.equal(isSpoofToken('eth', 'native', 'ETH'), false)
  assert.equal(isSpoofToken('eth', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'USDC'), false)
  // Fake ETH and fake USDC contracts must NEVER get official icons
  const fakeEth = '0x0923a3c1c705cd1ecda3d5c4e8c91d395d02f4db'
  const fakeUsdc = '0x1111111111111111111111111111111111111111'
  assert.equal(verifiedIconKey('eth', fakeEth), '')
  assert.equal(verifiedIconKey('eth', fakeUsdc), '')
  assert.equal(verifiedIconKey('bsc', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'), '')
  assert.equal(isSpoofToken('eth', fakeEth, 'ETH'), true)
  assert.equal(isSpoofToken('eth', fakeUsdc, 'USDC'), true)
  assert.equal(isSpoofToken('eth', fakeEth, 'Е\u206fΤН\u206f'), true)
  assert(!tokenIcon('eth', fakeEth, 'ETH').includes('#627ff1'))
  assert(!tokenIcon('eth', fakeUsdc, 'USDC').includes('#2677cd'))
  assert(tokenIcon('eth', 'native', 'ETH').includes('#627ff1'))
  assert(tokenIcon('eth', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'USDC').includes('#2677cd'))
  // HyperEVM & Robinhood official tokens
  assert.equal(verifiedIconKey('hyper', 'native'), 'HYPE')
  assert.equal(verifiedIconKey('hyper', '0x5555555555555555555555555555555555555555'), 'HYPE')
  assert.equal(verifiedIconKey('hyper', '0xb8ce59fc3717ada4c02eadf9682a9e934f625ebb'), 'USDT')
  assert.equal(verifiedIconKey('robin', '0x5fc5360d0400a0fd4f2af552add042d716f1d168'), 'USDG')
  assert.equal(isSpoofToken('robin', fakeUsdc, 'USDG'), true)
})
test('per-wallet custom chains filter watchlists across HyperEVM and Robinhood', () => {
  const db = open(':memory:', () => {}, false)
  db.update('add', {
    rows: [
      { address: a, label: 'custom', chains: ['eth', 'robin'] },
      { address: b, label: 'all_evm' },
      { address: sol, label: 'solana_w' },
    ],
  })
  assert.equal(db.watch('eth').has(a), true)
  assert.equal(db.watch('robin').has(a), true)
  assert.equal(db.watch('hyper').has(a), false)
  assert.equal(db.watch('bsc').has(a), false)
  for (const c of ['eth', 'bsc', 'base', 'arb', 'hyper', 'robin']) {
    assert.equal(db.watch(c).has(b), true)
  }
  assert.equal(db.watch('sol').has(sol), true)
  assert.equal(db.watch('hyper').has(sol), false)
  db.update('chains', { addresses: [b], chains: ['hyper', 'robin'] })
  assert.equal(db.watch('hyper').has(b), true)
  assert.equal(db.watch('eth').has(b), false)
  assert.equal(db.commit(null, null, [{ ...ev, chain: 'bsc', address: a, hash: 'skip1' }]), 0)
  assert.equal(db.commit(null, null, [{ ...ev, chain: 'robin', address: a, hash: 'ok1' }]), 1)
  db.close()
})
test('Solana deep decoder classifies Pump.fun, Jupiter, Kamino, Meteora and peer transfers', () => {
  const memeMint = 'Meme111111111111111111111111111111111111111'
  const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  const wsolMint = 'So11111111111111111111111111111111111111112'
  const wallet = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
  const peerAddr = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin'

  // 1. Pump.fun buy via WSOL with 0.002 SOL ATA rent dust stripped -> buy
  const pumpTx = {
    slot: 100,
    blockTime: time,
    transaction: {
      signatures: ['sigPump'],
      message: {
        accountKeys: [{ pubkey: wallet }, { pubkey: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P' }],
        instructions: [],
      },
    },
    meta: {
      fee: 5000,
      preBalances: [5_000_000_000, 0],
      postBalances: [4_997_955_000, 0], // -2,040,000 lamports (~0.00204 SOL rent)
      preTokenBalances: [{ owner: wallet, mint: wsolMint, uiTokenAmount: { amount: '1000000000', decimals: 9 } }],
      postTokenBalances: [
        { owner: wallet, mint: wsolMint, uiTokenAmount: { amount: '0', decimals: 9 } },
        { owner: wallet, mint: memeMint, uiTokenAmount: { amount: '500000000', decimals: 6 } },
      ],
      logMessages: [
        'Program 6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P invoke [1]',
        'Program log: Instruction: Buy',
      ],
    },
  }
  const e1 = decodeSol(wallet, pumpTx)
  assert.equal(e1.kind, 'buy')
  assert.equal(e1.protocol, 'Pump.fun')
  assert.equal(e1.peerLabel, 'Pump.fun')
  assert.equal(e1.legs.length, 2)

  // 2. Kamino Lend borrow
  const kaminoTx = {
    slot: 101,
    blockTime: time,
    transaction: {
      signatures: ['sigKamino'],
      message: {
        accountKeys: [{ pubkey: wallet }, { pubkey: 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD' }],
        instructions: [],
      },
    },
    meta: {
      fee: 5000,
      preBalances: [1_000_000_000, 0],
      postBalances: [999_995_000, 0],
      preTokenBalances: [],
      postTokenBalances: [{ owner: wallet, mint: usdcMint, uiTokenAmount: { amount: '250000000', decimals: 6 } }],
      logMessages: [
        'Program KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD invoke [1]',
        'Program log: Instruction: BorrowObligationLiquidity',
      ],
    },
  }
  const e2 = decodeSol(wallet, kaminoTx)
  assert.equal(e2.kind, 'borrow')
  assert.equal(e2.protocol, 'Kamino')

  // 3. Meteora DLMM AddLiquidity -> lp_add
  const lpTx = {
    slot: 102,
    blockTime: time,
    transaction: {
      signatures: ['sigLp'],
      message: {
        accountKeys: [{ pubkey: wallet }, { pubkey: 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo' }],
        instructions: [],
      },
    },
    meta: {
      fee: 5000,
      preBalances: [2_000_000_000, 0],
      postBalances: [1_000_000_000 - 5000, 0],
      preTokenBalances: [],
      postTokenBalances: [],
      logMessages: ['Program log: Instruction: AddLiquidityByStrategy'],
    },
  }
  const e3 = decodeSol(wallet, lpTx)
  assert.equal(e3.kind, 'lp_add')
  assert.equal(e3.protocol, 'Meteora')

  // 4. Plain transfer peer extraction
  const xferTx = {
    slot: 103,
    blockTime: time,
    transaction: {
      signatures: ['sigXfer'],
      message: {
        accountKeys: [{ pubkey: wallet }, { pubkey: peerAddr }],
        instructions: [{ parsed: { type: 'transfer', info: { source: wallet, destination: peerAddr, lamports: 100000000 } } }],
      },
    },
    meta: {
      fee: 5000,
      preBalances: [1_000_000_000, 0],
      postBalances: [899_995_000, 100_000_000],
      preTokenBalances: [],
      postTokenBalances: [],
    },
  }
  const e4 = decodeSol(wallet, xferTx)
  assert.equal(e4.kind, 'out')
  assert.equal(e4.peer, peerAddr)
})
test('New Trades, Multi Buys, MC/Age filters, multi-kind and spam suppression work end-to-end', async () => {
  const db = open(':memory:', () => {}, true)
  db.update('add', { rows: [{ address: a, label: 'w1' }, { address: b, label: 'w2' }] })
  const tokenAddr = '0x9999999999999999999999999999999999999999'
  const fakeEth = '0x0923a3c1c705cd1ecda3d5c4e8c91d395d02f4db'
  const t0 = Math.floor(Date.now() / 1000) + 10
  const buy1 = {
    chain: 'eth',
    hash: 'b1',
    address: a,
    kind: 'buy',
    legs: [
      { id: usd, symbol: 'USDC', amount: '-500', quote: true },
      { id: tokenAddr, symbol: 'ALPHA', amount: '10000', quote: false },
    ],
    time: t0,
    height: 10,
    usd: 500,
    tokenMeta: { id: tokenAddr, mc: 320000, created: t0 - 3600 * 5, liquidity: 50000, dex: 'uniswap' },
  }
  const buy2 = { ...buy1, hash: 'b2', time: t0 + 10, height: 11 } // repeat buy by wallet a
  const buy3 = { ...buy1, hash: 'b3', address: b, time: t0 + 20, height: 12 } // wallet b buys same token -> multiBuys=2
  const spoofEv = {
    chain: 'eth',
    hash: 'sp1',
    address: a,
    kind: 'out',
    legs: [{ id: fakeEth, symbol: 'ETH', amount: '-100' }],
    time: t0 + 30,
    height: 13,
    usd: null,
  }
  const dustEv = {
    chain: 'eth',
    hash: 'd1',
    address: a,
    kind: 'in',
    legs: [{ id: 'native', symbol: 'ETH', amount: '0.000000001' }],
    time: t0 + 35,
    height: 14,
    usd: 0.000003,
  }
  db.commit(null, null, [buy1, buy2, buy3, spoofEv, dustEv])
  // New trades (only first buy per wallet: buy1 and buy3)
  const newT = db.feed({ newTrades: '1' }).items
  assert.deepEqual(newT.map((x) => x.hash).sort(), ['b1', 'b3'])
  // Multi buys (2 distinct wallets bought tokenAddr within 24h)
  const multiT = db.feed({ multiBuys: '1' }).items
  assert.equal(multiT.length, 3)
  assert.equal(multiT[0].multiBuys, 2)
  // Spam filter hides spoofEv and dustEv
  assert.equal(db.feed({ hideSpam: '1' }).items.length, 3)
  assert.equal(db.feed({ hideSpam: '0' }).items.length, 5)
  // MC + Token Age + multi-kind filter
  assert.equal(db.feed({ kind: 'buy,sell', minMc: 100000, maxMc: 500000, maxAge: 24 }).items.length, 3)
  assert.equal(db.feed({ maxAge: 2 }).items.length, 0)
  // Pricing attaches DexScreener tokenMeta (MC + created) even when DefiLlama prices the USDC quote leg
  const swapEv = {
    chain: 'eth',
    hash: 'p1',
    address: a,
    kind: 'buy',
    legs: [
      { id: usd, symbol: 'USDC', amount: '-100', quote: true },
      { id: tokenAddr, symbol: 'ALPHA', amount: '500', quote: false },
    ],
    time: Math.floor(Date.now() / 1000) - 5,
    height: 15,
    usd: null,
  }
  await price([swapEv], async (url) => {
    if (url.includes('coins.llama.fi')) {
      return { ok: true, json: async () => ({ coins: { ['ethereum:' + usd]: { price: 1, timestamp: swapEv.time } } }) }
    }
    if (url.includes('api.dexscreener.com')) {
      return {
        ok: true,
        json: async () => [
          {
            chainId: 'ethereum',
            baseToken: { address: tokenAddr, symbol: 'ALPHA' },
            quoteToken: { address: usd },
            priceUsd: '0.2',
            liquidity: { usd: 80000 },
            volume: { h1: 20000, m5: 500 },
            pairAddress: '0xpair',
            dexId: 'uniswap',
            marketCap: 450000,
            fdv: 450000,
            pairCreatedAt: (swapEv.time - 7200) * 1000,
          },
        ],
      }
    }
    return { ok: false, status: 404 }
  })
  assert.equal(swapEv.usd, 100)
  assert.equal(swapEv.tokenMeta?.mc, 450000)
  assert.equal(swapEv.tokenMeta?.created, swapEv.time - 7200)
  db.close()
})
test('per-wallet custom monitoring prefs, alert profiles, feed filtering and alert gating', () => {
  const db = open(':memory:', () => {}, true)
  db.update('add', { rows: [{ address: a, label: 'whale' }, { address: b, label: 'noisy' }] })
  db.update('rule', { name: 'All TG' })

  // Create reusable alert profile and bulk-apply to wallet a
  db.update('profile', {
    name: 'Smart Whale',
    chains: ['eth', 'base'],
    tg: true,
    inApp: true,
    filterFeed: true,
    kinds: ['buy'],
    minUsd: 500,
    newTradeOnly: true,
    tokenFilter: true,
    tokens: ['ALPHA'],
  })
  const prof = db.config().profiles[0]
  assert.equal(prof.name, 'Smart Whale')
  db.update('applyProfile', { addresses: [a], profileId: prof.id })
  const wa = db.config().wallets.find((w) => w.address === a)
  assert.deepEqual(wa.chains, ['eth', 'base'])
  assert.equal(wa.prefs.minUsd, 500)
  assert.equal(wa.prefs.newTradeOnly, true)
  assert.equal(wa.prefs.filterFeed, true)

  // Mute wallet b completely for in-app & TG
  db.update('edit', {
    rows: [{ address: b, label: 'noisy', group: '', prefs: { tg: false, inApp: false } }],
  })

  const t0 = Math.floor(Date.now() / 1000) + 10
  const alpha = '0x8888888888888888888888888888888888888888'
  const beta = '0x7777777777777777777777777777777777777777'
  const events = [
    // Matches wallet a profile: first buy of ALPHA >= $500
    { chain: 'eth', hash: 'm1', address: a, kind: 'buy', legs: [{ id: usd, symbol: 'USDC', amount: '-800', quote: true }, { id: alpha, symbol: 'ALPHA', amount: '100', quote: false }], time: t0, height: 1, usd: 800 },
    // Repeat buy of ALPHA -> fails newTradeOnly
    { chain: 'eth', hash: 'm2', address: a, kind: 'buy', legs: [{ id: usd, symbol: 'USDC', amount: '-900', quote: true }, { id: alpha, symbol: 'ALPHA', amount: '110', quote: false }], time: t0 + 10, height: 2, usd: 900 },
    // Buy of BETA -> fails tokenFilter
    { chain: 'eth', hash: 'm3', address: a, kind: 'buy', legs: [{ id: usd, symbol: 'USDC', amount: '-900', quote: true }, { id: beta, symbol: 'BETA', amount: '110', quote: false }], time: t0 + 20, height: 3, usd: 900 },
    // Small buy of ALPHA < $500 -> fails minUsd (and also repeat)
    { chain: 'eth', hash: 'm4', address: a, kind: 'buy', legs: [{ id: usd, symbol: 'USDC', amount: '-100', quote: true }, { id: alpha, symbol: 'ALPHA', amount: '10', quote: false }], time: t0 + 30, height: 4, usd: 100 },
    // Wallet b event -> visible in feed (filterFeed=false), but walletAlert=false and no TG job
    { chain: 'eth', hash: 'm5', address: b, kind: 'buy', legs: [{ id: usd, symbol: 'USDC', amount: '-1000', quote: true }, { id: alpha, symbol: 'ALPHA', amount: '100', quote: false }], time: t0 + 40, height: 5, usd: 1000 },
  ]
  db.commit(null, null, events)

  // Only m1 should schedule a Telegram job!
  assert.equal(db.pending(), 1)
  const j = db.job()
  assert.equal(j.event.hash, 'm1')
  assert.equal(j.send, true)

  // Feed filters out m2/m3/m4 for wallet a (filterFeed=true), keeps m1 (walletAlert=true) and m5 (walletAlert=false)
  const feedItems = db.feed().items
  assert.deepEqual(feedItems.map((x) => x.hash), ['m5', 'm1'])
  assert.equal(feedItems.find((x) => x.hash === 'm1').walletAlert, true)
  assert.equal(feedItems.find((x) => x.hash === 'm5').walletAlert, false)

  // Removing profile clears profileId without erasing wallet prefs
  db.update('removeProfile', { id: prof.id })
  assert.equal(db.config().profiles.length, 0)
  const waAfter = db.config().wallets.find((w) => w.address === a)
  assert.equal(waAfter.prefs.profileId, '')
  assert.equal(waAfter.prefs.minUsd, 500)
  db.close()
})
test('scoped chain + token/contract rules isolate chain activity and bypass minUsd/spam for early unpriced tokens', () => {
  const db = open(':memory:', () => {}, true)
  const earlyUni = '0xfa7f8980b0f1e64a2062791cc3b0871572f1f7f0'
  const vaultContract = '0x5555555555555555555555555555555555555555'
  const randomArbToken = '0x6666666666666666666666666666666666666666'
  const fakeUsdc = '0x1111111111111111111111111111111111111111'

  db.update('add', {
    rows: [
      {
        address: a,
        label: 'scoped_wallet',
        chains: ['eth'], // Note: arb is NOT in chains, yet arb chainRule must auto-enable watch('arb')
        prefs: {
          tg: true,
          inApp: true,
          filterFeed: true,
          kinds: ['buy'],
          minUsd: 1000,
          chainRules: [
            { chain: 'arb', targets: ['UNI', vaultContract, 'USDC'], only: true, bypassMinUsd: true },
          ],
        },
      },
    ],
  })
  db.update('rule', { name: 'Global Whale TG', min: 1000 })

  // 1. Adding an arb chainRule automatically includes the wallet in watch('arb')
  assert.equal(db.watch('eth').has(a), true)
  assert.equal(db.watch('arb').has(a), true)
  assert.equal(db.watch('bsc').has(a), false)

  const t0 = Math.floor(Date.now() / 1000) + 10
  const events = [
    // Early unpriced UNI transfer on Arbitrum (usd=null, kind='in') -> MUST pass & bypass minUsd/spam/kinds!
    {
      chain: 'arb',
      hash: 'arb_uni_early',
      address: a,
      kind: 'in',
      legs: [{ id: earlyUni, symbol: 'UNI', amount: '500' }],
      time: t0,
      height: 100,
      usd: null,
    },
    // Unrelated $50,000 swap on Arbitrum -> MUST be blocked by arb only:true rule!
    {
      chain: 'arb',
      hash: 'arb_other_big',
      address: a,
      kind: 'buy',
      legs: [
        { id: 'native', symbol: 'ETH', amount: '-15', quote: true },
        { id: randomArbToken, symbol: 'OTHER', amount: '100000', quote: false },
      ],
      time: t0 + 10,
      height: 101,
      usd: 50000,
    },
    // Contract interaction on Arbitrum matching vaultContract via e.to -> MUST pass!
    {
      chain: 'arb',
      hash: 'arb_vault_call',
      address: a,
      kind: 'deposit',
      to: vaultContract,
      legs: [{ id: randomArbToken, symbol: 'OTHER', amount: '-10' }],
      time: t0 + 20,
      height: 102,
      usd: 0.5,
    },
    // Fake spoofed USDC on Arbitrum -> MUST NOT match symbol 'USDC'
    {
      chain: 'arb',
      hash: 'arb_fake_usdc',
      address: a,
      kind: 'in',
      legs: [{ id: fakeUsdc, symbol: 'USDC', amount: '999999' }],
      time: t0 + 25,
      height: 103,
      usd: null,
    },
    // Normal $2,500 ETH buy -> Ethereum has no chainRule, so normal ETH monitoring works!
    {
      chain: 'eth',
      hash: 'eth_big_buy',
      address: a,
      kind: 'buy',
      legs: [
        { id: usd, symbol: 'USDC', amount: '-2500', quote: true },
        { id: b, symbol: 'GEM', amount: '100', quote: false },
      ],
      time: t0 + 30,
      height: 104,
      usd: 2500,
    },
    // Small $200 ETH buy -> hidden by wallet's minUsd: 1000 + filterFeed: true
    {
      chain: 'eth',
      hash: 'eth_small_buy',
      address: a,
      kind: 'buy',
      legs: [
        { id: usd, symbol: 'USDC', amount: '-200', quote: true },
        { id: b, symbol: 'GEM', amount: '8', quote: false },
      ],
      time: t0 + 40,
      height: 105,
      usd: 200,
    },
  ]

  // Only 4 events should be committed (arb_other_big and arb_fake_usdc blocked at ingestion!)
  assert.equal(db.commit(null, null, events), 4)

  // Feed with hideSpam=1 AND global min=1000 STILL shows early unpriced UNI, vaultContract call, and eth_big_buy!
  const items = db.feed({ hideSpam: '1', min: 1000 }).items
  assert.deepEqual(
    items.map((x) => x.hash),
    ['eth_big_buy', 'arb_vault_call', 'arb_uni_early'],
  )
  const uniItem = items.find((x) => x.hash === 'arb_uni_early')
  assert.equal(uniItem.spam, false)
  assert.equal(uniItem.watchHit, true)
  assert.equal(uniItem.walletAlert, true)
  assert.equal(items.find((x) => x.hash === 'eth_big_buy').watchHit, false)

  // Telegram jobs: arb_uni_early, arb_vault_call (both bypassed min:1000!), and eth_big_buy = 3 jobs
  assert.equal(db.pending(), 3)
  db.close()
})
test('UI i18n defaults to English, sorts languages alphabetically, and translates actions & backend errors', async () => {
  const i18n = await import('../web/i18n.js')
  assert.equal(i18n.DEFAULT_LANG, 'en')
  assert.equal(i18n.getLang(), 'en')
  const labels = i18n.LANGUAGES.map((l) => l.label)
  const sorted = [...labels].sort((a, b) => a.localeCompare(b, 'en'))
  assert.deepEqual(labels, sorted)
  assert.ok(i18n.LANGUAGES.length >= 10)
  assert.equal(i18n.t('pageFeed'), 'Live Feed')
  assert.equal(i18n.actionLabel('buy'), 'Buy')
  assert.equal(i18n.translateBackendText('eth_getLogs · 请求过快 (HTTP 429)'), 'eth_getLogs · Rate limited (HTTP 429)')
  assert.equal(i18n.translateBackendText('PF 结算路由'), 'PF Settlement Router')
  assert.equal(i18n.translateBackendText('经由 PF 成交结算'), 'Settled via PF')

  i18n.setLang('zh-CN')
  assert.equal(i18n.t('pageFeed'), '实时动态')
  assert.equal(i18n.actionLabel('buy'), '买入')
  assert.equal(i18n.translateBackendText('区块扫描'), '区块扫描')
  assert.equal(i18n.translateBackendText('PF Settlement Router'), 'PF 结算路由')
  assert.equal(i18n.translateBackendText('Settled via PF'), '经由 PF 成交结算')

  i18n.setLang('ja')
  assert.equal(i18n.t('pageFeed'), 'ライブフィード')
  assert.equal(i18n.actionLabel('buy'), '購入')

  // Reset back to default
  i18n.setLang('invalid-code')
  assert.equal(i18n.getLang(), 'en')
})
test('third-party swap + airdrop spray stays Receive (never false Buy) and minUsd filters Feed by default', async () => {
  const wbnb = '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c'
  const meme = '0x9e8187936953420bf3b6b9e36b7568b21b807777'
  const bot = '0x80c83995fa87b20671b436aaa3a5211c02c1152e'
  const batchContract = '0xcf4ee25035cf883895110f367f5ba8172416a7f9'
  const distributor = '0xef8463e68b20d3afcc71f95555718a7ea20e14d8'
  const pair = '0xad055fa7778c6e86fdfd0d76b07ffc654c850233'
  const pRouter = '0x10ed43c718714eb63d5aa57b78b54704e256024e'
  const victim1 = '0x28816c4c4792467390c90e5b426f198570e29307'
  const victim2 = '0x01db37579e55ce13f4504019025e36047bdad845'
  const victim3 = '0xaf250f07651b1ded6d1a2d00f2a8770445b26862'
  const sha3Mod = (await import('../src/vendor/js-sha3.cjs')).default
  const swapV2Topic = '0x' + sha3Mod.keccak256('Swap(address,uint256,uint256,uint256,uint256,address)')
  const wbnbDepTopic = '0x' + sha3Mod.keccak256('Deposit(address,uint256)')
  const sym = async (id) => (id === wbnb ? { d: 18, symbol: 'WBNB' } : { d: 18, symbol: 'MEME' })

  // 1. Third-party bot buys meme with WBNB and airdrops to victim1, victim2, victim3 in same tx
  const sprayRc = {
    ...rc,
    logs: [
      { address: wbnb, topics: [wbnbDepTopic, topic(pRouter)], data: '0x' + (5306585510989243n).toString(16).padStart(64, '0') },
      log(wbnb, pRouter, pair, 5306585510989243n),
      log(meme, pair, distributor, 200000n * 10n ** 18n),
      { address: pair, topics: [swapV2Topic, topic(pRouter), topic(distributor)], data: '0x' },
      log(meme, distributor, victim1, 50762n * 10n ** 18n),
      log(meme, distributor, victim2, 50762n * 10n ** 18n),
      log(meme, distributor, victim3, 50762n * 10n ** 18n),
    ],
  }
  const evs = await decode(
    'bsc',
    new Set([victim1, victim2]),
    { from: bot, to: batchContract, value: '0x0', input: '0xc39b4b6b' },
    sprayRc,
    time,
    sym,
  )
  assert.equal(evs.length, 2)
  for (const e of evs) {
    assert.equal(e.kind, 'in')
    assert.equal(e.legs.length, 1)
    assert.equal(e.legs[0].id, meme)
    assert.equal(e.protocol, undefined)
  }

  // 2. Third-party buys directly via PancakeSwap V2 Router with recipient=victim1 -> still Receive, not Buy
  const giftRc = {
    ...rc,
    logs: [
      { address: wbnb, topics: [wbnbDepTopic, topic(pRouter)], data: '0x' + (10n ** 16n).toString(16).padStart(64, '0') },
      log(wbnb, pRouter, pair, 10n ** 16n),
      log(meme, pair, victim1, 1000n * 10n ** 18n),
      { address: pair, topics: [swapV2Topic, topic(pRouter), topic(victim1)], data: '0x' },
    ],
  }
  const [giftEv] = await decode(
    'bsc',
    new Set([victim1]),
    { from: bot, to: pRouter, value: '0x' + (10n ** 16n).toString(16), input: '0x7ff36ab5' },
    giftRc,
    time,
    sym,
  )
  assert.equal(giftEv.kind, 'in')
  assert.equal(giftEv.legs.length, 1)

  // 3. Per-wallet minUsd=100 filters Live Feed by default (filterFeed defaults to true)
  const db = open(':memory:', () => {}, false)
  db.update('add', {
    rows: [{ address: victim1, label: 'Public', prefs: { minUsd: 100 } }],
  })
  const t0 = Math.floor(Date.now() / 1000) + 10
  db.commit(null, null, [
    { chain: 'bsc', hash: 'low48', address: victim1, kind: 'in', legs: [{ id: meme, symbol: 'YIYI', amount: '44' }], time: t0, height: 1, usd: 48.35 },
    { chain: 'bsc', hash: 'high250', address: victim1, kind: 'in', legs: [{ id: meme, symbol: 'YIYI', amount: '250' }], time: t0 + 1, height: 2, usd: 250 },
  ])
  const feedItems = db.feed().items
  assert.deepEqual(feedItems.map((x) => x.hash), ['high250'])
  db.close()
})
