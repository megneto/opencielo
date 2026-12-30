import { networks } from '../web/shared.js'

// Setting even one private endpoint disables all public fallbacks for that chain.
const defaults = {
  eth: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'],
  bsc: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'],
  base: ['https://base-rpc.publicnode.com', 'https://mainnet.base.org'],
  arb: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
  hyper: [
    'https://rpc.hyperliquid.xyz/evm',
    'https://rpc.hypurrscan.io',
    'https://hyperliquid-json-rpc.stakely.io',
  ],
  robin: ['https://rpc.mainnet.chain.robinhood.com'],
  sol: ['https://api.mainnet-beta.solana.com'],
}
const endpoints = (c) =>
  process.env[c.toUpperCase() + '_RPC']
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
export const urls = Object.fromEntries(
  Object.keys(defaults).map((c) => [c, endpoints(c)?.[0] || defaults[c][0]]),
)
let seq = 0
function failure(method, reason, seconds = 10) {
  return Object.assign(Error(method + ' · ' + reason), { retry: seconds })
}
async function request(url, method, params, sol, transport) {
  let r
  try {
    r = await transport(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ method, params, jsonrpc: '2.0', id: ++seq }),
      signal: AbortSignal.timeout(sol ? 12500 : 9000),
    })
  } catch (e) {
    throw failure(
      method,
      e.name === 'TimeoutError'
        ? '请求超时'
        : e.cause?.code === 'ENOTFOUND'
          ? '域名解析失败'
          : '网络连接失败',
    )
  }
  if (!r.ok) {
    await r.body?.cancel().catch(() => {})
    if (r.status === 429) {
      const raw = r.headers?.get('retry-after')
      const delay = Number(raw) || Math.ceil((Date.parse(raw) - Date.now()) / 1000) || 60
      throw failure(method, '请求过快 (HTTP 429)', Math.max(30, delay))
    }
    throw failure(
      method,
      [401, 403].includes(r.status) ? '鉴权失败 (HTTP ' + r.status + ')' : 'HTTP ' + r.status,
      30,
    )
  }
  let obj
  try {
    const raw = await r.text()
    obj = sol
      ? JSON.parse(raw, (k, v, ctx) =>
          typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v) ? ctx.source : v,
        )
      : JSON.parse(raw)
  } catch {
    throw failure(method, '响应不完整或不是 JSON')
  }
  if (obj?.error) {
    const { message = '', code } = obj.error
    const tag = ' (RPC ' + (Number.isInteger(code) ? code : '?') + ')'
    if (/usage limit|quota|exhausted|monthly limit/i.test(message))
      throw failure(method, '节点额度已用完' + tag, 900)
    if (/rate.limit|too many|limit exceeded/i.test(message)) throw failure(method, '请求受限' + tag, 60)
    if (
      method === 'eth_getLogs' &&
      (code === -32000 || code === -32602) &&
      /query spans|exceeds limit|block range|too large|more than \d+ results|max block range/i.test(message)
    )
      throw Object.assign(failure(method, '日志查询跨度过大' + tag, 0), { rangeLimit: true })
    if ([-32701, -32601].includes(code)) throw failure(method, '不支持此查询' + tag, 300)
    if (method === 'eth_call' && (code === 3 || /revert|invalid opcode/i.test(message)))
      throw failure(method, '合约调用回退', 0)
    throw failure(method, '节点拒绝请求' + tag)
  }
  if (obj?.result == null) throw failure(method, '数据尚未就绪', 2)
  if (['eth_blockNumber', 'eth_chainId'].includes(method) && !/^0x[\da-f]+$/i.test(obj.result))
    throw failure(method, '节点数据格式错误')
  return obj.result
}
export function rpcFor(chain, config = {}) {
  const custom = config.endpoints || endpoints(chain)
  const list = custom?.length ? custom : defaults[chain]
  const nodes = list.map((url, i) => ({ url, i, until: 0, ready: null }))
  const clock = config.now || Date.now
  const sol = chain === 'sol'
  let active = 0,
    calls = 0,
    changes = 0,
    issue = '',
    at = 0
  // Reserve request start times per client, without waiting on the previous response.
  const interval = config.maxRps > 0 ? Math.ceil(1000 / config.maxRps) : 0
  let nextRequest = 0
  async function raw(node, method, params = []) {
    if (interval) {
      const now = clock()
      const start = Math.max(now, nextRequest)
      nextRequest = start + interval
      if (start > now) await sleep(start - now)
      if (node.until > clock()) throw failure(method, '节点冷却中', Math.ceil((node.until - clock()) / 1000))
    }
    calls++
    return request(node.url, method, params, sol, config.transport || fetch)
  }
  async function rpc(method, params = []) {
    let error
    const start = active
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[(start + i) % nodes.length]
      if (node.until > clock()) continue
      try {
        if (!sol) {
          node.ready ??= raw(node, 'eth_chainId').then((id) => {
            if (Number(id) !== networks[chain][3]) throw failure('eth_chainId', '网络不符', 1800)
            return id
          })
          const id = await node.ready
          if (method === 'eth_chainId') return id
        }
        const v = await raw(node, method, params)
        if (active !== node.i && nodes[active].until > clock()) {
          active = node.i
          changes++
        }
        return v
      } catch (e) {
        if (sol || e.retry === 0) throw e
        error = e
        node.ready = null
        if (method === 'eth_call' && ![60, 900].includes(e.retry)) throw e
        node.until = clock() + 1000 * (e.retry || 10)
        issue = safeError(e)
        at = clock()
      }
    }
    const delay = Math.max(1, Math.ceil((Math.min(...nodes.map((n) => n.until)) - clock()) / 1000))
    throw failure(method, (error?.message || issue || '节点冷却中').replace(method + ' · ', ''), delay)
  }
  rpc.info = () => ({
    calls,
    provider: custom?.length ? '自定义节点 ' + (active + 1) : new URL(nodes[active].url).hostname,
    switches: changes,
    lastIssue: issue,
    issueAt: at,
  })
  // Small watchlists can skip almost all log requests using header blooms,
  // except ultra-fast chains (e.g. Robinhood ~10 blocks/s) where per-block scanning triggers 429s.
  rpc.local =
    !sol &&
    (process.env.EVM_MODE === 'local' ||
      (!custom?.length && chain !== 'robin' && process.env.EVM_MODE !== 'logs'))
  return rpc
}
export async function pool(items, n, fn) {
  let i = 0
  const results = []
  async function run() {
    while (i < items.length) {
      const j = i++
      results[j] = await fn(items[j])
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run))
  return results
}
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)))
export const hex = (n) => '0x' + n.toString(16)
export const safeError = (e) =>
  /^(eth_|get[A-Z]|网络|区块|RPC |WebSocket|历史|同步|节点|交易)/.test(e.message)
    ? e.message.slice(0, 90)
    : '网络超时或数据格式异常'
