import test from 'node:test'
import assert from 'node:assert/strict'
import { rpcFor } from '../src/rpc.js'
import { possible, scan, TRANSFER } from '../src/evm.js'
import { verified, unpack, allowed } from '../cloudflare/streams.js'
import sha3 from '../src/vendor/js-sha3.cjs'
const a = '0x' + 'ab'.repeat(20),
  b = '0x' + 'bb'.repeat(20)
const response = (result) => Response.json({ jsonrpc: '2.0', id: 1, result })
test('repair pacing is local to one RPC client and does not delay live requests', async () => {
  const seen = []
  const client = (name, maxRps) => rpcFor('base', {
    maxRps,
    transport: async (_, opt) => {
      if (JSON.parse(opt.body).method === 'eth_chainId') return response('0x2105')
      seen.push(name)
      return response('0x20')
    },
  })
  const repair = client('repair', 25)
  const live = client('live')
  const started = performance.now()
  await Promise.all([repair('eth_blockNumber'), repair('eth_blockNumber'), live('eth_blockNumber')])
  assert.deepEqual(seen, ['live', 'repair', 'repair'])
  assert.ok(performance.now() - started >= 65)
})
test('quota failure checks the backup chain ID, remembers provider, never leaks URL keys', async () => {
  const seen = []
  const rpc = rpcFor('bsc', {
    endpoints: ['https://a.test/api?key=secret', 'https://b.test/key'],
    transport: async (url, opt) => {
      const method = JSON.parse(opt.body).method
      seen.push(new URL(url).hostname + method)
      if (method === 'eth_chainId') return response('0x38')
      if (url.startsWith('https://a.'))
        return Response.json({ error: { code: -32001, message: 'usage limit for secret' } })
      return response('0x20')
    },
  })
  assert.equal(await rpc('eth_blockNumber'), '0x20')
  assert.equal(await rpc('eth_blockNumber'), '0x20')
  assert.equal(rpc.info().switches, 1)
  assert.equal(rpc.info().calls, seen.length)
  assert.match(rpc.info().lastIssue, /额度/)
  assert(!JSON.stringify(rpc.info()).includes('secret'))
  assert.deepEqual(seen, [
    'a.testeth_chainId',
    'a.testeth_blockNumber',
    'b.testeth_chainId',
    'b.testeth_blockNumber',
    'b.testeth_blockNumber',
  ])
})
test('honor Retry-After and reject backup on wrong chain', async () => {
  let clock = 1,
    calls = 0
  const rpc = rpcFor('base', {
    endpoints: ['a', 'b'],
    now: () => clock,
    transport: async (url, opt) => {
      calls++
      if (JSON.parse(opt.body).method === 'eth_chainId') return response(url === 'a' ? '0x2105' : '0x1')
      if (clock === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '90' } })
      return response('0x1234')
    },
  })
  await assert.rejects(rpc('eth_blockNumber'), (e) => e.retry === 90)
  await assert.rejects(rpc('eth_blockNumber'), /网络不符/)
  assert.equal(calls, 3)
  clock += 90001
  assert.equal(await rpc('eth_blockNumber'), '0x1234')
})
test('negative bloom skips logs; possible transfer requires complete matching receipt set', async () => {
  let bloom = '0x' + '00'.repeat(256),
    receipt = []
  const topic = '0x' + '0'.repeat(24) + a.slice(2)
  assert(!possible(bloom, [topic]))
  assert(possible(null, [topic]))
  const rpc = async (m) => {
    if (m === 'eth_getBlockByNumber')
      return {
        number: 1,
        timestamp: 1,
        hash: 'h',
        transactions: [{ hash: 'tx', from: b, to: b, value: '0x0' }],
        logsBloom: bloom,
      }
    if (m === 'eth_getBlockReceipts') return receipt
    if (m === 'eth_call') return '0x0'
    throw Error(m)
  }
  rpc.local = true
  const run = () => scan('bsc', new Set([a]), 1, 1, rpc, true)
  assert.equal((await run()).events.length, 0)
  bloom = '0x' + 'ff'.repeat(256)
  await assert.rejects(run(), /回执数量/)
  receipt = [
    {
      transactionHash: 'tx',
      blockNumber: '0x1',
      blockHash: 'h',
      status: '0x1',
      logs: [
        {
          topics: [TRANSFER, '0x' + '0'.repeat(64), topic],
          data: '0x' + '0'.repeat(63) + '3',
          address: b,
        },
      ],
    },
  ]
  assert.equal((await run()).events[0].legs[0].amount, '3')
})
test('Moralis signature, confirmed only, grouping, failed txs and Telegram filters', () => {
  const team = {
    wallets: [{ address: a, label: 'x', group: 'team' }],
    rules: [{ enabled: true, group: 'team', kind: 'buy' }],
  }
  const body = {
    block: { number: '100', timestamp: '1700000000' },
    chainId: '0x38',
    confirmed: true,
    txs: [{ receiptStatus: '1', hash: 'h', value: '1000000000000000000', fromAddress: a, toAddress: b }],
    erc20Transfers: [
      {
        from: b,
        to: a,
        tokenDecimals: '6',
        tokenSymbol: 'XYZ',
        contract: b,
        transactionHash: 'h',
        value: '33000000',
      },
    ],
  }
  const raw = JSON.stringify(body),
    sig = '0x' + sha3.keccak256(raw + 'test')
  assert(verified(raw, sig, 'test'))
  assert(!verified(raw, sig, 'other'))
  assert(!verified(raw, null, 'test'))
  const [e] = unpack(body, team)
  assert.equal(e.label, 'x')
  assert.equal(e.kind, 'buy')
  assert(allowed(e, team))
  assert.deepEqual(
    e.legs.map((l) => l.amount),
    ['-1', '33'],
  )
  assert.equal(unpack({ ...body, confirmed: false }, team).length, 0)
  body.txs[0].receiptStatus = '0'
  assert.equal(unpack(body, team).length, 0)
})
test('Solana webhook does not invent SOL if only token balances are present', () => {
  const addr = 'So11111111111111111111111111111111111111112'
  const e = unpack(
    {
      chainId: 'solana_mainnet',
      confirmed: true,
      block: { slot: '12', blockTime: 100 },
      transactions: [
        {
          accountKeys: [addr],
          signature: 'sig',
          postTokenBalances: [
            { owner: addr, mint: 'token', uiTokenAmount: { amount: '132', decimals: 2 } },
          ],
        },
      ],
    },
    { wallets: [{ address: addr }] },
  )[0]
  assert.equal(e.legs.length, 1)
  assert.equal(e.legs[0].amount, '1.32')
})
test('Robinhood defaults to batch logs mode and flags eth_getLogs range limits without cooldown', async () => {
  const rpc = rpcFor('robin', {
    transport: async (_, opt) => {
      const { method } = JSON.parse(opt.body)
      if (method === 'eth_chainId') return response('0x1237')
      if (method === 'eth_getLogs')
        return Response.json({
          jsonrpc: '2.0',
          id: 1,
          error: { code: -32602, message: 'query spans 50001 blocks, but only 30000 are allowed' },
        })
      return response('0x1')
    },
  })
  assert.equal(rpc.local, false)
  await assert.rejects(
    rpc('eth_getLogs', [{}]),
    (e) => e.rangeLimit === true && e.retry === 0,
  )
  // Node must NOT be cooled down after rangeLimit error
  assert.equal(await rpc('eth_blockNumber'), '0x1')
})
test('token metadata falls back to latest block on non-archive RPCs', async () => {
  const { token } = await import('../src/evm.js')
  const calls = []
  const rpc = async (m, p) => {
    calls.push(p[1])
    if (p[1] !== 'latest') throw Error('historical state is not available')
    return p[0].data === '0x313ce567'
      ? '0x' + (6).toString(16).padStart(64, '0')
      : '0x' + Buffer.from('USDG').toString('hex').padEnd(64, '0')
  }
  const meta = await token('robin', '0x5fc5360d0400a0fd4f2af552add042d716f1d168', rpc, '0x8e36000')
  assert.equal(meta.d, 6)
  assert.equal(meta.symbol, 'USDG')
  assert.ok(calls.includes('latest'))
})
