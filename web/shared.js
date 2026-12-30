export const networks = {
  eth: ['Ethereum', 'ETH', 'https://etherscan.io', 1, 'ethereum'],
  bsc: ['BSC', 'BNB', 'https://bscscan.com', 56, 'bsc'],
  base: ['Base', 'ETH', 'https://basescan.org', 8453, 'base'],
  arb: ['Arbitrum', 'ETH', 'https://arbiscan.io', 42161, 'arbitrum'],
  hyper: ['HyperEVM', 'HYPE', 'https://hyperevmscan.io', 999, 'hyperevm'],
  robin: ['Robinhood', 'ETH', 'https://robin.etherscan.io', 4663, 'robinhood'],
  sol: ['Solana', 'SOL', 'https://solscan.io', 0, 'solana'],
}
export const evmChains = Object.keys(networks).filter((c) => c !== 'sol')
const NATIVE_ICON = {
  eth: 'ETH',
  base: 'ETH',
  arb: 'ETH',
  bsc: 'BNB',
  hyper: 'HYPE',
  robin: 'ETH',
  sol: 'SOL',
}
export const VERIFIED_TOKENS = new Map([
  // Ethereum mainnet
  ['eth:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', 'ETH'],
  ['eth:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'USDC'],
  ['eth:0xdac17f958d2ee523a2206206994597c13d831ec7', 'USDT'],
  ['eth:0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', 'WBTC'],
  ['eth:0x514910771af9ca656af840dff83e8264ecf986ca', 'LINK'],
  ['eth:0x1f9840a85d5af5bf1d1762f925bdaddc4201f984', 'UNI'],
  ['eth:0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9', 'AAVE'],
  ['eth:0x6982508145454ce325ddbe47a25d4ec3d2311933', 'PEPE'],
  ['eth:0xe343167631d89b6ffc58b88d6b7fb0228795491d', 'USDG'],
  // BSC mainnet
  ['bsc:0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', 'BNB'],
  ['bsc:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', 'USDC'],
  ['bsc:0x55d398326f99059ff775485246999027b3197955', 'USDT'],
  ['bsc:0x2170ed0880ac9a755fd29b2688956bd959f933f8', 'ETH'],
  ['bsc:0x7130d2a12b9bcbfae4f2634d864a1ee1ce3ead9c', 'WBTC'],
  // Base mainnet
  ['base:0x4200000000000000000000000000000000000006', 'ETH'],
  ['base:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 'USDC'],
  ['base:0xd9aaec86b65d86f6a7b5b1b0c42ffa531710b6ca', 'USDC'],
  ['base:0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf', 'WBTC'],
  // Arbitrum One
  ['arb:0x82af49447d8a07e3bd95bd0d56f35241523fbab1', 'ETH'],
  ['arb:0xaf88d065e77c8cc2239327c5edb3a432268e5831', 'USDC'],
  ['arb:0xff970a61a04b1ca14834a43f5de4533ebddb5cc8', 'USDC'],
  ['arb:0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9', 'USDT'],
  ['arb:0x2f2a2543b76a4166549f7aaab2e75bef0aefcfc5', 'WBTC'],
  ['arb:0x912ce59144191c1204e64559fe8253a0e49e6548', 'ARB'],
  // HyperEVM mainnet (ChainID 999)
  ['hyper:0x5555555555555555555555555555555555555555', 'HYPE'],
  ['hyper:0xb8ce59fc3717ada4c02eadf9682a9e934f625ebb', 'USDT'],
  ['hyper:0xb88339cb7199b77e23db6e890353e22632ba630f', 'USDC'],
  // Robinhood Chain mainnet (ChainID 4663)
  ['robin:0x0bd7d308f8e1639fab988df18a8011f41eacad73', 'ETH'],
  ['robin:0x5fc5360d0400a0fd4f2af552add042d716f1d168', 'USDG'],
  // Solana mainnet
  ['sol:So11111111111111111111111111111111111111112', 'SOL'],
  ['sol:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'USDC'],
  ['sol:Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USDT'],
  ['sol:2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', 'USDG'],
  ['sol:JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP'],
  ['sol:EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'WIF'],
  ['sol:cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', 'WBTC'],
  ['sol:3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', 'WBTC'],
  ['sol:7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', 'ETH'],
])
const RESERVED_SYMBOLS = new Set([
  'ETH',
  'WETH',
  'BNB',
  'WBNB',
  'SOL',
  'WSOL',
  'HYPE',
  'WHYPE',
  'USDC',
  'USDT',
  'USDT0',
  'USDG',
  'WBTC',
  'BTCB',
  'CBBTC',
])
const CONFUSABLES = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', Ѕ: 'S', І: 'I', Ј: 'J',
  Α: 'A', Β: 'B', Ε: 'E', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Χ: 'X', '₮': 'T',
}
function normTokenId(chain, id) {
  if (!id) return ''
  return chain === 'sol' ? String(id) : String(id).toLowerCase()
}
function normSymbol(s) {
  return String(s || '')
    .replace(/[\u200B-\u200F\u2060-\u206F\uFEFF]/g, '')
    .toUpperCase()
    .replace(/./g, (c) => CONFUSABLES[c] || c)
    .trim()
}
export function verifiedIconKey(chain, id) {
  if (!chain || !id) return ''
  if (id === 'native') return NATIVE_ICON[chain] || ''
  return VERIFIED_TOKENS.get(chain + ':' + normTokenId(chain, id)) || ''
}
export function isSpoofToken(chain, id, symbol) {
  if (!chain || !id || id === 'native') return false
  if (verifiedIconKey(chain, id)) return false
  return RESERVED_SYMBOLS.has(normSymbol(symbol))
}
export function primaryTokenLeg(e) {
  const legs = e?.legs || []
  if (!legs.length) return null
  if (e.kind === 'buy') {
    return (
      legs.find((l) => !String(l.amount).startsWith('-') && !l.quote && l.id !== 'native') ||
      legs.find((l) => !String(l.amount).startsWith('-') && l.id !== 'native') ||
      legs.find((l) => !l.quote && l.id !== 'native') ||
      null
    )
  }
  if (e.kind === 'sell') {
    return (
      legs.find((l) => String(l.amount).startsWith('-') && !l.quote && l.id !== 'native') ||
      legs.find((l) => String(l.amount).startsWith('-') && l.id !== 'native') ||
      legs.find((l) => !l.quote && l.id !== 'native') ||
      null
    )
  }
  return legs.find((l) => !l.quote && l.id !== 'native') || legs.find((l) => l.id !== 'native') || null
}
export function primaryTokenId(e) {
  const leg = primaryTokenLeg(e)
  return leg ? normTokenId(e.chain, leg.id) : ''
}
export function isSpamEvent(e, pricePending = false) {
  if (!e?.legs?.length) return false
  if (e.legs.some((l) => isSpoofToken(e.chain, l.id, l.symbol))) return true
  if (e.kind === 'in' || e.kind === 'out') {
    if (e.usd != null && Number(e.usd) < 1) return true
    if (
      e.usd == null &&
      !pricePending &&
      e.legs.every((l) => l.id !== 'native' && !verifiedIconKey(e.chain, l.id))
    ) {
      return true
    }
  }
  return false
}
export function normalizeWalletChains(address, raw) {
  const type = chainType(address)
  if (!type) return null
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',').map((s) => s.trim()).filter(Boolean)
      : []
  if (!list.length) return []
  const allowed = type === 'sol' ? ['sol'] : evmChains
  const picked = []
  for (const c of list) {
    if (!allowed.includes(c)) return null
    if (!picked.includes(c)) picked.push(c)
  }
  if (type === 'sol' || picked.length === allowed.length) return []
  return allowed.filter((c) => picked.includes(c))
}
export const DEFAULT_WALLET_PREFS = Object.freeze({
  profileId: '',
  tg: true,
  inApp: true,
  filterFeed: true,
  kinds: [],
  minUsd: 0,
  newTradeOnly: false,
  tokenFilter: false,
  tokens: [],
  chainRules: [],
})
function cleanTargets(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,，]+/)
      : []
  return [
    ...new Set(
      arr
        .map((t) => String(t || '').trim())
        .filter((t) => t && t.length <= 64 && !/[\p{C}]/u.test(t))
        .map((t) => addressOf(t)),
    ),
  ].slice(0, 50)
}
export function normalizeChainRules(raw, address = '') {
  if (!Array.isArray(raw)) return []
  const addrType = address ? chainType(address) : null
  const out = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const chain = String(item.chain || '').trim()
    if (!Object.hasOwn(networks, chain)) continue
    if (addrType === 'sol' && chain !== 'sol') continue
    if (addrType === 'evm' && chain === 'sol') continue
    const targets = cleanTargets(item.targets)
    if (!targets.length) continue
    out.push({
      chain,
      targets,
      only: item.only !== false,
      bypassMinUsd: item.bypassMinUsd !== false,
    })
    if (out.length >= 20) break
  }
  return out
}
export function normalizeWalletPrefs(raw, address = '') {
  if (!raw || typeof raw !== 'object')
    return { ...DEFAULT_WALLET_PREFS, kinds: [], tokens: [], chainRules: [] }
  const rawKinds = Array.isArray(raw.kinds)
    ? raw.kinds
    : typeof raw.kinds === 'string'
      ? raw.kinds.split(',').map((s) => s.trim())
      : []
  const kinds = [...new Set(rawKinds.filter((k) => Object.hasOwn(actions, k)))]
  const allActionCount = Object.keys(actions).length
  const cleanKinds = kinds.length >= allActionCount ? [] : kinds
  const tokens = cleanTargets(raw.tokens)
  const chainRules = normalizeChainRules(raw.chainRules, address)
  const minUsd = Number(raw.minUsd || 0)
  return {
    profileId: typeof raw.profileId === 'string' ? raw.profileId.trim().slice(0, 60) : '',
    tg: raw.tg !== false,
    inApp: raw.inApp !== false,
    filterFeed: raw.filterFeed !== false,
    kinds: cleanKinds,
    minUsd: Number.isFinite(minUsd) && minUsd > 0 ? minUsd : 0,
    newTradeOnly: Boolean(raw.newTradeOnly),
    tokenFilter: Boolean(raw.tokenFilter) && tokens.length > 0,
    tokens,
    chainRules,
  }
}
export function matchesEventTarget(e, target) {
  const t = addressOf(String(target || '').trim())
  if (!t) return false
  if (e.peer && addressOf(e.peer) === t) return true
  if (e.to && addressOf(e.to) === t) return true
  const isAddr = chainType(t) !== null
  return (e.legs || []).some((l) => {
    if (l.id && addressOf(l.id) === t) return true
    if (!isAddr && t.length < 32 && String(l.symbol || '').toUpperCase() === t.toUpperCase()) {
      return !isSpoofToken(e.chain, l.id, l.symbol)
    }
    return false
  })
}
export function matchChainRule(e, rawPrefs) {
  const rules = rawPrefs?.chainRules
  if (!Array.isArray(rules) || !rules.length || !e?.chain) return null
  for (const r of rules) {
    if (r.chain === e.chain && r.targets?.some((t) => matchesEventTarget(e, t))) return r
  }
  return null
}
export function blockedByChainRule(e, rawPrefs) {
  const rules = rawPrefs?.chainRules
  if (!Array.isArray(rules) || !rules.length || !e?.chain) return false
  const chainRules = rules.filter((r) => r.chain === e.chain)
  if (!chainRules.some((r) => r.only !== false)) return false
  return !chainRules.some((r) => r.targets?.some((t) => matchesEventTarget(e, t)))
}
export function matchesWalletPrefs(e, rawPrefs) {
  const p = normalizeWalletPrefs(rawPrefs)
  const hit = matchChainRule(e, p)
  if (hit) {
    if (hit.bypassMinUsd) return true
    if (p.minUsd > 0 && !isAllowance(e) && (e.usd == null || Number(e.usd) < p.minUsd)) return false
    return true
  }
  if (blockedByChainRule(e, p)) return false
  if (p.kinds.length && !p.kinds.includes(e.kind)) return false
  if (p.newTradeOnly && !e.firstBuy) return false
  if (p.minUsd > 0) {
    if (isAllowance(e)) {
      if (!p.kinds.length || !p.kinds.includes(e.kind)) return false
    } else if (e.usd == null || Number(e.usd) < p.minUsd) {
      return false
    }
  }
  if (p.tokenFilter && p.tokens.length) {
    if (!p.tokens.some((tok) => matchesEventTarget(e, tok))) return false
  }
  return true
}
export function hasCustomPrefs(w) {
  const p = normalizeWalletPrefs(w?.prefs)
  return Boolean(
    (w?.chains && w.chains.length) ||
      !p.tg ||
      !p.inApp ||
      !p.filterFeed ||
      p.kinds.length ||
      p.minUsd > 0 ||
      p.newTradeOnly ||
      (p.tokenFilter && p.tokens.length) ||
      p.chainRules.length,
  )
}
const GMGN_CHAIN = { eth: 'eth', bsc: 'bsc', base: 'base', arb: 'arb', sol: 'sol' }
export function tokenChartUrls(chain, tokenId) {
  if (!chain || !tokenId || tokenId === 'native' || !networks[chain]) return null
  const dexSlug = networks[chain][4]
  const gmgnSlug = GMGN_CHAIN[chain]
  return {
    dexscreener: `https://dexscreener.com/${dexSlug}/${encodeURIComponent(tokenId)}`,
    gmgn: gmgnSlug ? `https://gmgn.ai/${gmgnSlug}/token/${encodeURIComponent(tokenId)}` : '',
  }
}
export const transferActions = {
  buy: '买入',
  sell: '卖出',
  swap: '兑换',
  borrow: '借款',
  repay: '还款',
  deposit: '存入',
  withdraw: '提取',
  stake: '质押',
  unstake: '解押',
  lp_add: '加池',
  lp_remove: '撤池',
  claim: '分红/领奖',
  bridge: '跨链',
  liquidate: '清算',
  wrap: '包装',
  unwrap: '解包',
  in: '转入',
  out: '转出',
  multi: '多资产',
}
export const actions = {
  ...transferActions,
  approve: '授权',
  revoke: '撤销授权',
}
export const isAllowance = (e) => e.kind === 'approve' || e.kind === 'revoke'
export const short = (s) => (s ? s.slice(0, 6) + '…' + s.slice(-4) : '')
export const addressOf = (a) => (/^0x[0-9a-fA-F]{40}$/.test(a) ? a.toLowerCase() : a)
export function chainType(a) {
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm'
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return null
  let n = 0n
  for (const c of a)
    n = n * 58n + BigInt('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'.indexOf(c))
  return a.match(/^1*/)[0].length + (n ? Math.ceil(n.toString(2).length / 8) : 0) === 32
    ? 'sol'
    : null
}
export function reviewCSV(text, group = '', existing = []) {
  const rows = [], issues = []
  const seen = new Set(existing.map(addressOf))
  let first = true, duplicates = 0, evm = 0, sol = 0
  for (const [i, line] of text.split(/\r\n|\r|\n/).entries()) {
    if (!line.trim()) continue
    const fields = []
    let word = '',
      quote = false
    for (let j = 0; j < line.length; j++) {
      const c = line[j]
      if (c === '"') {
        if (quote && line[j + 1] === '"') {
          word += '"'
          j++
        } else quote = !quote
      } else if (!quote && /[,\t，]/.test(c)) {
        fields.push(word.trim())
        word = ''
      } else word += c
    }
    fields.push(word.trim())
    const header = first && !quote && /^(wallet( address)?|address|地址|钱包地址)$/i.test(fields[0])
    first = false
    if (header) continue
    const address = addressOf(fields[0]), label = fields[1] || '', list = group || fields[2] || ''
    const type = chainType(address)
    let problem = ''
    if (quote) problem = '双引号未闭合'
    else if (!address) problem = '缺少钱包地址'
    else if (!type) problem = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)
      ? '疑似 TRON 地址，暂不支持'
      : '无法识别为 EVM 或 Solana 地址'
    else if (label.length > 64) problem = '名称超过 64 个字符'
    else if (list.length > 40) problem = '分组超过 40 个字符'
    else if (/\p{C}/u.test(label + list)) problem = '名称或分组含有不支持的控制字符'
    if (problem) {
      issues.push({ line: i + 1, problem, hint: !quote && address.length >= 12 ? short(address) : '' })
      continue
    }
    if (type === 'evm') evm++
    else sol++
    if (seen.has(address)) duplicates++
    seen.add(address)
    rows.push({ address, label, group: list })
  }
  return { rows, issues, duplicates, evm, sol, additions: rows.length - duplicates }
}
export function parseCSV(text, group = '') {
  const { rows, issues } = reviewCSV(text, group)
  if (issues.length) throw Error('第 ' + issues[0].line + ' 行' + issues[0].problem)
  if (!rows.length) throw Error('请先填写钱包地址')
  return rows
}
export function matches(e, r) {
  const kinds = r.kind ? String(r.kind).split(',').filter(Boolean) : []
  const mc = e.mc ?? e.tokenMeta?.mc ?? e.pricePool?.mc ?? null
  const created = e.tokenCreated ?? e.tokenMeta?.created ?? e.pricePool?.created ?? null
  if (
    (r.chain && r.chain !== e.chain) ||
    (kinds.length && !kinds.includes(e.kind)) ||
    (r.group && r.group !== e.group) ||
    (r.address && r.address !== e.address) ||
    (r.newTrades === '1' && !e.firstBuy) ||
    (r.multiBuys === '1' && !(e.multiBuys >= 2)) ||
    (r.hideSpam === '1' && (e.spam || isSpamEvent(e, e.pricePending))) ||
    (r.min > 0 &&
      !e.bypassMinUsd &&
      (isAllowance(e) ? r.keepAuth !== '1' : e.usd == null ? r.unknown !== '1' : e.usd < r.min)) ||
    (r.max > 0 &&
      !e.bypassMinUsd &&
      (isAllowance(e) ? r.keepAuth !== '1' : e.usd == null ? r.unknown !== '1' : e.usd > r.max)) ||
    (r.minMc > 0 && (mc == null || mc < Number(r.minMc))) ||
    (r.maxMc > 0 && (mc == null || mc > Number(r.maxMc))) ||
    (r.maxAge > 0 && (created == null || e.time - created > Number(r.maxAge) * 3600))
  )
    return false
  return (
    !r.token ||
    e.legs.some(
      (l) =>
        l.id === addressOf(r.token) ||
        (r.token.length < 32 && l.symbol.toUpperCase() === r.token.toUpperCase()),
    )
  )
}
