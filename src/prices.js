import { networks, short, isAllowance, chainType, primaryTokenLeg } from '../web/shared.js'
import { quotes, cleanSymbol } from './events.js'

const wrapped = {
  eth: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  base: '0x4200000000000000000000000000000000000006',
  arb: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
  bsc: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
  hyper: '0x5555555555555555555555555555555555555555',
  robin: '0x0bd7d308f8e1639fab988df18a8011f41eacad73',
  sol: 'So11111111111111111111111111111111111111112',
}
const normalize = (chain, id) => (chain === 'sol' ? id : id?.toLowerCase())
const network = (chain) => networks[chain][4]
const geckoNetwork = (chain) => (chain === 'eth' ? 'eth' : network(chain))
const contract = (chain, id) => (id === 'native' ? wrapped[chain] : normalize(chain, id))
const llamaId = (chain, id) =>
  id === 'native'
    ? 'coingecko:' +
      { SOL: 'solana', ETH: 'ethereum', BNB: 'binancecoin', HYPE: 'hyperliquid' }[networks[chain][1]]
    : network(chain) + ':' + normalize(chain, id)
const seconds = () => Math.floor(Date.now() / 1000)

export function eligible(e, now = seconds()) {
  return (
    e.usd == null &&
    !e.historical &&
    !isAllowance(e) &&
    e.kind !== 'multi' &&
    e.time > now - 1800 &&
    e.time <= now + 60 &&
    e.legs.some((l) => Number.isFinite(Number(l.amount)))
  )
}

// Both APIs quote the BASE token. Never infer a USD price from a symbol,
// the reverse side of a pair or an arbitrary quote-token contract.
function dexPools(chain, id, rows) {
  return rows
    .filter((r) => r?.chainId === network(chain) && normalize(chain, r.baseToken?.address) === id)
    .map((r) => ({
      price: Number(r.priceUsd),
      symbol: r.baseToken.symbol,
      quote: r.quoteToken?.address,
      liquidity: Number(r.liquidity?.usd),
      volume: Number(r.volume?.h1),
      recent: Number(r.volume?.m5),
      pair: r.pairAddress,
      dex: r.dexId,
      created: Number(r.pairCreatedAt) || null,
      mc: Number(r.marketCap) || Number(r.fdv) || null,
      fdv: Number(r.fdv) || null,
    }))
}
function geckoPools(chain, id, rows) {
  const prefix = geckoNetwork(chain) + '_'
  const address = (token) =>
    token?.data?.id?.startsWith(prefix) ? token.data.id.slice(prefix.length) : ''
  return rows
    .filter((r) => r?.attributes && normalize(chain, address(r.relationships?.base_token)) === id)
    .map(({ attributes: a, relationships: r }) => ({
      price: Number(a.base_token_price_usd),
      quote: address(r.quote_token),
      liquidity: Number(a.reserve_in_usd),
      volume: Number(a.volume_usd?.h1),
      recent: Number(a.volume_usd?.m5),
      pair: a.address,
      dex: r.dex?.data?.id,
      created: Date.parse(a.pool_created_at) || null,
      mc: Number(a.market_cap_usd) || Number(a.fdv_usd) || null,
      fdv: Number(a.fdv_usd) || null,
    }))
}
function metaFromDexRows(chain, id, rows) {
  const pools = dexPools(chain, id, rows)
    .filter((p) => Number.isFinite(p.liquidity) && p.liquidity >= 500)
    .sort((a, b) => b.liquidity - a.liquidity)
  const best = pools[0]
  if (!best) return null
  return {
    id,
    symbol: best.symbol || '',
    mc: Number.isFinite(best.mc) && best.mc > 0 ? best.mc : null,
    fdv: Number.isFinite(best.fdv) && best.fdv > 0 ? best.fdv : null,
    created: best.created ? Math.floor(best.created / 1000) : null,
    liquidity: best.liquidity,
    dex: cleanSymbol(best.dex || ''),
  }
}
export function poolQuote(chain, id, source, rows, now = seconds()) {
  const pools = (source === 'DexScreener' ? dexPools : geckoPools)(chain, id, rows)
    .filter(
      (p) =>
        Number.isFinite(p.price) &&
        p.price > 0 &&
        Number.isFinite(p.liquidity) &&
        p.liquidity >= 1000 &&
        p.volume > 0 &&
        Number.isFinite(p.volume) &&
        p.pair &&
        normalize(chain, p.quote) !== id &&
        quotes.has(chain + ':' + normalize(chain, p.quote)),
    )
    .sort((a, b) => b.liquidity - a.liquidity)
  const best = pools[0]
  if (!best) return null
  if (
    pools.some((p) => p.liquidity >= best.liquidity / 4 && Math.abs(p.price / best.price - 1) > 0.2)
  )
    return { conflict: true }
  return {
    source,
    price: best.price,
    symbol: best.symbol,
    timestamp: now,
    pool: {
      address: String(best.pair).slice(0, 100),
      dex: cleanSymbol(best.dex || ''),
      liquidity: best.liquidity,
      created: best.created ? Math.floor(best.created / 1000) : null,
      mc: Number.isFinite(best.mc) && best.mc > 0 ? best.mc : null,
      fdv: Number.isFinite(best.fdv) && best.fdv > 0 ? best.fdv : null,
      quiet: !(best.recent > 0),
    },
  }
}

