import { open } from '../src/db.js'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
const db = open(':memory:')
const rows = Array.from({ length: 1000 }, (_, i) => ({
  address: '0x' + (10000 + i).toString(16).padStart(40, '0'),
  label: 'test' + i,
  group: 'g' + (i % 20),
}))
let t = performance.now()
db.update('add', { rows })
console.log('1000 wallets (ms)', (performance.now() - t).toFixed(2))
const time = Math.floor(Date.now() / 1000) + 1
const events = Array.from({ length: 50000 }, (_, i) => ({
  address: rows[i % 1000].address,
  hash: '0x' + i.toString(16).padStart(64, '0'),
  time,
  height: 8888,
  chain: 'eth',
  kind: 'in',
  legs: [{ id: 'native', symbol: 'ETH', amount: '0.1' }],
  usd: 250,
}))
t = performance.now()
for (let i = 0; i < events.length; i += 100) db.commit(null, null, events.slice(i, i + 100))
console.log('50000 synthetic events in memory (ms)', (performance.now() - t).toFixed(2))
assert.equal(db.stats().length, 1000)
for (const f of [{}, { group: 'g10', kind: 'in' }]) {
  const samples = []
  for (let i = 0; i < 200; i++) {
    const t = performance.now()
    const r = db.feed(f)
    samples.push(performance.now() - t)
    assert.equal(r.items.length, 60)
  }
  samples.sort((a, b) => a - b)
  console.log(f, '60-row feed median / p95 (ms)', samples[99].toFixed(3), samples[189].toFixed(3))
}
db.close()
