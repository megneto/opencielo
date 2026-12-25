import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { open } from '../src/db.js'
import { alchemy, subscriptions, signedEvents, endpoint } from '../src/alchemy.js'
import { runSol, heliusURL } from '../src/sol.js'
import { deliver } from '../src/telegram.js'
import { budget, repairSeconds } from '../src/budget.js'
import { valid, normalize } from '../src/keys.js'
test('official RPC URLs resolve to keys only, no redirection or duplicate key parameters', () => {
  const k = 'HELIUS_API_KEY'
  const h = 'https://mainnet.helius-rpc.com/?api-key=test_key_1'
  assert.equal(normalize(k, h), 'test_key_1')
  assert.equal(normalize(k, h + '&api-key=other_token'), '')
  assert.equal(normalize(k, h.replace('.com/', '.com.invalid/')), '')
  assert.equal(normalize(k, h.replace('https:', 'http:')), '')
  assert.equal(normalize(k, '  test_key_1 '), 'test_key_1')
  assert.equal(
    normalize('ALCHEMY_API_KEY', 'wss://eth-mainnet.g.alchemy.com/v2/test_key_2'),
    'test_key_2',
  )
  assert.equal(normalize('ALCHEMY_API_KEY', h), '')
})

process.env.PRICES = '0'
process.env.SOL_INDEXED = '0'
const address = '0x' + 'ab'.repeat(20),
  to = '0x' + '11'.repeat(20),
  hash = '0x' + '12'.repeat(32)
const sol = 'So11111111111111111111111111111111111111112'
const secret = 'mock-KEY-123456789'
function store(a = address) {
  const events = []
  const db = open(':memory:', (e) => events.push(e), true)
  db.update('add', { rows: [{ address: a }] })
  db.update('rule', { name: 'all' })
  return { db, events }
}
class MockSocket {
  static instances = []
  constructor(url) {
    this.url = url
    this.readyState = 1
    this.sent = []
    MockSocket.instances.push(this)
    queueMicrotask(() => this.onopen())
  }
  send(s) {
    const msg = JSON.parse(s)
    this.sent.push(msg)
    this.emit({ id: msg.id, result: 's' + msg.id })
  }
  emit(msg) {
    this.onmessage({ data: JSON.stringify(msg) })
  }
  close() {
    this.readyState = 3
    this.onclose?.()
  }
}
async function until(fn) {
  for (let i = 0; i < 90; i++) {
    if (fn()) return
    await sleep(50)
  }
  assert.fail('timeout')
}
const rpc = async (method) =>
  ({
    eth_getTransactionReceipt: {
      transactionHash: hash,
      status: '0x1',
      logs: [],
      blockNumber: '0x7',
      blockHash: '0xff',
    },
    eth_getBlockByNumber: { number: '0x7', hash: '0xff', timestamp: Math.floor(Date.now() / 1000) },
    eth_getTransactionByHash: {
      hash,
      blockHash: '0xff',
      from: address,
      to,
      value: '0xde0b6b3a7640000',
    },
  })[method]