// A single consumer drains the persistent queue. Caps apply across all networks.
// DEX times are observation times, never represented as last-trade timestamps.
export function createPricer(request = fetch) {
  const cache = new Map(),
    next = new Map(),
    requests = new Map()
  const remember = (key, quote, ttl) => {
    if (cache.size >= 12000) cache.delete(cache.keys().next().value)
    cache.set(key, { quote, expires: seconds() + ttl })
  }
  const cached = (key) => cache.get(key)?.expires > seconds()
  async function get(source, url, spacing) {
    if (Date.now() < (next.get(source) || 0)) return
    // Allow simultaneous chains without dropping the next batch on a fast reply.
    const now = Date.now()
    const recent = (requests.get(source) || []).filter((t) => t > now - 60000)
    if (
      recent.length >= Math.floor(60000 / spacing) ||
      recent.filter((t) => t > now - 1000).length >= 5
    )
      return
    requests.set(source, [...recent, now])
    try {
      const r = await request(url, { signal: AbortSignal.timeout(1800), redirect: 'error' })
      if (!r.ok) {
        if (r.status === 429 || r.status >= 500) {
          const delay = Number(r.headers?.get('retry-after'))
          next.set(source, Date.now() + 1000 * (delay > 0 ? delay : 15))
        }
        return
      }
      return await r.json()
    } catch {
      next.set(source, Date.now() + Math.max(2000, spacing))
    }
  }
  function apply(e, l, p) {
    if (
      !p ||
      p.conflict ||
      !Number.isFinite(p.timestamp) ||
      p.timestamp > e.time + 60 ||
      e.time - p.timestamp > (p.pool ? 30 : 1800) ||
      p.pool?.created > e.time ||
      !Number.isFinite(p.price) ||
      p.price <= 0 ||
      (p.confidence ?? 1) < 0.6
    )
      return
    if (e.chain === 'sol' && l.id !== 'native' && p.symbol && l.symbol === short(l.id))
      l.symbol = cleanSymbol(p.symbol) || l.symbol
    const value = Math.abs(Number(l.amount)) * p.price
    if (e.usd != null || !Number.isFinite(value) || value <= 0) return
    Object.assign(e, {
      usd: value,
      unitPrice: p.price,
      pricedId: l.id,
      priceTime: p.timestamp,
      priceSource: p.source,
    })
    if (p.pool) e.pricePool = p.pool
  }
  return async function enrich(events, flush = () => {}) {
    if (process.env.PRICES === '0') return
    const batch = events
      .filter((e) => eligible(e))
      .map((e) => ({
        e,
        legs: e.legs
          .filter(
            (l) => l.id === 'native' || chainType(l.id) === (e.chain === 'sol' ? 'sol' : 'evm'),
          )
          .sort((a, b) => Number(b.quote) - Number(a.quote)),
      }))
    const keys = [
      ...new Set(batch.flatMap(({ e, legs }) => legs.map((l) => llamaId(e.chain, l.id)))),
    ].filter((key) => !cached(key))
    if (keys.length) {
      const response = await get(
        'DefiLlama',
        'https://coins.llama.fi/prices/current/' + keys.join(','),
        200,
      )
      if (response?.coins)
        for (const key of keys) {
          const q = response.coins[key]
          remember(
            key,
            q ? { ...q, source: 'DefiLlama' } : null,
            q?.price > 0 && (q.confidence ?? 1) >= 0.6 ? 60 : 10,
          )
        }
    }
    const missing = new Map()
    const metaTargets = new Map()
    for (const { e, legs } of batch) {
      for (const l of legs) {
        const key = llamaId(e.chain, l.id)
        if (cached(key)) apply(e, l, cache.get(key).quote)
      }
      if (process.env.DEX_PRICES !== '0' && e.time >= seconds() - 300) {
        const primary = primaryTokenLeg(e)
        if (primary && !e.tokenMeta && !quotes.has(e.chain + ':' + normalize(e.chain, primary.id))) {
          const id = normalize(e.chain, primary.id),
            key = e.chain + ':' + id
          if (!metaTargets.has(key)) metaTargets.set(key, { key, chain: e.chain, id, uses: [] })
          metaTargets.get(key).uses.push({ e, l: primary })
        }
      }
      if (e.usd != null || e.time < seconds() - 60 || process.env.DEX_PRICES === '0') continue
      for (const l of legs) {
        const id = contract(e.chain, l.id),
          key = e.chain + ':' + id
        if (!missing.has(key)) missing.set(key, { key, chain: e.chain, id, uses: [] })
        missing.get(key).uses.push({ e, l })
      }
    }
    const targets = [...missing.values()]
    const dexFetchMap = new Map()
    for (const t of targets) dexFetchMap.set(t.key, t)
    for (const t of metaTargets.values()) if (!dexFetchMap.has(t.key)) dexFetchMap.set(t.key, t)
    const dexToFetch = [...dexFetchMap.values()].filter(
      (t) => !cached('dex:' + t.key) && !cached('meta:' + t.key),
    )
    if (targets.length && !metaTargets.size) flush()
    await Promise.all(
      Object.entries(Object.groupBy(dexToFetch, (t) => t.chain)).map(async ([chain, group]) => {
        const ids = group.slice(0, 30)
        const data = await get(
          'DexScreener',
          'https://api.dexscreener.com/tokens/v1/' +
            network(chain) +
            '/' +
            ids.map((t) => t.id).join(','),
          260,
        )
        if (Array.isArray(data))
          for (const t of ids) {
            const p = poolQuote(chain, t.id, 'DexScreener', data)
            remember('dex:' + t.key, p, 10)
            remember('meta:' + t.key, metaFromDexRows(chain, t.id, data), 60)
          }
      }),
    )
    for (const t of metaTargets.values()) {
      const m = cached('meta:' + t.key) ? cache.get('meta:' + t.key).quote : null
      if (!m) continue
      for (const { e, l } of t.uses) {
        if (!e.tokenMeta) e.tokenMeta = m
        if (e.chain === 'sol' && l.id !== 'native' && m.symbol && l.symbol === short(l.id))
          l.symbol = cleanSymbol(m.symbol) || l.symbol
      }
    }
    const last = []
    for (const t of targets) {
      const dk = 'dex:' + t.key,
        gk = 'gt:' + t.key
      const p = cached(dk) ? cache.get(dk).quote : null
      if (!p && process.env.GECKO_PRICES !== '0') last.push({ ...t, gk })
      for (const { e, l } of t.uses) apply(e, l, p)
    }
    if (last.length) flush()
    await Promise.all(
      last
        .filter((t) => t.uses.some(({ e }) => e.usd == null))
        .map(async (t) => {
          if (!cached(t.gk)) {
            const data = await get(
              'GeckoTerminal',
              'https://api.geckoterminal.com/api/v2/networks/' +
                geckoNetwork(t.chain) +
                '/tokens/' +
                t.id +
                '/pools',
              3000,
            )
            if (Array.isArray(data?.data))
              remember(t.gk, poolQuote(t.chain, t.id, 'GeckoTerminal', data.data), 10)
          }
        }),
    )
    for (const t of last)
      if (cached(t.gk)) for (const { e, l } of t.uses) apply(e, l, cache.get(t.gk).quote)
    for (const { e } of batch) {
      if (!e.tokenMeta && e.pricePool && (e.pricePool.mc || e.pricePool.created)) {
        const primary = primaryTokenLeg(e)
        e.tokenMeta = {
          id: primary?.id || e.pricedId || '',
          mc: e.pricePool.mc || null,
          fdv: e.pricePool.fdv || null,
          created: e.pricePool.created || null,
          liquidity: e.pricePool.liquidity || null,
          dex: e.pricePool.dex || '',
        }
      }
    }
  }
}
const enrich = createPricer()
export const price = (events, request) => (request ? createPricer(request)(events) : enrich(events))

export function startPricing(db, lookup = enrich) {
  let busy = false
  const tick = async () => {
    if (busy) return
    busy = true
    try {
      let jobs = db.priceJobs()
      if (!jobs.length) return
      const flush = () => {
        const ready = jobs.filter((j) => j.event.usd != null)
        if (!ready.length) return
        db.completePrices(ready)
        jobs = jobs.filter((j) => j.event.usd == null)
      }
      try {
        await lookup(
          jobs.map((j) => j.event),
          flush,
        )
      } catch {
        /* malformed quote: keep the transaction */
      }
      if (jobs.length) db.completePrices(jobs)
    } catch {
      console.warn('估值队列暂时不可用，稍后重试')
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, 150)
  timer.unref()
  return () => clearInterval(timer)
}
