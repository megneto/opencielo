import { rpcFor, hex } from '../src/rpc.js'
import { TRANSFER, scan } from '../src/evm.js'
import { decodeSol } from '../src/sol.js'
import { price } from '../src/prices.js'
import assert from 'node:assert/strict'
async function test(chain) {
  const rpc = rpcFor(chain)
  if (chain === 'sol') {
    const sigs = await rpc('getSignaturesForAddress', [
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      { limit: 20 },
    ])
    for (const s of sigs.filter((s) => !s.err).slice(0, 3)) {
      const t = await rpc('getTransaction', [
        s.signature,
        { maxSupportedTransactionVersion: 1, encoding: 'jsonParsed' },
      ])
      for (const { owner } of t.meta.postTokenBalances) {
        const e = owner && decodeSol(owner, t)
        if (e && e.legs.some((l) => l.symbol === 'USDC')) {
          await price([e])
          console.log(JSON.stringify(e))
          return
        }
      }
    }
    throw Error('No SOL sample')
  }
  const end = Number(await rpc('eth_blockNumber')) - 12
  const logs = await rpc('eth_getLogs', [{ fromBlock: hex(end), toBlock: hex(end), topics: [TRANSFER] }])
  const log = logs.find(
    (l) =>
      l.topics.length === 3 && l.data.length === 66 && BigInt(l.data) > 0n && BigInt(l.topics[2]) > 100n,
  )
  assert(log, 'No Transfer in sample range')
  const n = Number(log.blockNumber),
    a = '0x' + log.topics[2].slice(-40)
  const { events } = await scan(chain, new Set([a]), n, n, rpc, true)
  const e = events.find((e) => e.hash === log.transactionHash)
  if (e) await price([e])
  assert(
    e?.legs.some((l) => l.id === log.address),
    'No matching wallet delta',
  )
  console.log(JSON.stringify(e))
}
await Promise.all(
  (process.argv.length > 2 ? process.argv.slice(2) : ['eth', 'base', 'arb', 'bsc', 'sol']).map((c) =>
    test(c).catch((e) => {
      console.error(c, e.message)
      process.exitCode = 1
    }),
  ),
)
