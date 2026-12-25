import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TRANSFER } from '../src/evm.js'
import { setTimeout as sleep } from 'node:timers/promises'

test('secured HTTP → mock RPC → SQLite → SSE → reload', { timeout: 25000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'opencielo-test-'))
  const address = '0x' + 'ab'.repeat(20),
    other = '0x' + 'cc'.repeat(20)
  let h = 10
  const rpc = http.createServer(async (req, res) => {
    let raw = ''
    for await (const c of req) raw += c
    const { id, method, params } = JSON.parse(raw)
    const log = {
      address: other,
      blockNumber: '0xa',
      transactionHash: '0x123',
      topics: [TRANSFER, '0x' + '0'.repeat(64), '0x' + '0'.repeat(24) + address.slice(2)],
      data: '0x' + '0'.repeat(63) + 'a',
    }
    const result = {
      eth_chainId: '0x1',
      eth_blockNumber: '0x' + h.toString(16),
      eth_getLogs: params[0]?.fromBlock === '0xa' ? [log] : [],
      eth_getBlockByNumber: {
        number: params[0],
        hash: 'b' + Number(params[0]),
        parentHash: 'b' + (Number(params[0]) - 1),
        timestamp: Math.floor(Date.now() / 1000),
        transactions: [],
      },
      eth_getTransactionReceipt: {
        status: '0x1',
        transactionHash: '0x123',
        blockHash: 'b10',
        blockNumber: '0xa',
        logs: [log],
      },
      eth_call: params[0]?.data === '0x313ce567' ? '0x01' : '0x',
    }[method]
    res.end(JSON.stringify({ jsonrpc: '2.0', id, result }))
  })
  rpc.listen(0, '127.0.0.1')
  await once(rpc, 'listening')
  let child, base
  const password = 'test-local-only-123456'
  const headers = {
    authorization: 'Basic ' + Buffer.from('team:' + password).toString('base64'),
    'x-opencielo': '1',
  }
  const stop = async () => {
    if (child && child.exitCode == null && child.signalCode == null) {
      const done = once(child, 'exit')
      child.kill()
      await done
    }
  }
  t.after(async () => {
    await stop()
    rpc.closeAllConnections()
    rpc.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  async function start() {
    child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], {
      windowsHide: true,
      env: {
        ...process.env,
        OPENCIELO_IGNORE_VAULT: '1',
        ALCHEMY_API_KEY: '',
        HELIUS_API_KEY: '',
        HOST: '127.0.0.1',
        PORT: '0',
        TEAM_PASSWORD: password,
        DATA_DIR: dir,
        CHAINS: 'eth',
        ETH_RPC: 'http://127.0.0.1:' + rpc.address().port,
        PRICES: '0',
        ETH_DEPTH: '0',
        TG_BOT_TOKEN: '',
        TG_CHAT_ID: '',
      },
    })
    const [line] = await once(child.stdout, 'data')
    base = line.toString().trim().split(' ').pop() + '/api/'
  }
  await start()
  assert.equal((await fetch(base + 'config')).status, 401)
  const body = JSON.stringify({ op: 'add', rows: [{ address, label: 'test' }] })
  assert.equal(
    (
      await fetch(base + 'update', {
        method: 'POST',
        headers: { authorization: headers.authorization },
        body,
      })
    ).status,
    403,
  )
  const abort = new AbortController()
  const reader = (await fetch(base + 'stream', { headers, signal: abort.signal })).body.getReader()
  assert.match(new TextDecoder().decode((await reader.read()).value), /data: config/)
  assert.equal((await fetch(base + 'update', { method: 'POST', headers, body })).status, 200)
  let text = ''
  while (!text.includes('data: feed')) text += new TextDecoder().decode((await reader.read()).value)
  abort.abort()
  const feed = async () => (await (await fetch(base + 'feed', { headers })).json()).items
  const tag = async (path) => (await (await fetch(base + path, { headers })).json()).feedTag
  const before = await tag('status')
  assert.equal(await tag('feed'), before)
  assert.equal((await feed())[0].legs[0].amount, '1')
  await stop()
  h = 11
  await start()
  await sleep(500)
  assert.notEqual(await tag('status'), before)
  assert.equal((await feed()).length, 1)
  assert.equal((await (await fetch(base + 'status', { headers })).json()).status.eth.height, 11)
})