test('key-only subscriptions filter both directions, no firehose, no credential URLs accepted', () => {
  assert.equal(valid('TG_CHAT_ID', '-1001234'), true)
  assert.equal(valid('ALCHEMY_API_KEY', 'https://bad.test'), false)
  assert.throws(() => endpoint('eth', 'x/y'))
  assert.throws(() => heliusURL('x?y'))
  assert.deepEqual(subscriptions('eth', []), [])
  for (const chain of ['eth', 'base', 'arb', 'bsc']) {
    const subs = subscriptions(chain, Array(1000).fill(address))
    assert.equal(subs.length, ['eth', 'arb'].includes(chain) ? 30 : 20)
    assert.equal(subs[0][1].topics[1].length, 100)
    assert.equal(subs[1][1].topics[2].length, 100)
    assert(!JSON.stringify(subs).includes(secret))
  }
})
test('daily counter persists within the database, rolls over UTC, adaptive free repair', () => {
  const { db } = store()
  let clock = Date.UTC(2026, 1, 2)
  const read = () => budget(db, 'sample', 9, () => clock)
  assert(read().charge(9))
  assert(!read().charge(1))
  clock += 86400000
  assert.equal(read().info().used, 0)
  for (const n of [1, 10, 100, 1000]) assert((2592000 * n) / repairSeconds(n) <= 400000)
  db.close()
})
test('Alchemy WS → receipt → feed + one Telegram job → scan reconciles without resending', async (t) => {
  delete process.env.ALCHEMY_SIGNING_ETH
  const { db, events } = store()
  const engine = alchemy(db, secret, { Socket: MockSocket, rpc })
  engine.add('eth')
  const ws = MockSocket.instances.at(-1)
  t.after(() => {
    engine.stop()
    db.close()
  })
  await until(() => engine.states.eth.active === 3)
  const emit = (id, r) =>
    ws.emit({ method: 'eth_subscription', params: { subscription: 's' + id, result: r } })
  emit(3, { transaction: { hash } })
  emit(1, { transactionHash: hash })
  await until(() => db.pending() === 1)
  assert.equal(events.filter((x) => x === 'feed').length, 1)
  const [event] = db.feed().items
  assert.equal(event.legs[0].amount, '-1')
  assert.equal(event.early, true)
  assert(Number.isSafeInteger(event.firstSeen))
  assert.equal(event.firstSource, '订阅快讯')
  assert(!JSON.stringify(engine.states).includes(secret))
  await deliver(db, {}, async (_, config) => {
    assert.match(JSON.parse(config.body).text, /可能重组/)
    return Response.json({ ok: true })
  })
  db.commit('eth', { first: 7, n: 7 }, [{ ...event, early: false }])
  emit(3, { transaction: { hash }, removed: true })
  assert.equal(db.feed().items.length, 1)
  assert(!db.feed().items[0].early)
  assert.equal(db.feed().items[0].firstSeen, event.firstSeen)
  assert.equal(db.feed().items[0].firstSource, '订阅快讯')
  assert.equal(db.pending(), 0)
})
test('signed webhooks reject tampering, wrong chain, paused wallets and replay; reorg cancels pending job', async (t) => {
  const { db } = store()
  const raw = Buffer.from(
    JSON.stringify({
      type: 'ADDRESS_ACTIVITY',
      event: { network: 'BNB_MAINNET', activity: [{ fromAddress: address, hash }] },
    }),
  )
  const sign = createHmac('sha256', secret).update(raw).digest('hex')
  assert.equal(
    signedEvents('bsc', Buffer.concat([raw, Buffer.from(' ')]), sign, secret, db.watch('bsc')),
    null,
  )
  assert.throws(() => signedEvents('eth', raw, sign, secret, db.watch('eth')))
  process.env.ALCHEMY_SIGNING_BSC = secret
  const engine = alchemy(db, secret, { rpc })
  engine.add('bsc')
  t.after(() => {
    engine.stop()
    db.close()
    delete process.env.ALCHEMY_SIGNING_BSC
  })
  assert.equal(engine.hooks.bsc(raw, 'f'.repeat(64)), 401)
  assert.equal(engine.hooks.bsc(raw, sign), 200)
  assert.equal(engine.hooks.bsc(raw, sign), 200)
  await until(() => db.pending() === 1)
  assert.equal(db.feed().items.length, 1)
  db.commit('bsc', { first: 7, n: 7 }, [])
  assert.equal(db.pending(), 0)
  assert.equal(db.feed().items.length, 0)
  db.update('pause', { addresses: [address] })
  assert.deepEqual(signedEvents('bsc', raw, sign, secret, db.watch('bsc')), [])
})
test('Helius logsSubscribe → getTransaction → SOL feed & Telegram queue, URL redacted', async (t) => {
  const { db } = store(sol)
  const status = {}
  const transport = async (url, opt) => {
    assert(url.startsWith('https://mainnet.helius-rpc.com/'))
    const { method } = JSON.parse(opt.body)
    const result =
      method === 'getSignaturesForAddress'
        ? []
        : {
            slot: 10,
            blockTime: Math.floor(Date.now() / 1000),
            transaction: { message: { accountKeys: [address, sol] }, signatures: ['sig'] },
            meta: { fee: 1, preBalances: [2000000001, 0], postBalances: [1000000000, 1000000000] },
          }
    return Response.json({ result })
  }
  const stop = runSol(db, status, { Socket: MockSocket, key: secret, transport })
  t.after(() => {
    stop()
    db.close()
  })
  const ws = MockSocket.instances.at(-1)
  await until(() => ws.sent.length)
  assert.equal(ws.sent[0].method, 'logsSubscribe')
  ws.emit({
    params: { subscription: 's1', result: { value: { signature: 'sig' }, context: { slot: 10 } } },
  })
  await until(() => db.pending() === 1)
  assert.equal(db.feed().items[0].legs[0].amount, '1')
  assert(!JSON.stringify(status).includes(secret))
})

test('disconnect resubscribes; pause removes watches and closes socket', async (t) => {
  const { db } = store()
  const engine = alchemy(db, secret, { Socket: MockSocket, rpc })
  engine.add('arb')
  t.after(() => {
    engine.stop()
    db.close()
  })
  const first = MockSocket.instances.at(-1)
  await until(() => engine.states.arb.active === 3)
  first.close()
  assert.equal(engine.states.arb.active, 0)
  await until(() => engine.states.arb.active === 3)
  const next = MockSocket.instances.at(-1)
  assert.notEqual(first, next)
  db.update('pause', { addresses: [address] })
  await until(() => next.readyState === 3)
  assert.equal(engine.states.arb.total, 0)
})
test('Alchemy daily cutoff suspends the stream and does not spend on receipt lookups', async (t) => {
  const { db } = store()
  const engine = alchemy(db, secret, { Socket: MockSocket, rpc })
  const { limit } = engine.usage()
  const m = budget(db, 'alchemy', limit)
  m.charge(limit)
  const count = MockSocket.instances.length
  db.enqueue('eth', hash)
  engine.add('eth')
  t.after(() => {
    engine.stop()
    db.close()
  })
  assert.equal(MockSocket.instances.length, count)
  assert.equal(db.queued('eth'), 1)
  assert.equal(engine.usage().used, limit)
})
