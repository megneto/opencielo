import {
  networks,
  evmChains,
  actions,
  transferActions,
  short,
  reviewCSV,
  matches,
  chainType,
  isAllowance,
  primaryTokenLeg,
  tokenChartUrls,
  DEFAULT_WALLET_PREFS,
  normalizeWalletPrefs,
  hasCustomPrefs,
} from './shared.js'
import { icon, esc, avatar, tokenIcon, isSpoofToken, chainLogo, colors } from './art.js'
import { sample, demo } from './demo.js'
import {
  LANGUAGES,
  getLang,
  getLocale,
  setLang,
  t,
  actionLabel,
  actionLabelsMap,
  translateCsvProblem,
  translateDemoGroup,
  translateBackendText,
} from './i18n.js'

const $ = (s) => document.querySelector(s),
  dialog = $('dialog')
const PAGE_KEYS = ['feed', 'wallet', 'bell']
const pageTitle = (k) => t(k === 'wallet' ? 'pageWallet' : k === 'bell' ? 'pageBell' : 'pageFeed')
const SWAP_KINDS = 'buy,sell,swap'
const DEFI_KINDS = 'borrow,repay,deposit,withdraw,stake,unstake,lp_add,lp_remove,claim,bridge,liquidate,wrap,unwrap'
const TRANSFER_KINDS = 'in,out,multi'
const AUTH_KINDS = 'approve,revoke'
function initLangSelector() {
  const sel = $('#lang')
  if (!sel) return
  sel.innerHTML = LANGUAGES.map(
    (l) => `<option value="${esc(l.code)}" ${l.code === getLang() ? 'selected' : ''}>${esc(l.label)}</option>`,
  ).join('')
  sel.title = t('langLabel')
  sel.setAttribute('aria-label', t('langLabel'))
  sel.onchange = () => {
    setLang(sel.value)
    applyLangStatic()
    paint()
    if (dialog.open && $('#healthPanel')) $('#healthPanel').innerHTML = healthPanel()
  }
}
function applyLangStatic() {
  document.documentElement.lang = getLang()
  document.title = t('title')
  const sum = $('#librarySummary')
  if (sum) sum.textContent = t('groupsAndFilters')
  const sel = $('#lang')
  if (sel) {
    sel.value = getLang()
    sel.title = t('langLabel')
    sel.setAttribute('aria-label', t('langLabel'))
  }
  theme(document.documentElement.dataset.theme === 'light')
}
function theme(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  const b = $('#theme')
  b.innerHTML = icon(light ? 'moon' : 'sun', 18)
  b.title = light ? t('switchDark') : t('switchLight')
  b.setAttribute('aria-label', b.title)
}
setLang(getLang())
theme(localStorage.getItem('theme') === 'light')
initLangSelector()
applyLangStatic()
let density = localStorage.getItem('density') === 'lite' ? 'lite' : 'classic'
document.documentElement.dataset.density = density
const blank = () => ({
  q: '',
  chain: '',
  kind: '',
  group: '',
  min: '',
  max: '',
  unknown: '',
  keepAuth: '',
  minMc: '',
  maxMc: '',
  maxAge: '',
  newTrades: '',
  multiBuys: '',
  hideSpam: '1',
  address: '',
})
function loadSavedFilters() {
  try {
    const raw = JSON.parse(localStorage.getItem('feedFilters') || 'null')
    if (raw && typeof raw === 'object') return { ...blank(), ...raw, q: '' }
  } catch {
    /* ignore corrupted storage */
  }
  return blank()
}
function persistFilters() {
  try {
    localStorage.setItem('feedFilters', JSON.stringify({ ...filters, q: '' }))
  } catch {
    /* ignore quota error */
  }
}
const hasActiveFilter = (f) =>
  Boolean(
    f.q ||
      f.chain ||
      f.kind ||
      f.group ||
      f.min ||
      f.max ||
      f.minMc ||
      f.maxMc ||
      f.maxAge ||
      f.newTrades ||
      f.multiBuys ||
      f.address,
  )
let wallets = [],
  rules = [],
  profiles = [],
  stats = [],
  status = {},
  tg = {},
  native = true,
  prices = true,
  priceJobs = 0,
  online = false,
  paused = false,
  preview = false
let lastAlertId = 0,
  tradeToastMap = new Map()
let filters = loadSavedFilters(),
  rows = [],
  more = false,
  selected = new Set(),
  search = '',
  group = '',
  seq = 0,
  revision = 0,
  timer,
  sound = localStorage.getItem('sound') !== '0',
  audioCtx = null,
  lastBeep = 0,
  toastTimer
let presets = JSON.parse(localStorage.getItem('views') || '[]')
let feedTag = '',
  waiting = false,
  stale = false,
  refreshing = false,
  dirty = false,
  pending,
  syncing = false
function liveNotice() {
  const el = $('#liveNotice')
  el.hidden = page() !== 'feed' || (!waiting && !stale && online)
  if (el.hidden) return
  const label = !online
    ? t('disconnectedReconnecting')
    : stale
      ? t('syncFailedRetrying')
      : t('feedUpdated')
  el.innerHTML = btn(
    'latest',
    online ? 'feed' : 'network',
    label + ' · ' + (online ? t('viewLatest') : t('reconnect')),
    'primary',
  )
}
const page = () => (PAGE_KEYS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'feed')
const examples = () => page() === 'feed' && preview && !wallets.length
const list = () => (examples() ? sample : wallets)
const groups = () =>
  [
    ...new Set(
      list()
        .map((w) => w.group)
        .filter(Boolean),
    ),
  ].sort()
const btn = (act, id, label = '', cls = '', title = '', value = '') =>
  `<button type="button" data-act="${act}" data-v="${esc(value)}" class="${cls}" title="${esc(title || label)}" aria-label="${esc(title || label)}">${id ? icon(id) : ''}${esc(label)}</button>`
const small = (act, id, title, value) => btn(act, id, '', 'bare square', title, value)
const field = (name, label, value = '', placeholder = '', attrs = '') =>
  `<label>${label}<input name="${name}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attrs}></label>`
const select = (name, value, map, all) =>
  `<select name="${name}" aria-label="${all}"><option value="">${all}</option>${Object.entries(map)
    .map(
      ([k, v]) =>
        `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(Array.isArray(v) ? v[0] : v)}</option>`,
    )
    .join('')}</select>`
const groupSelect = (val, arr = groups()) =>
  select('group', val, Object.fromEntries(arr.map((g) => [g, examples() ? translateDemoGroup(g) : g])), t('allGroups'))
const addr = (address) => `<span class="mono">${esc(short(address))}</span>`
const time = (tSec) => new Date(tSec * 1000).toLocaleString(getLocale(), { hour12: false })
function ago(tSec) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - tSec))
  return s < 60
    ? t('agoSec', { n: s })
    : s < 3600
      ? t('agoMin', { n: Math.floor(s / 60) })
      : s < 86400
        ? t('agoHour', { n: Math.floor(s / 3600) })
        : t('agoDay', { n: Math.floor(s / 86400) })
}
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 5 })
const usd = (v) =>
  v == null
    ? '—'
    : v > 0 && v < 0.01
      ? '< $0.01'
      : '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const STABLE_SYMBOLS = new Set([
  'USDC',
  'USDT',
  'USDT0',
  'USD₮0',
  'USDG',
  'DAI',
  'USDE',
  'FDUSD',
  'USD1',
  'USDS',
  'PYUSD',
  'BUSD',
])
function fmtUnitPrice(p) {
  const n = Number(p)
  if (!Number.isFinite(n) || n <= 0) return ''
  if (n >= 1000) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (n >= 1) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  if (n >= 0.01) return '$' + n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
  if (n >= 0.0001) return '$' + n.toFixed(6).replace(/0+$/, '')
  return '$' + n.toPrecision(4)
}
function swapExecPrice(e) {
  if (!['buy', 'sell', 'swap'].includes(e?.kind) || e.usd == null || !(Number(e.usd) > 0)) return null
  const legs = (e.legs || []).filter((l) => {
    const q = Math.abs(Number(l.amount))
    return Number.isFinite(q) && q > 0
  })
  if (!legs.length) return null
  const isStable = (l) => STABLE_SYMBOLS.has(String(l.symbol || '').toUpperCase())
  const leg =
    legs.find((l) => !l.quote && !isStable(l)) ||
    legs.find((l) => !isStable(l)) ||
    legs.find((l) => !l.quote) ||
    legs[0]
  if (!leg) return null
  const qty = Math.abs(Number(leg.amount))
  const price = Number(e.usd) / qty
  if (!Number.isFinite(price) || price <= 0) return null
  return { symbol: leg.symbol, price, formatted: fmtUnitPrice(price) }
}
function compactUsd(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return ''
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B'
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M'
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'
  return '$' + Math.round(n)
}
function tokenAge(created, refTime) {
  if (!created) return ''
  const sec = Math.max(0, (refTime || Math.floor(Date.now() / 1000)) - Number(created))
  if (sec < 3600) return t('ageMin', { n: Math.max(1, Math.floor(sec / 60)) })
  if (sec < 86400) return t('ageHour', { n: Math.floor(sec / 3600) })
  if (sec < 86400 * 60) return t('ageDay', { n: Math.floor(sec / 86400) })
  if (sec < 86400 * 365) return t('ageMonth', { n: Math.floor(sec / (86400 * 30)) })
  return t('ageYear', { n: (sec / (86400 * 365)).toFixed(1) })
}
function toast(s) {
  const el = $('#toast')
  el.textContent = s
  el.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.hidden = true), 3200)
}
function showTradeToast(e) {
  const host = $('#tradeToast')
  if (!host || !e) return
  tradeToastMap.set(String(e.id), e)
  if (tradeToastMap.size > 30) tradeToastMap.delete(tradeToastMap.keys().next().value)
  const card = document.createElement('div')
  card.className = 'tToast'
  const legsText = (e.legs || [])
    .slice(0, 2)
    .map((l) => `${String(l.amount).replace(/^-/, '')} ${l.symbol}`)
    .join(' → ')
  const execP = swapExecPrice(e)
  const protoText = translateBackendText(e.protocol)
  card.innerHTML = `<button type="button" class="tToastBody" data-act="openToast" data-v="${esc(String(e.id))}">
    <div class="line">${chainLogo(e.chain)}<strong>${esc(e.label || short(e.address))}</strong><span class="badge ${e.kind}">${esc(actionLabel(e.kind))}</span>${e.watchHit ? `<em class="signalTag watchHit">${esc(t('watchHit'))}</em>` : ''}${e.firstBuy ? `<em class="signalTag firstBuy">${esc(t('firstBuy'))}</em>` : ''}</div>
    <div class="tToastMain">${esc(legsText)}</div>
    <small>${e.usd != null ? t('approx') + usd(e.usd) : t('noPrice')}${execP ? ' · @ ' + esc(execP.formatted + '/' + execP.symbol) : ''}${protoText ? ' · ' + esc(protoText) : ''}${e.mc ? ' · MC ' + compactUsd(e.mc) : ''}</small>
  </button><button type="button" class="bare square tToastClose" aria-label="${esc(t('closeAlert'))}">${icon('close', 14)}</button>`
  card.querySelector('.tToastClose').onclick = () => card.remove()
  host.prepend(card)
  while (host.children.length > 3) host.lastElementChild.remove()
  setTimeout(() => card.remove(), 7500)
}
let emailLogin = false
async function api(url, data) {
  const r = await fetch(
    '/api/' + url,
    data
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-opencielo': '1' },
          body: JSON.stringify(data),
        }
      : { signal: AbortSignal.timeout(8000) },
  )
  if (r.headers.get('X-Opencielo-Access') === 'email') emailLogin = true
  if (emailLogin && r.status === 401) location.replace('/')
  const result = await r.json()
  if (!r.ok) throw Error(result.error || t('serviceConnectFailed'))
  return result
}
function side() {
  const p = page(),
    g = p === 'feed' ? filters.group : group
  $('#nav').innerHTML = PAGE_KEYS.map(
    (k) =>
      `<a href="#${k}" class="${k === p ? 'chosen' : ''}">${icon(k, 19)}${esc(pageTitle(k))}${k === 'wallet' ? '<em>' + wallets.length + '</em>' : ''}</a>`,
  ).join('')
  $('#groups').innerHTML =
    `<h4>${esc(examples() ? t('exampleGroups') : t('walletGroups'))} ${small('add', 'plus', t('addWalletAndGroup'))}</h4>` +
    ['', ...groups()]
      .map(
        (v, i) =>
          `<button class="sidebtn ${g === v && p !== 'bell' ? 'on' : ''}" data-act="group" data-v="${esc(v)}"><span style="color:${i ? colors[(i - 1) % colors.length] : '#81889c'}">${icon(i ? 'folder' : 'grid')}</span><span class="clip">${esc(v ? (examples() ? translateDemoGroup(v) : v) : t('allWallets'))}</span><em>${list().filter((w) => !v || w.group === v).length}</em></button>`,
      )
      .join('') +
    `<h4>${esc(t('savedFilters'))} ${small('save', 'plus', t('saveCurrentFilter'))}</h4>` +
    (presets.length
      ? presets
          .map(
            (v, i) =>
              `<div class="line">${btn('preset', 'save', v.name, 'sidebtn', '', i)}${small('unsave', 'close', t('remove'), i)}</div>`,
          )
          .join('')
      : `<p class="hint">${esc(t('savedFiltersHint'))}</p>`)
  footer()
}
function footer() {
  const states = Object.values(status).map((s) => s.state),
    err = states.includes('error') || states.includes('slow') || tg.error
  const text = !online
    ? t('svcDisconnected')
    : tg.error
      ? t('alertError')
      : err
        ? t('networkDelayed')
        : states.includes('ok')
          ? t('monitoringActive')
          : t('networksIdle')
  $('#bottom').innerHTML =
    `<button class="health" data-act="status"><i class="dot ${!online || err ? 'warn' : !states.includes('ok') ? 'idle' : ''}"></i>${esc(text)}${icon('right', 14)}</button>
    `
}
function top() {
  const p = page()
  liveNotice()
  const densityToggle =
    p === 'feed'
      ? `<span class="seg" role="group" aria-label="${esc(t('viewDensity'))}">${btn('density', '', 'Classic', density === 'classic' ? 'on' : '', t('classicView'), 'classic')}${btn('density', '', 'Lite', density === 'lite' ? 'on' : '', t('liteView'), 'lite')}</span>`
      : ''
  $('#title').innerHTML =
    `${small('menu', 'menu', t('menu'))}${p === 'feed' ? '<span class="signal">' + icon('feed', 23) + '</span>' : ''}<h1>${esc(pageTitle(p))}</h1>` +
    densityToggle +
    (p === 'feed' && !examples()
      ? `<span class="state"><i class="dot ${!online || paused || stale ? 'warn' : ''}"></i>${esc(!online ? t('offline') : paused ? t('paused') : stale ? t('pendingSync') : t('connected'))}</span>`
      : '') +
    '<span class="grow"></span>' +
    (p === 'feed'
      ? small('sound', sound ? 'sound' : 'mute', sound ? t('muteSound') : t('enableSound')) +
        (examples()
          ? ''
          : small('pause', paused ? 'play' : 'pause', paused ? t('resumeRefresh') : t('pauseRefresh')))
      : '') +
    (p === 'wallet' ? btn('csv', 'export', t('export'), 'sub') : '') +
    (p === 'bell'
      ? btn('newrule', 'plus', t('newRule'), 'primary')
      : btn('add', 'plus', t('addWallet'), 'primary'))
  $('#banner').innerHTML = examples()
    ? `<div class="notice">${icon('info')}${esc(t('demoBanner'))}${btn('hide', '', t('exitDemo'), 'bare')}</div>`
    : p === 'bell'
      ? `<div class="notice">${icon('send')}${tg.enabled ? esc(t('tgConfigured', { n: tg.pending, err: tg.error || '' })) : esc(t('tgNotConfigured'))}${btn('setup', '', t('setupGuide'), 'bare')}</div>`
      : ''
}
function tools() {
  const p = page(),
    f = filters
  const query = `<div class="search">${icon('search')}<input type="search" id="search" aria-label="${esc(t('search'))}" placeholder="${esc(p === 'feed' ? t('searchFeedPh') : t('searchWalletPh'))}" value="${esc(p === 'feed' ? f.q : search)}"></div>`
  const pickedKinds = f.kind ? f.kind.split(',').filter(Boolean) : []
  const kindLabel = !pickedKinds.length
    ? t('txTypes')
    : pickedKinds.length === 1
      ? actionLabel(pickedKinds[0])
      : t('typesCount', { n: pickedKinds.length })
  const usdLabel =
    +f.min > 0 && +f.max > 0
      ? `${compactUsd(f.min)}–${compactUsd(f.max)}`
      : +f.min > 0
        ? `≥ ${compactUsd(f.min)}`
        : +f.max > 0
          ? `≤ ${compactUsd(f.max)}`
          : t('amountUsd')
  const mcParts = []
  if (+f.minMc > 0 && +f.maxMc > 0) mcParts.push(`MC ${compactUsd(f.minMc)}–${compactUsd(f.maxMc)}`)
  else if (+f.minMc > 0) mcParts.push(`MC ≥ ${compactUsd(f.minMc)}`)
  else if (+f.maxMc > 0) mcParts.push(`MC ≤ ${compactUsd(f.maxMc)}`)
  if (+f.maxAge > 0) mcParts.push(+f.maxAge >= 24 ? `≤ ${Math.round(+f.maxAge / 24)}${t('dayUnit')}` : `≤ ${f.maxAge}${t('hourUnit')}`)
  const mcLabel = mcParts.length ? mcParts.join(' · ') : t('mcAge')
  const allTab = !f.kind && f.newTrades !== '1' && f.multiBuys !== '1'
  $('#tools').innerHTML =
    p === 'feed'
      ? `<div class="bar">${query}${select('chain', f.chain, networks, t('allNetworks'))}${btn('txtypes', '', kindLabel, pickedKinds.length ? 'chosen' : '')}${btn('filter', 'filter', usdLabel, +f.min > 0 || +f.max > 0 ? 'chosen' : '')}${btn('mcfilter', '', mcLabel, mcParts.length ? 'chosen' : '')}${small('save', 'save', t('saveFilter'))}</div>
    <div class="tabs">
      ${btn('quick', '', t('allFeed'), allTab ? 'active' : '', '', 'all')}
      ${btn('quick', 'rocket', t('newTrades'), f.newTrades === '1' ? 'active' : '', t('newTradesTip'), 'newTrades')}
      ${btn('quick', 'flame', t('multiBuys'), f.multiBuys === '1' ? 'active' : '', t('multiBuysTip'), 'multiBuys')}
      ${btn('quick', '', t('swapTab'), f.kind === SWAP_KINDS ? 'active' : '', t('swapTabTip'), 'swap')}
      ${btn('quick', '', t('defiTab'), f.kind === DEFI_KINDS ? 'active' : '', t('defiTabTip'), 'defi')}
      ${btn('quick', '', t('transferTab'), f.kind === TRANSFER_KINDS ? 'active' : '', '', 'transfer')}
      ${btn('quick', '', t('authTab'), f.kind === AUTH_KINDS ? 'active' : '', '', 'auth')}
      <span class="grow"></span>
      ${btn('spam', 'shield', f.hideSpam === '1' ? t('spamHidden') : t('spamShown'), f.hideSpam === '1' ? 'spamOn' : 'spamOff', t('spamToggleTip'))}
      ${hasActiveFilter(f) ? btn('reset', '', t('reset'), 'bare') : ''}
    </div>
    ${f.group || f.address ? `<div class="chips">${btn('reset', 'close', (f.group && examples() ? translateDemoGroup(f.group) : f.group) || short(f.address), 'chosen')}</div>` : ''}`
      : p === 'wallet'
        ? `<div class="bar">${query}${groupSelect(group)}${btn('import', 'import', t('batchImport'))}</div><div id="bulk"></div>`
        : ''
}
function identity(w) {
  const grpText = w.group ? (examples() ? translateDemoGroup(w.group) : w.group) : t('ungrouped')
  return `<div class="identity">${avatar(w.address)}<div><strong>${esc(w.label || short(w.address))}</strong><small>${esc(grpText)}</small></div></div>`
}
function amount(l, chain) {
  const n = Math.abs(Number(l.amount))
  const val = Number.isNaN(n)
    ? l.amount.replace(/^-/, '')
    : n > 0 && n < 0.00001
      ? n.toExponential(3)
      : fmt(n)
  const spoof = isSpoofToken(chain, l.id, l.symbol)
  return `<span class="leg" title="${esc(l.amount + ' ' + l.id)}">${tokenIcon(chain, l.id, l.symbol)}${esc(val)} <b>${esc(l.symbol)}</b>${spoof ? `<em class="spoofTag" title="${esc(t('spoofTip'))}">${esc(t('spoofTag'))}</em>` : ''}</span>`
}
function estimate(e) {
  if (e.pricePending) return t('pricing')
  if (e.usd == null) return t('noPrice')
  const p = e.pricePool
  const warning =
    p && (p.liquidity < 10000 || e.usd > p.liquidity * 0.05)
      ? t('lowLiquidity')
      : p?.quiet
        ? t('no5mVol')
        : ''
  return t('approx') + usd(e.usd) + (p ? ' · ' + esc(e.priceSource) + warning : '')
}
function timeline() {
  const byWallet = new Map()
  rows.forEach((e, i) => {
    if (!byWallet.has(e.address)) byWallet.set(e.address, [])
    byWallet.get(e.address).push(i)
  })
  return [...byWallet.values()]
    .map((indices) => {
      const w = rows[indices[0]]
      const grpLabel = w.group ? (examples() ? translateDemoGroup(w.group) : w.group) : ''
      return (
        `<section class="thread"><div class="who">${avatar(w.address)}
      <div><button class="bare" data-act="history" data-v="${esc(w.address)}" title="${esc(t('onlyThisWallet'))}">${esc(w.label || short(w.address))}</button>
      <div class="line">${addr(w.address)}${small('copy', 'copy', t('copyWalletAddr'), w.address)}</div></div>
      ${w.group ? btn('group', 'folder', grpLabel, 'bucket', t('viewGroup', { g: grpLabel }), w.group) : ''}</div>` +
        indices
          .map((i) => {
            const e = rows[i]
            const auth = isAllowance(e)
            const token = e.legs[0]
            const peerLabel = translateBackendText(e.peerLabel)
            const protoText = translateBackendText(e.protocol)
            const peerName = peerLabel || short(e.peer)
            const peerAction =
              e.kind === 'in' || e.kind === 'claim' || e.kind === 'withdraw' || e.kind === 'borrow' || e.kind === 'unstake'
                ? t('peerFrom')
                : e.kind === 'out' || e.kind === 'deposit' || e.kind === 'repay' || e.kind === 'stake'
                  ? t('peerTo')
                  : peerLabel
                    ? t('peerVia')
                    : t('peerInteract')
            const peer = auth
              ? `<span class="peer" title="${esc(token.id)}">${esc(t('tokenContract'))} <b class="mono">${esc(token.id)}</b></span>`
              : e.peer
                ? `<span class="peer" title="${esc(e.peer)}">${esc(peerAction)} <b class="${peerLabel ? 'peerTag' : ''}">${esc(peerName)}</b></span>`
                : ''
            const primary = primaryTokenLeg(e)
            const charts = !auth && primary ? tokenChartUrls(e.chain, primary.id) : null
            const extHtml = charts
              ? `<span class="extLinks">${charts.gmgn ? `<a href="${charts.gmgn}" target="_blank" rel="noreferrer" data-ext="1" title="${esc(t('gmgnTip'))}">GMGN</a>` : ''}<a href="${charts.dexscreener}" target="_blank" rel="noreferrer" data-ext="1" title="${esc(t('dexsTip'))}">DexS</a></span>`
              : ''
            const execP = swapExecPrice(e)
            const priceText = execP
              ? ` · <span class="priceTag">@ ${esc(execP.formatted)}/${esc(execP.symbol)}</span>`
              : ''
            const mcText = e.mc ? ` · <span class="mcTag">MC ${compactUsd(e.mc)}</span>` : ''
            const ageText = e.tokenCreated
              ? ` · <span class="ageTag">${esc(t('ageLabel', { v: tokenAge(e.tokenCreated, e.time) }))}</span>`
              : ''
            const signalHtml =
              (e.watchHit
                ? `<em class="signalTag watchHit" title="${esc(t('watchHitTip'))}">${esc(t('watchHit'))}</em>`
                : '') +
              (e.firstBuy
                ? `<em class="signalTag firstBuy" title="${esc(t('firstBuyTip'))}">🚀 ${esc(t('firstBuy'))}</em>`
                : '') +
              (e.multiBuys >= 2
                ? `<em class="signalTag multiBuy" title="${esc(t('multiBuyTip', { n: e.multiBuys }))}">🔥 ${esc(t('multiBuyTag', { n: e.multiBuys }))}</em>`
                : '')
            return `<button class="entry" data-act="detail" data-v="${i}">
          <span class="badge ${e.kind}">${icon(e.kind, 14)}${esc(actionLabel(e.kind))}</span>
          <span class="trade"><span class="legs">${
            auth
              ? `<span class="leg allowance">${tokenIcon(e.chain, token.id, token.symbol)}${e.unlimited ? esc(t('unlimited')) : esc(token.amount)} <b>${esc(token.symbol)}</b>${isSpoofToken(e.chain, token.id, token.symbol) ? `<em class="spoofTag" title="${esc(t('spoofTip'))}">${esc(t('spoofTag'))}</em>` : ''}</span>`
              : e.legs
                  .slice(0, 2)
                  .map((l) => amount(l, e.chain))
                  .join(e.kind === 'multi' ? ' · ' : icon('arrow', 15))
          }${e.legs.length > 2 ? ' +' + (e.legs.length - 2) : ''}${signalHtml}${peer}</span>
          <small>${auth ? `${esc(t('spenderLabel'))}${peerLabel ? '<b class="proto">' + esc(peerLabel) + '</b> · ' : ''}<span class="mono spender">${esc(e.peer)}</span>` : estimate(e) + priceText + (protoText ? ' · <b class="proto">' + esc(protoText) + '</b>' : '') + mcText + ageText}${e.early ? esc(t('earlyBlock')) : ''}${extHtml}</small></span>
          <span class="stamp"><time data-time="${e.time}">${ago(e.time)}</time><small>${time(e.time)}</small></span>
          <span class="network" title="${networks[e.chain][0]}" aria-label="${networks[e.chain][0]}">${chainLogo(e.chain)}</span></button>`
          })
          .join('') +
        '</section>'
      )
    })
    .join('')
}
function feed() {
  const empty =
    wallets.length || examples()
      ? `<h2>${esc(t('noMatchingFeed'))}</h2><p>${esc(t('noMatchingFeedDesc'))}</p>` +
        btn('status', 'network', t('networkStatus'))
      : `<h2>${esc(t('startMonitoring'))}</h2><p>${esc(t('startMonitoringDesc'))}</p>` +
        btn('import', 'import', t('batchImport')) +
        btn('demo', '', t('viewDemo'), 'bare')
  $('#view').innerHTML = rows.length
    ? timeline() +
      (more ? btn('more', '', t('loadMore'), 'load') : '') +
      `<p class="footnote">${esc(t('feedFootnote'))}</p>`
    : '<div class="empty">' + empty + '</div>'
}
function bulk() {
  if (!$('#bulk')) return
  $('#bulk').innerHTML = selected.size
    ? `<div class="line">${esc(t('selectedCount', { n: selected.size }))} ${btn('move', 'folder', t('group'))}${btn('setChains', 'network', t('customChains'))}${profiles.length ? btn('bulkProfile', 'bell', t('applyProfile')) : ''}${btn('pauseMany', '', t('pause'))}${btn('resumeMany', '', t('resume'))}${btn('deleteMany', 'trash', t('delete'), 'danger')}</div>`
    : ''
}
function formatWalletMonitor(w) {
  const p = normalizeWalletPrefs(w.prefs)
  const chainText =
    chainType(w.address) === 'sol'
      ? 'Solana'
      : !w.chains?.length
        ? t('allEvm')
        : w.chains.map((c) => networks[c]?.[0] || c).join(' · ')
  const prof = p.profileId ? profiles.find((x) => x.id === p.profileId) : null
  const tags = []
  if (prof) tags.push(`<span class="mTag prof">${esc(prof.name)}</span>`)
  if (p.kinds.length) tags.push(`<span class="mTag">${esc(t('kindsCount', { n: p.kinds.length }))}</span>`)
  if (p.minUsd > 0) tags.push(`<span class="mTag">≥ ${compactUsd(p.minUsd)}</span>`)
  if (p.newTradeOnly) tags.push(`<span class="mTag">${esc(t('firstBuyOnly'))}</span>`)
  if (p.tokenFilter && p.tokens.length) tags.push(`<span class="mTag">${esc(t('limitTokens', { n: p.tokens.length }))}</span>`)
  for (const r of p.chainRules || []) {
    const cn = networks[r.chain]?.[0] || r.chain
    const tgt = r.targets.length === 1 ? (r.targets[0].length > 14 ? short(r.targets[0]) : r.targets[0]) : t('targetsCount', { n: r.targets.length })
    tags.push(`<span class="mTag watch">${esc(cn + ': ' + (r.only ? t('onlyPrefix') : '') + tgt)}</span>`)
  }
  const hasFilters = Boolean(
    p.kinds.length || p.minUsd > 0 || p.newTradeOnly || (p.tokenFilter && p.tokens.length),
  )
  if (hasFilters && !p.filterFeed) tags.push(`<span class="mTag muted">${esc(t('alertOnlyTag'))}</span>`)
  if (!p.inApp) tags.push(`<span class="mTag muted">${esc(t('toastOff'))}</span>`)
  if (!p.tg) tags.push(`<span class="mTag muted">${esc(t('tgOff'))}</span>`)
  return `<div class="monitorCol"><span class="chainSummary ${w.chains?.length ? 'custom' : ''}">${esc(chainText)}</span>${tags.length ? `<div class="mTags">${tags.join('')}</div>` : ''}</div>`
}
function walletView() {
  const filtered = wallets.filter(
    (w) =>
      (!group || w.group === group) &&
      (w.address + ' ' + w.label).toLowerCase().includes(search.toLowerCase()),
  )
  const counts = new Map(stats.map((s) => [s.address, s]))
  $('#view').innerHTML = filtered.length
    ? `<div class="sheet"><div class="wrow head"><input type="checkbox" id="all" aria-label="${esc(t('selectAll'))}" ${filtered.every((w) => selected.has(w.address)) ? 'checked' : ''}><span>${esc(t('colNameGroup'))}</span><span>${esc(t('colAddress'))}</span><span>${esc(t('colMonitor'))}</span><span>24h</span><span>${esc(t('colStatus'))}</span><span></span></div>` +
      filtered
        .map(
          (
            w,
          ) => `<div class="wrow"><input type="checkbox" name="pick" aria-label="${esc(t('selectWallet'))}" value="${w.address}" ${selected.has(w.address) ? 'checked' : ''}>
    <button class="bare" data-act="history" data-v="${w.address}">${identity(w)}</button>
    <div class="line">${chainType(w.address) === 'sol' ? 'SOL' : 'EVM'} ${addr(w.address)}${small('copy', 'copy', t('copyAddress'), w.address)}</div>
    ${formatWalletMonitor(w)}
    <span>${counts.get(w.address)?.n || 0}</span><span class="badge ${w.paused ? '' : 'buy'}">${esc(w.paused ? t('pausedStatus') : t('activeStatus'))}</span>
    <div class="line">${small('edit', 'edit', t('editMonitorWallet'), w.address)}${small('toggle', w.paused ? 'play' : 'pause', w.paused ? t('resume') : t('pause'), w.address)}${small('delete', 'trash', t('delete'), w.address)}</div></div>`,
        )
        .join('') +
      '</div>'
    : `<div class="empty"><h2>${esc(t('noWalletsFound'))}</h2><p>${esc(t('noWalletsDesc'))}</p>` +
      btn('add', 'plus', t('addWallet'), 'primary') +
      '</div>'
  bulk()
}
function ruleView() {
  $('#view').innerHTML = rules.length
    ? rules
        .map(
          (
            r,
          ) => `<div class="rule"><span class="tile">${icon('bell', 21)}</span><div class="grow"><strong>${esc(r.name)}</strong>
    <small>${esc([r.group || t('allGroups'), r.address && short(r.address), networks[r.chain]?.[0] || t('allNetworks'), r.kind ? actionLabel(r.kind) : t('allTypes'), r.token, +r.min ? '≥ ' + usd(+r.min) : t('noAmountLimit')].filter(Boolean).join(' · '))}</small></div>
    ${btn('switch', '', r.enabled ? t('enabled') : t('disabled'), r.enabled ? 'chosen' : '', t('toggleRule'), r.id)}${small('editRule', 'edit', t('editRule'), r.id)}${small('deleteRule', 'trash', t('deleteRule'), r.id)}</div>`,
        )
        .join('')
    : '<div class="empty"><span class="tile">' +
      icon('send', 24) +
      `</span><h2>${esc(t('setupTgTitle'))}</h2><p>${esc(t('setupTgDesc'))}</p>` +
      btn('newrule', 'plus', t('newRule'), 'primary') +
      '</div>'
}
let loaded = false
async function loadRows(append = false) {
  const id = ++seq,
    p = page(),
    last = rows.at(-1)
  if (p === 'wallet') {
    stats = await api('stats')
    if (id === seq) walletView()
    return
  }
  if (p === 'bell') {
    ruleView()
    return
  }
  const f = { ...filters }
  if (append && last) f.before = last.time + ',' + last.id
  let result
  if (examples())
    result = {
      items: demo.filter(
        (e) =>
          matches(e, f) &&
          [e.label, e.hash, e.address, ...e.legs.map((l) => l.symbol)]
            .join(' ')
            .toLowerCase()
            .includes(f.q.toLowerCase()),
      ),
    }
  else
    try {
      result = await api('feed?' + new URLSearchParams(f))
    } catch (err) {
      if (id === seq) {
        stale = true
        top()
      }
      throw err
    }
  if (id !== seq || p !== page()) return
  if (append) {
    const present = new Set(rows.map((r) => r.id))
    rows = [...rows, ...result.items.filter((r) => !present.has(r.id))]
  } else {
    rows = result.items
    if (!lastAlertId && rows[0]?.id) lastAlertId = rows[0].id
    feedTag = result.feedTag || ''
    waiting = false
    if (stale) {
      stale = false
      top()
    }
    liveNotice()
  }
  more = result.more
  feed()
  if (dialog.open && dialog.dataset.pending) {
    const updated = rows.find((e) => String(e.id) === dialog.dataset.pending)
    if (updated && !updated.pricePending) details(updated)
  }
}
function paint() {
  side()
  top()
  tools()
  loadRows().catch((e) => toast(e.message))
}
async function config(preserve = false) {
  const v = ++revision,
    d = await api('config')
  if (v !== revision) return
  wallets = d.wallets
  rules = d.rules
  profiles = d.profiles || []
  if (!loaded) preview = !wallets.length && !localStorage.getItem('hideDemo')
  if (wallets.length && preview) {
    preview = false
    filters = blank()
    localStorage.setItem('hideDemo', '1')
  }
  loaded = true
  selected = new Set([...selected].filter((a) => wallets.some((w) => w.address === a)))
  if (preserve && page() === 'feed' && paused && wallets.length) {
    side()
    waiting = true
    top()
  } else paint()
}
async function current() {
  const data = await api('status')
  ;({ status, tg, native, prices, priceJobs } = data)
  if (loaded && page() === 'feed' && !examples() && (stale || data.feedTag !== feedTag))
    refreshFeed()
  footer()
  if (dialog.open && $('#healthPanel')) $('#healthPanel').innerHTML = healthPanel()
  if (page() === 'bell') top()
}
function modal(title, content, submit, go = t('save'), wide = false) {
  delete dialog.dataset.pending
  dialog.classList.toggle('wide', !!wide)
  dialog.innerHTML = `<form><div class="line"><h2 class="grow">${esc(title)}</h2>${small('close', 'close', t('close'))}</div>${content}
    <p id="error"></p>${submit ? `<div class="end">${btn('close', '', t('cancel'))}<button type="submit" class="primary">${esc(go)}</button></div>` : ''}</form>`
  if (!dialog.open) dialog.showModal()
  const form = dialog.querySelector('form')
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (!submit) return
    const button = form.querySelector('[type=submit]')
    button.disabled = true
    try {
      await submit(Object.fromEntries(new FormData(form)), form)
      dialog.close()
    } catch (e) {
      form.querySelector('#error').textContent = e.message
    } finally {
      button.disabled = false
    }
  }
}
const write = async (op, data) => {
  const r = await api('update', { op, ...data })
  if (op === 'add') {
    search = ''
    group = ''
    filters = blank()
  }
  if (op === 'add')
    toast(t('addedWalletsToast', { added: r.count, skipped: data.rows.length - r.count }))
  else toast(t('saved'))
  selected.clear()
  await config()
}
const groupField = (value = '') =>
  field('group', t('groupLabel'), value, t('groupPh'), 'list="list" maxlength="40"') +
  '<datalist id="list">' +
  [...new Set(wallets.map((w) => w.group).filter(Boolean))]
    .map((g) => `<option value="${esc(g)}"></option>`)
    .join('') +
  '</datalist>'
function chainPickerHtml(selectedChains = []) {
  const custom = selectedChains.length > 0
  return `<fieldset class="chainBox"><legend>${esc(t('monitoredNetworksEvm'))}</legend>
    <label class="check"><input type="checkbox" name="allChains" value="1" ${custom ? '' : 'checked'}>${esc(t('monitorAllEvmDefault'))}</label>
    <div class="chainGrid" ${custom ? '' : 'hidden'}>${evmChains
      .map(
        (c) =>
          `<label class="check chainOpt"><input type="checkbox" name="chains" value="${c}" ${!custom || selectedChains.includes(c) ? 'checked' : ''}>${chainLogo(c)}<span>${esc(networks[c][0])}</span></label>`,
      )
      .join('')}</div>
  </fieldset>`
}
function bindChainPicker(form, addrInput) {
  const box = form.querySelector('.chainBox')
  if (!box) return
  const allCb = box.querySelector('[name=allChains]')
  const grid = box.querySelector('.chainGrid')
  const sync = () => {
    grid.hidden = allCb.checked
    if (addrInput) {
      const tType = chainType(addrInput.value.trim())
      box.hidden = tType === 'sol'
    }
  }
  allCb.onchange = sync
  if (addrInput) addrInput.oninput = sync
  sync()
}
function readPickedChains(form, address) {
  if (chainType(address) === 'sol') return []
  const allCb = form.querySelector('[name=allChains]')
  if (!allCb || allCb.checked) return []
  const picked = [...form.querySelectorAll('input[name="chains"]:checked')].map((el) => el.value)
  if (!picked.length) throw Error(t('pickAtLeastOneChain'))
  return picked
}
function edit(w) {
  const isSol = w && chainType(w.address) === 'sol'
  const initPrefs = normalizeWalletPrefs(w?.prefs)
  const initChains = w?.chains || []
  const allActionKeys = Object.keys(actions)
  const renderProfileOpts = (selectedId) =>
    `<option value="">${esc(t('customNoProfile'))}</option>` +
    profiles
      .map(
        (p) =>
          `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.name)}</option>`,
      )
      .join('')
  modal(
    w ? t('editWalletModalTitle') : t('addWalletModalTitle'),
    (!w
      ? `<div class="line"><span class="grow">${esc(t('publicAddrOnlyHint'))}</span>${btn('import', 'import', t('batchImport'), 'bare')}</div>`
      : '') +
      `<section class="modalSection">
        <div class="secHead"><strong>${esc(t('walletInfo'))}</strong></div>
        ${field(
          'address',
          t('walletAddress'),
          w?.address,
          t('walletAddrPh'),
          w ? 'readonly' : 'required maxlength="44"',
        )}
        <div class="twoCol">
          ${field('label', t('nameLabel'), w?.label, t('optional'), 'maxlength="64"')}
          ${groupField(w?.group ?? (examples() ? '' : page() === 'wallet' ? group : filters.group))}
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>${esc(t('alertProfile'))} <em class="newPill">NEW</em></strong><small>${esc(t('alertProfileDesc'))}</small></div>
        <div class="line profileBar">
          <select name="profileId" class="grow" aria-label="${esc(t('selectProfile'))}">${renderProfileOpts(initPrefs.profileId)}</select>
          <button type="button" id="saveProfToggle" class="subBtn">${esc(t('saveAsProfile'))}</button>
          <button type="button" id="delProfBtn" class="bare danger" ${initPrefs.profileId ? '' : 'hidden'}>${esc(t('delete'))}</button>
        </div>
        <div id="newProfRow" class="line" hidden>
          <input type="text" name="newProfileName" placeholder="${esc(t('profileNamePh'))}" maxlength="40" class="grow">
          <button type="button" id="saveProfConfirm" class="primary">${esc(t('saveProfile'))}</button>
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>${esc(t('alertChannels'))}</strong></div>
        <div class="switchList">
          <label class="switchCard">
            <div><b>${esc(t('inAppTradeAlerts'))}</b><small>${esc(t('inAppTradeAlertsDesc'))}</small></div>
            <input type="checkbox" class="toggle" name="inApp" value="1" ${initPrefs.inApp ? 'checked' : ''}>
          </label>
          <label class="switchCard">
            <div><b>${esc(t('tgPush'))}</b><small>${esc(tg.enabled ? t('tgPushDescOn') : t('tgPushDescOff'))}</small></div>
            <input type="checkbox" class="toggle" name="tg" value="1" ${initPrefs.tg ? 'checked' : ''}>
          </label>
          <label class="switchCard">
            <div><b>${esc(t('syncFilterFeed'))}</b><small>${esc(t('syncFilterFeedDesc'))}</small></div>
            <input type="checkbox" class="toggle" name="filterFeed" value="1" ${initPrefs.filterFeed ? 'checked' : ''}>
          </label>
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>${esc(t('monitorFilterSec'))}</strong><button type="button" id="resetWalletPrefs" class="bare linkBtn">${esc(t('resetDefault'))}</button></div>
        <details class="filterBox" id="walletKindsBox">
          <summary><div class="grow"><b>${esc(t('txTypeFilter'))}</b><small>${esc(t('txTypeFilterDesc'))}</small></div><span class="sumCount" id="wKindsCount"></span></summary>
          <div class="chipPreview" id="wKindsPreview"></div>
          <div class="filterBody">
            <div class="line limits">
              <button type="button" data-wkinds="">${esc(t('selectAllBtn'))}</button>
              <button type="button" data-wkinds="${SWAP_KINDS}">${esc(t('swapOnly'))}</button>
              <button type="button" data-wkinds="${DEFI_KINDS}">${esc(t('defiTab'))}</button>
              <button type="button" data-wkinds="${TRANSFER_KINDS}">${esc(t('transfers'))}</button>
              <button type="button" data-wkinds="${AUTH_KINDS}">${esc(t('approvals'))}</button>
            </div>
            <div class="kindGrid">${allActionKeys
              .map(
                (k) =>
                  `<label class="check kindOpt"><input type="checkbox" name="wkinds" value="${k}" ${!initPrefs.kinds.length || initPrefs.kinds.includes(k) ? 'checked' : ''}><span class="badge ${k}">${esc(actionLabel(k))}</span></label>`,
              )
              .join('')}</div>
          </div>
        </details>
        <details class="filterBox chainBox" id="walletChainsBox" ${isSol ? 'hidden' : ''}>
          <summary><div class="grow"><b>${esc(t('evmChainSelect'))}</b><small>${esc(t('evmChainSelectDesc'))}</small></div><span class="sumCount" id="wChainsCount"></span></summary>
          <div class="chipPreview" id="wChainsPreview"></div>
          <div class="filterBody">
            <label class="check"><input type="checkbox" name="allChains" value="1" ${initChains.length ? '' : 'checked'}>${esc(t('monitorAllEvmDefault'))}</label>
            <div class="chainGrid" ${initChains.length ? '' : 'hidden'}>${evmChains
              .map(
                (c) =>
                  `<label class="check chainOpt"><input type="checkbox" name="chains" value="${c}" ${!initChains.length || initChains.includes(c) ? 'checked' : ''}>${chainLogo(c)}<span>${esc(networks[c][0])}</span></label>`,
              )
              .join('')}</div>
          </div>
        </details>
        <div class="filterRow">
          <div class="grow"><b>${esc(t('minUsdTitle'))}</b><small>${esc(t('minUsdDesc'))}</small></div>
          <div class="usdInput"><span>$</span><input type="number" name="minUsd" min="0" step="any" placeholder="0.00" value="${initPrefs.minUsd || ''}"></div>
        </div>
        <div class="line limits">
          ${[0, 100, 500, 1000, 10000].map((n) => `<button type="button" data-wmin="${n}">${n ? '≥ ' + compactUsd(n) : esc(t('unlimitedShort'))}</button>`).join('')}
        </div>
        <label class="switchCard compact">
          <div><b>${esc(t('newTradeOnlyTitle'))}</b><small>${esc(t('newTradeOnlyDesc'))}</small></div>
          <input type="checkbox" class="toggle" name="newTradeOnly" value="1" ${initPrefs.newTradeOnly ? 'checked' : ''}>
        </label>
        <div class="tokenFilterWrap">
          <label class="switchCard compact">
            <div><b>${esc(t('tokenFilterTitle'))}</b><small>${esc(t('tokenFilterDesc'))}</small></div>
            <input type="checkbox" class="toggle" name="tokenFilter" value="1" ${initPrefs.tokenFilter ? 'checked' : ''}>
          </label>
          <div id="wTokenInputWrap" ${initPrefs.tokenFilter ? '' : 'hidden'}>
            <textarea rows="2" name="tokens" placeholder="${esc(t('tokenFilterPh'))}">${esc((initPrefs.tokens || []).join(', '))}</textarea>
          </div>
        </div>
        <div class="chainRulesBox">
          <div class="secHead">
            <div><b>${esc(t('chainRulesTitle'))}</b><small>${esc(t('chainRulesDesc'))}</small></div>
            <button type="button" id="addChainRuleBtn" class="subBtn">${esc(t('addRuleBtn'))}</button>
          </div>
          <div id="chainRulesList" data-empty="${esc(t('chainRulesEmpty'))}"></div>
        </div>
      </section>`,
    (data, form) => {
      const addrVal = data.address.trim()
      if (!chainType(addrVal)) throw Error(t('errInvalidAddr'))
      const chains = readPickedChains(form, addrVal)
      const prefs = readWalletPrefsFromForm(form, addrVal)
      return write(w ? 'edit' : 'add', {
        rows: [{ address: addrVal, label: data.label, group: data.group, chains, prefs }],
      })
    },
    w ? t('applySettings') : t('startMonitoringBtn'),
    true,
  )
  bindWalletEditor(dialog.querySelector('form'), w ? null : dialog.querySelector('form').elements.address, initPrefs.chainRules || [])
}
function readChainRulesFromForm(form) {
  const out = []
  for (const row of form.querySelectorAll('.cRuleRow')) {
    const chain = row.querySelector('[data-cr="chain"]').value
    const rawTargets = String(row.querySelector('[data-cr="targets"]').value || '')
      .split(/[\s,，]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!rawTargets.length) throw Error(t('errChainRuleTargets', { chain: networks[chain]?.[0] || chain }))
    out.push({
      chain,
      targets: rawTargets,
      only: !!row.querySelector('[data-cr="only"]').checked,
      bypassMinUsd: !!row.querySelector('[data-cr="bypass"]').checked,
    })
  }
  return out
}
function readWalletPrefsFromForm(form, address = '') {
  const allActionKeys = Object.keys(actions)
  const pickedKinds = [...form.querySelectorAll('input[name="wkinds"]:checked')].map((el) => el.value)
  if (!pickedKinds.length) throw Error(t('errPickOneKind'))
  const kinds = pickedKinds.length >= allActionKeys.length ? [] : pickedKinds
  const tokenFilter = !!form.elements.tokenFilter?.checked
  const rawTokens = String(form.elements.tokens?.value || '')
    .split(/[\s,，]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (tokenFilter && !rawTokens.length) throw Error(t('errTokenFilterEmpty'))
  const chainRules = readChainRulesFromForm(form)
  return normalizeWalletPrefs(
    {
      profileId: form.elements.profileId?.value || '',
      inApp: !!form.elements.inApp?.checked,
      tg: !!form.elements.tg?.checked,
      filterFeed: !!form.elements.filterFeed?.checked,
      kinds,
      minUsd: Number(form.elements.minUsd?.value || 0),
      newTradeOnly: !!form.elements.newTradeOnly?.checked,
      tokenFilter,
      tokens: rawTokens,
      chainRules,
    },
    address,
  )
}
function bindWalletEditor(form, addrInput, initialChainRules = []) {
  const allActionKeys = Object.keys(actions)
  const profSel = form.elements.profileId
  const delProfBtn = form.querySelector('#delProfBtn')
  const newProfRow = form.querySelector('#newProfRow')
  const saveProfToggle = form.querySelector('#saveProfToggle')
  const saveProfConfirm = form.querySelector('#saveProfConfirm')
  const chainBox = form.querySelector('#walletChainsBox')
  const allChainsCb = form.elements.allChains
  const chainGrid = form.querySelector('.chainGrid')
  const tokenWrap = form.querySelector('#wTokenInputWrap')
  const rulesList = form.querySelector('#chainRulesList')
  const addRuleBtn = form.querySelector('#addChainRuleBtn')

  function currentAllowedChains() {
    const addr = (addrInput ? addrInput.value : form.elements.address?.value || '').trim()
    return chainType(addr) === 'sol' ? ['sol'] : evmChains
  }
  function renderChainRuleRow(rule = {}) {
    const allowed = currentAllowedChains()
    const chain = allowed.includes(rule.chain) ? rule.chain : allowed[0]
    const row = document.createElement('div')
    row.className = 'cRuleRow'
    row.innerHTML = `<div class="line">
      <select data-cr="chain" aria-label="${esc(t('ruleChain'))}">${allowed
        .map((c) => `<option value="${c}" ${c === chain ? 'selected' : ''}>${esc(networks[c][0])}</option>`)
        .join('')}</select>
      <input type="text" data-cr="targets" class="grow" placeholder="${esc(t('chainRuleTargetsPh'))}" value="${esc((rule.targets || []).join(', '))}">
      <button type="button" class="bare square" data-cr="del" title="${esc(t('removeRule'))}">${icon('close', 15)}</button>
    </div>
    <div class="cRuleOpts">
      <label class="check"><input type="checkbox" data-cr="only" ${rule.only !== false ? 'checked' : ''}>${esc(t('chainRuleOnly'))}</label>
      <label class="check"><input type="checkbox" data-cr="bypass" ${rule.bypassMinUsd !== false ? 'checked' : ''}>${esc(t('chainRuleBypass'))}</label>
    </div>`
    row.querySelector('[data-cr="del"]').onclick = () => row.remove()
    rulesList.append(row)
  }
  function setChainRules(list = []) {
    rulesList.innerHTML = ''
    for (const r of list) renderChainRuleRow(r)
  }
  addRuleBtn.onclick = () => renderChainRuleRow({ chain: currentAllowedChains()[0], targets: [], only: true, bypassMinUsd: true })
  setChainRules(initialChainRules)

  function syncPreviews() {
    const pickedKinds = [...form.querySelectorAll('input[name="wkinds"]:checked')].map((el) => el.value)
    form.querySelector('#wKindsCount').textContent =
      pickedKinds.length >= allActionKeys.length
        ? t('allCountTypes', { n: allActionKeys.length })
        : t('partialTypes', { a: pickedKinds.length, b: allActionKeys.length })
    const kPrev = form.querySelector('#wKindsPreview')
    kPrev.innerHTML =
      pickedKinds.length >= allActionKeys.length
        ? `<span class="miniChip">${esc(t('allTxTypes'))}</span>`
        : pickedKinds
            .slice(0, 6)
            .map((k) => `<span class="miniChip">${esc(actionLabel(k))}</span>`)
            .join('') +
          (pickedKinds.length > 6 ? `<span class="miniChip muted">+${pickedKinds.length - 6}</span>` : '')

    if (addrInput) chainBox.hidden = chainType(addrInput.value.trim()) === 'sol'
    if (allChainsCb && chainGrid) {
      chainGrid.hidden = allChainsCb.checked
      const pickedChains = allChainsCb.checked
        ? evmChains
        : [...form.querySelectorAll('input[name="chains"]:checked')].map((el) => el.value)
      form.querySelector('#wChainsCount').textContent = allChainsCb.checked
        ? t('allCountChains', { n: evmChains.length })
        : t('partialChains', { a: pickedChains.length, b: evmChains.length })
      form.querySelector('#wChainsPreview').innerHTML = allChainsCb.checked
        ? `<span class="miniChip">${esc(t('allEnabledEvm'))}</span>`
        : pickedChains
            .map((c) => `<span class="miniChip">${esc(networks[c][0])}</span>`)
            .join('') || `<span class="miniChip danger">${esc(t('noChainSelected'))}</span>`
    }
    tokenWrap.hidden = !form.elements.tokenFilter.checked
    delProfBtn.hidden = !profSel.value
  }

  function applyValuesToForm(vals) {
    const p = normalizeWalletPrefs(vals)
    form.elements.inApp.checked = p.inApp
    form.elements.tg.checked = p.tg
    form.elements.filterFeed.checked = p.filterFeed
    form.elements.minUsd.value = p.minUsd || ''
    form.elements.newTradeOnly.checked = p.newTradeOnly
    form.elements.tokenFilter.checked = p.tokenFilter
    form.elements.tokens.value = (p.tokens || []).join(', ')
    const kSet = new Set(p.kinds.length ? p.kinds : allActionKeys)
    for (const el of form.querySelectorAll('input[name="wkinds"]')) el.checked = kSet.has(el.value)
    if (allChainsCb) {
      const ch = Array.isArray(vals.chains) ? vals.chains : []
      allChainsCb.checked = !ch.length
      for (const el of form.querySelectorAll('input[name="chains"]'))
        el.checked = !ch.length || ch.includes(el.value)
    }
    setChainRules(p.chainRules || [])
    syncPreviews()
  }

  profSel.onchange = () => {
    const p = profiles.find((x) => x.id === profSel.value)
    if (p) applyValuesToForm(p)
    else syncPreviews()
  }
  saveProfToggle.onclick = () => {
    newProfRow.hidden = !newProfRow.hidden
    if (!newProfRow.hidden) form.elements.newProfileName.focus()
  }
  saveProfConfirm.onclick = async () => {
    const name = form.elements.newProfileName.value.trim()
    if (!name) {
      form.querySelector('#error').textContent = t('errProfileName')
      return
    }
    try {
      const prefs = readWalletPrefsFromForm(form)
      const chains =
        !chainBox.hidden && allChainsCb && !allChainsCb.checked
          ? [...form.querySelectorAll('input[name="chains"]:checked')].map((el) => el.value)
          : []
      if (!chainBox.hidden && allChainsCb && !allChainsCb.checked && !chains.length)
        throw Error(t('pickAtLeastOneChain'))
      await api('update', { op: 'profile', name, chains, ...prefs })
      const cfg = await api('config')
      profiles = cfg.profiles || []
      const created = profiles.find((x) => x.name === name)
      profSel.innerHTML =
        `<option value="">${esc(t('customNoProfile'))}</option>` +
        profiles
          .map(
            (p) =>
              `<option value="${esc(p.id)}" ${p.id === created?.id ? 'selected' : ''}>${esc(p.name)}</option>`,
          )
          .join('')
      form.elements.newProfileName.value = ''
      newProfRow.hidden = true
      form.querySelector('#error').textContent = ''
      toast(t('profileSaved'))
      syncPreviews()
    } catch (err) {
      form.querySelector('#error').textContent = err.message
    }
  }
  delProfBtn.onclick = async () => {
    const id = profSel.value
    if (!id) return
    try {
      await api('update', { op: 'removeProfile', id })
      profiles = profiles.filter((p) => p.id !== id)
      profSel.innerHTML =
        `<option value="">${esc(t('customNoProfile'))}</option>` +
        profiles.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')
      profSel.value = ''
      toast(t('profileDeleted'))
      syncPreviews()
    } catch (err) {
      form.querySelector('#error').textContent = err.message
    }
  }
  form.querySelector('#resetWalletPrefs').onclick = () => {
    profSel.value = ''
    applyValuesToForm({ ...DEFAULT_WALLET_PREFS, chains: [] })
  }
  for (const b of form.querySelectorAll('[data-wkinds]')) {
    b.onclick = () => {
      const list = b.dataset.wkinds ? b.dataset.wkinds.split(',') : allActionKeys
      const set = new Set(list)
      for (const el of form.querySelectorAll('input[name="wkinds"]')) el.checked = set.has(el.value)
      syncPreviews()
    }
  }
  for (const b of form.querySelectorAll('[data-wmin]')) {
    b.onclick = () => {
      form.elements.minUsd.value = +b.dataset.wmin ? b.dataset.wmin : ''
    }
  }
  form.addEventListener('change', (e) => {
    if (e.target !== profSel) syncPreviews()
  })
  if (addrInput) addrInput.oninput = syncPreviews
  syncPreviews()
}
function upload() {
  const review = (text, group) => reviewCSV(text, group.trim(), wallets.map(w => w.address))
  modal(
    t('batchImport'),
    `<p>${esc(t('importModalDesc'))}</p>
    <input type="file" id="file" accept=".csv,.txt" aria-label="${esc(t('chooseWalletFile'))}">
    <textarea rows="4" name="csv" aria-label="${esc(t('walletListLabel'))}" placeholder="address,label,group" required></textarea>
    ${groupField()}<small>${esc(t('importGroupHint'))}</small>
    <section id="csvReview" aria-live="polite" hidden></section>`,
    (f) => {
      const { rows, issues, additions } = review(f.csv, f.group)
      if (!rows.length || !additions) throw Error(t('errNoNewWallets'))
      if (rows.length > 2000) throw Error(t('errMax2000'))
      if (issues.length && !f.skip) throw Error(t('errFixOrSkip'))
      return write('add', { rows })
    },
    t('importWalletsBtn'),
  )
  const form = dialog.querySelector('form'), csv = form.elements.csv
  const button = form.querySelector('[type=submit]'), panel = $('#csvReview')
  const file = $('#file')
  function preview() {
    form.querySelector('#error').textContent = ''
    const { rows, issues, duplicates, additions, evm, sol } = review(csv.value, form.elements.group.value)
    const tooMany = rows.length > 2000
    panel.hidden = !rows.length && !issues.length
    panel.innerHTML = `<strong>${esc(t('canAddNWallets', { n: additions }))}</strong>
      <div>${esc(t('csvSummary', { valid: rows.length, evm, sol, dup: duplicates }))}</div>`
    button.textContent = additions ? t('importNWalletsBtn', { n: additions }) : t('importWalletsBtn')
    button.disabled = !additions || tooMany || issues.length > 0
    if (tooMany) form.querySelector('#error').textContent = t('errMax2000')
    if (!issues.length) return
    const detail = document.createElement('div')
    detail.className = 'csvIssues'
    detail.textContent = issues
      .map((x) => `${t('csvLine', { line: x.line })}  ${x.hint}  ${translateCsvProblem(x.problem)}`)
      .join('\n')
    panel.append(detail)
    if (!additions || tooMany) return
    panel.insertAdjacentHTML('beforeend', `<label class="csvSkip"><input type="checkbox" name="skip" required>${esc(t('csvSkipIssues', { n: issues.length }))}</label>`)
    form.elements.skip.onchange = () => { button.disabled = !form.elements.skip.checked }
  }
  csv.oninput = form.elements.group.oninput = preview
  preview()
  file.onchange = async () => {
    const source = file.files[0]
    if (!source) return
    csv.value = ''
    preview()
    csv.readOnly = true
    try {
      const text = await source.text()
      if (file.files[0] !== source || !form.isConnected) return
      csv.value = text
      preview()
    } catch {
      form.querySelector('#error').textContent = t('errReadFile')
    } finally {
      if (file.files[0] === source) csv.readOnly = false
    }
  }
}
function exportCSV() {
  const quote = (x) => '"' + x.replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"'
  const data = [
    'address,label,group',
    ...wallets
      .filter((w) => !selected.size || selected.has(w.address))
      .map((w) => [w.address, w.label, w.group].map(quote).join(',')),
  ]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + data.join('\r\n')], { type: 'text/csv' }))
  a.download = 'opencielo-wallets.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
const minimum = (v) =>
  field('min', t('minUsdLabel'), v || '', t('minUsdUnset'), 'type="number" step="any" min="0"') +
  `<p>${esc(t('minUsdHint'))}</p>`
function rule(r = {}) {
  modal(
    t('tgRuleTitle'),
    field('name', t('ruleName'), r.name, t('ruleNamePh'), 'required maxlength="60"') +
      '<div class="line">' +
      select('chain', r.chain, networks, t('allNetworks')) +
      select('kind', r.kind, actionLabelsMap(Object.keys(transferActions)), t('allTypes')) +
      '</div>' +
      groupSelect(r.group, [
        ...new Set([...wallets.map((w) => w.group), r.group].filter(Boolean)),
      ]) +
      field('address', t('singleWalletLimit'), r.address, t('singleWalletPh')) +
      field('token', t('tokenLabel'), r.token, t('tokenPh')) +
      minimum(r.min),
    (f) => write('rule', { ...r, ...f }),
  )
}
function healthPanel() {
  const alchemy = Object.values(status).find((v) => v.stream)?.stream?.usage
  const bar = (label, u) =>
    u
      ? `<div class="quota"><div class="line">${label}<span class="grow"></span>${fmt(u.used)} / ${fmt(u.limit)}</div><progress value="${u.used}" max="${u.limit}"></progress></div>`
      : ''
  const names = {
    ok: t('stOk'),
    idle: t('stIdle'),
    error: t('stError'),
    slow: t('stSlow'),
    off: t('stOff'),
  }
  return (
    bar('Alchemy · CU', alchemy) +
    bar('Helius · credits', status.sol?.usage) +
    (alchemy || status.sol?.usage ? `<small>${esc(t('quotaNote'))}</small>` : '') +
    Object.entries(status)
      .map(([k, v]) => {
        const retry = v.retryAt ? Math.max(0, Math.ceil((v.retryAt - Date.now()) / 1000)) : 0
        const line = [
          v.height ? '#' + v.height : '',
          v.time ? time(v.time) : '',
          v.time ? t('secFromBlock', { n: Math.max(0, Math.round(Date.now() / 1000 - v.time)) }) : '',
          v.lag > 0 ? (v.state === 'error' ? t('lastLagBlocks', { n: v.lag }) : t('lagBlocks', { n: v.lag })) : '',
          v.total ? t('subscribedCount', { a: v.subscriptions, b: v.total }) : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const source = [
          translateBackendText(v.provider),
          v.mode === 'local' ? t('modeLocal') : v.mode === 'logs' ? t('modeLogs') : '',
          v.switches ? t('switchedCount', { n: v.switches }) : '',
          v.calls ? t('httpCallsCount', { n: fmt(v.calls) }) : '',
          v.cycle && v.total ? t('repairCycleSec', { n: v.cycle }) : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const error =
          v.state === 'error'
            ? (translateBackendText(v.error) || t('recovering')) +
              (retry ? t('retryInSec', { n: retry }) : t('retryingNow'))
            : v.lastIssue && Date.now() - v.issueAt < 90000
              ? t('recentHandled', { msg: translateBackendText(v.lastIssue) })
              : translateBackendText(v.error)
        const s = v.stream
        const detail = s
          ? [
              'Alchemy',
              s.mode === 'webhook'
                ? s.lastHook
                  ? t('webhookReceived', { ago: ago(s.lastHook / 1000) })
                  : t('webhookPending')
                : 'WS ' + s.active + '/' + s.total,
              s.repair ? t('repairOn') : t('subOnly'),
              s.mode === 'ws' && (['base', 'bsc'].includes(k) || s.logsOnly) && native
                ? s.repair
                  ? t('nativeViaRepair')
                  : t('noStandaloneNative')
                : '',
              t('hitsCount', { n: s.received }),
              t('pendingCount', { n: s.pending || 0 }),
              s.missed ? t('unparsedCount', { n: s.missed }) : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : ''
        return `<div class="item"><div class="line">${chainLogo(k)}${networks[k][0]}<span class="grow"></span><span class="healthTag ${v.state}">${esc(s && v.state === 'error' ? t('stRepairErr') : v.state === 'slow' && (k === 'sol' || s?.issue) ? t('stSubRecovering') : names[v.state])}</span></div>
      ${detail ? '<small>' + esc(detail) + '</small>' : ''}${s?.issue ? '<small class="fault">' + esc(translateBackendText(s.issue)) + '</small>' : ''}
      ${line ? '<small>' + esc(line) + '</small>' : ''}${source ? '<small>' + esc(source) + '</small>' : ''}
      ${error ? '<small class="fault">' + esc(error) + '</small>' : ''}</div>`
      })
      .join('') +
    `<div class="item"><div class="line">${icon('send')} Telegram <span class="grow"></span>${esc(tg.enabled ? t('tgStatusConfigured', { n: tg.pending }) : t('tgStatusUnconfigured'))}</div>
  ${tg.enabled && !rules.some((r) => r.enabled) ? `<small class="fault">${esc(t('tgNoEnabledRule'))}</small>` : ''}
  <small>${tg.last ? esc(t('tgLastSuccess', { t: time(tg.last / 1000) })) : ''} ${esc(tg.error)}</small></div>
  <p>${esc(t('healthFooterLine1', { native: native ? t('on') : t('off'), prices: prices ? t('bgPricing', { n: priceJobs || 0 }) : t('off') }))}<br>
  ${esc(t('healthFooterLine2', { solMode: status.sol?.indexed ? t('solIndexed') : t('solDirectOnly'), backlog: status.sol?.backlog || 0 }))}</p>`
  )
}
function health() {
  modal(
    t('statusModalTitle'),
    '<div id="healthPanel">' + healthPanel() + '</div>' + (emailLogin ? btn('logout', '', t('logout'), 'bare') : ''),
  )
}
function details(e) {
  const auth = isAllowance(e)
  const base = networks[e.chain][2],
    sol = e.chain === 'sol'
  const link = (id, path) =>
    `<a class="mono" href="${base}/${path}/${encodeURIComponent(id)}" target="_blank" rel="noreferrer">${esc(id)} ${icon('external', 13)}</a>`
  const primary = primaryTokenLeg(e)
  const charts = !auth && primary ? tokenChartUrls(e.chain, primary.id) : null
  const execP = swapExecPrice(e)
  const peerLabel = translateBackendText(e.peerLabel)
  const protoText = translateBackendText(e.protocol)
  const noteText = translateBackendText(e.note)
  const metaBits = [
    e.watchHit ? t('detailWatchHit') : '',
    e.firstBuy ? t('detailFirstBuy') : '',
    e.multiBuys >= 2 ? t('detailMultiBuy', { n: e.multiBuys }) : '',
    execP ? t('detailPrice', { p: execP.formatted, sym: execP.symbol }) : '',
    e.mc ? t('detailMc', { v: compactUsd(e.mc) }) : '',
    e.tokenCreated ? t('detailAge', { v: tokenAge(e.tokenCreated, e.time) }) : '',
  ].filter(Boolean)
  modal(
    t('txDetailsTitle'),
    identity(e) +
      `<p>${networks[e.chain][0]} · ${time(e.time)} · ${esc(actionLabel(e.kind))}${protoText ? ' · ' + esc(protoText) : ''}${auth ? ' · ' + esc(t('allowanceChangeOnly')) : ' · ' + estimate(e)}${execP ? ' · @ ' + esc(execP.formatted + '/' + execP.symbol) : ''}</p>` +
      (metaBits.length ? `<div class="line detailMeta">${metaBits.map((b) => `<span class="metaPill">${esc(b)}</span>`).join('')}</div>` : '') +
      (charts
        ? `<div class="line detailLinks">${charts.gmgn ? `<a class="extBtn" href="${charts.gmgn}" target="_blank" rel="noreferrer">${esc(t('viewOnGmgn'))} ${icon('external', 13)}</a>` : ''}<a class="extBtn" href="${charts.dexscreener}" target="_blank" rel="noreferrer">${esc(t('viewOnDexs'))} ${icon('external', 13)}</a></div>`
        : '') +
      (noteText ? `<p>${esc(noteText)}</p>` : '') +
      (e.early ? `<p>${esc(t('earlyBlockDetail'))}</p>` : '') +
      (e.historical
        ? `<p>${esc(t('historicalBackfill'))}</p>`
        : e.firstSeen
          ? `<div class="item"><b>${esc(translateBackendText(e.firstSource))} · ${esc(t('firstIndexed'))}</b><small>${time(e.firstSeen / 1000)} · ${esc(t('secAfterBlock', { s: ((e.firstSeen - e.time * 1000) / 1000).toFixed(1) }))}</small><small>${esc(t('confirmDelayHint'))}</small></div>`
          : '') +
      (e.id < 0
        ? `<p>${esc(t('demoDataHint'))}</p>`
        : `<div class="line">${link(e.address, sol ? 'account' : 'address')}${small('copy', 'copy', t('copyWallet'), e.address)}</div>`) +
      (auth
        ? `<div class="item"><b>${esc(e.unlimited ? t('unlimitedApprove') : t('newAllowance'))} · ${esc(e.legs[0].symbol)}</b><p class="mono">${esc(e.legs[0].amount)}</p>
      ${esc(t('tokenContract'))}<div class="line">${link(e.legs[0].id, 'token')}${small('copy', 'copy', t('copyTokenContract'), e.legs[0].id)}</div>
      ${esc(t('spenderDetail'))}${peerLabel ? ' · ' + esc(peerLabel) : ''}<div class="line">${link(e.peer, 'address')}${small('copy', 'copy', t('copySpender'), e.peer)}</div></div>`
        : e.legs
            .map(
              (l) =>
                `<div class="item"><div class="line">${tokenIcon(e.chain, l.id, l.symbol)}<b>${l.amount.startsWith('-') ? '' : '+'}${esc(l.amount)} ${esc(l.symbol)}</b>${isSpoofToken(e.chain, l.id, l.symbol) ? `<small class="spoofTag">${esc(t('spoofDetailTag'))}</small>` : ''}${l.inferred ? `<small class="inferredTag">${esc(t('inferredTag'))}</small>` : ''}</div>${e.id > 0 && l.id !== 'native' ? link(l.id, 'token') : ''}</div>`,
            )
            .join('')) +
      (e.id > 0
        ? `<p>${!auth && e.peer ? (peerLabel ? esc(t('peerProtocolLabel')) + '<b>' + esc(peerLabel) + '</b><br>' : esc(t('singlePeerAddr')) + '<br>') + link(e.peer, 'address') + '<br>' : ''}${esc(t('txHash'))} · #${e.height}<br>${link(e.hash, 'tx')}</p>`
        : '') +
      (auth
        ? `<p>${esc(t('allowanceNote'))}</p>`
        : (e.id > 0
            ? e.priceTime && e.usd != null
              ? `<div class="item"><b>${esc(t('refValuation'))} · ${esc(usd(e.usd))}</b>
          ${execP ? `<small>${esc(t('swapPrice'))} · <b>${esc(execP.formatted)} / ${esc(execP.symbol)}</b></small>` : ''}
          <small>${esc(e.priceSource || 'DefiLlama')} · ${esc(e.pricePool ? t('queryTime') : t('quoteTime'))} ${time(e.priceTime)}</small>
          <small>${esc(t('pricedAsset'))} · ${esc(e.pricedId)}</small>${e.unitPrice ? `<small>${esc(t('unitPrice'))} · ${esc(fmtUnitPrice(e.unitPrice))}</small>` : ''}
          ${
            e.pricePool
              ? `<small>${esc(e.pricePool.dex)} · ${esc(t('poolLiquidity'))} ${usd(e.pricePool.liquidity)}</small>
          <small>${esc(t('poolAddress'))} · <span class="mono">${esc(e.pricePool.address)}</span></small>
          <small>${esc(t('poolPriceCaveat'))}</small>`
              : ''
          }</div>`
              : e.pricePending
                ? `<p>${esc(t('pricingInProgress'))}</p>`
                : '<p>' +
                  esc(e.kind === 'multi' ? t('multiAssetNoUsd') : t('missingPriceNote')) +
                  '</p>'
            : '') + `<p>${esc(t('netFlowCaveat'))}</p>`) +
      btn('history', 'feed', t('onlyThisWallet'), '', '', e.address),
  )
  if (e.pricePending) dialog.dataset.pending = String(e.id)
}
function setFilter(f) {
  filters = { ...blank(), ...f }
  persistFilters()
  paint()
}
function saveViews() {
  localStorage.setItem('views', JSON.stringify(presets))
  side()
}
function unlockAudio() {
  if (!sound) return null
  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return null
      audioCtx = new Ctx()
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
    return audioCtx
  } catch {
    return null
  }
}
for (const ev of ['pointerdown', 'keydown']) {
  window.addEventListener(ev, () => { if (sound) unlockAudio() }, { passive: true })
}
function beep(force = false) {
  if (!sound && !force) return
  const now = Date.now()
  if (!force && now - lastBeep < 600) return
  lastBeep = now
  const ctx = unlockAudio()
  if (!ctx) return
  const play = () => {
    const t0 = ctx.currentTime + 0.01
    const notes = [
      { freq: 880, start: 0, dur: 0.19, peak: 0.32 },
      { freq: 1318.5, start: 0.11, dur: 0.34, peak: 0.38 },
    ]
    for (const n of notes) {
      const osc = ctx.createOscillator()
      const harm = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      harm.type = 'sine'
      osc.frequency.setValueAtTime(n.freq, t0 + n.start)
      harm.frequency.setValueAtTime(n.freq * 2, t0 + n.start)
      gain.gain.setValueAtTime(0.0001, t0 + n.start)
      gain.gain.linearRampToValueAtTime(n.peak, t0 + n.start + 0.014)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.start + n.dur)
      const hGain = ctx.createGain()
      hGain.gain.value = 0.25
      osc.connect(gain)
      harm.connect(hGain)
      hGain.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0 + n.start)
      harm.start(t0 + n.start)
      osc.stop(t0 + n.start + n.dur + 0.02)
      harm.stop(t0 + n.start + n.dur + 0.02)
    }
  }
  if (ctx.state === 'suspended') ctx.resume().then(play).catch(() => {})
  else play()
}
document.addEventListener('click', async (e) => {
  if (e.target.closest('a[data-ext]')) return
  const t = e.target.closest('[data-act]'),
    act = t?.dataset.act,
    v = t?.dataset.v
  if (t || !e.target.closest('#library')) $('#library').open = false
  if (act !== 'menu' && (t || e.target.closest('a') || !e.target.closest('aside')))
    document.body.classList.remove('open')
  if (!t) return
  const w = wallets.find((w) => w.address === v),
    r = rules.find((r) => r.id === v),
    addresses = v ? [v] : [...selected]
  try {
    switch (act) {
      case 'theme':
        theme(document.documentElement.dataset.theme !== 'light')
        localStorage.setItem('theme', document.documentElement.dataset.theme)
        break
      case 'density':
        density = v === 'lite' ? 'lite' : 'classic'
        document.documentElement.dataset.density = density
        localStorage.setItem('density', density)
        top()
        break
      case 'menu':
        document.body.classList.toggle('open')
        break
      case 'close':
        dialog.close()
        break
      case 'add':
        edit()
        break
      case 'edit':
        edit(w)
        break
      case 'import':
        upload()
        break
      case 'csv':
        exportCSV()
        break
      case 'copy':
        await navigator.clipboard.writeText(v)
        toast(t('addrCopied'))
        break
      case 'hide':
        localStorage.setItem('hideDemo', '1')
        preview = false
        setFilter(blank())
        break
      case 'demo':
        preview = true
        setFilter(blank())
        break
      case 'reset':
        setFilter(blank())
        break
      case 'kind':
        setFilter({ ...filters, kind: v, newTrades: '', multiBuys: '' })
        break
      case 'quick':
        if (v === 'all') setFilter({ ...filters, kind: '', newTrades: '', multiBuys: '' })
        else if (v === 'newTrades')
          setFilter({
            ...filters,
            newTrades: filters.newTrades === '1' ? '' : '1',
            multiBuys: '',
            kind: '',
          })
        else if (v === 'multiBuys')
          setFilter({
            ...filters,
            multiBuys: filters.multiBuys === '1' ? '' : '1',
            newTrades: '',
            kind: '',
          })
        else if (v === 'swap')
          setFilter({
            ...filters,
            kind: filters.kind === SWAP_KINDS ? '' : SWAP_KINDS,
            newTrades: '',
            multiBuys: '',
          })
        else if (v === 'defi')
          setFilter({
            ...filters,
            kind: filters.kind === DEFI_KINDS ? '' : DEFI_KINDS,
            newTrades: '',
            multiBuys: '',
          })
        else if (v === 'transfer')
          setFilter({
            ...filters,
            kind: filters.kind === TRANSFER_KINDS ? '' : TRANSFER_KINDS,
            newTrades: '',
            multiBuys: '',
          })
        else if (v === 'auth')
          setFilter({
            ...filters,
            kind: filters.kind === AUTH_KINDS ? '' : AUTH_KINDS,
            newTrades: '',
            multiBuys: '',
          })
        break
      case 'spam':
        setFilter({ ...filters, hideSpam: filters.hideSpam === '1' ? '0' : '1' })
        break
      case 'txtypes': {
        const picked = new Set(filters.kind ? filters.kind.split(',').filter(Boolean) : [])
        modal(
          t('selectTxTypesTitle'),
          `<div class="line limits">
            ${btn('pickKinds', '', t('swapTab'), '', '', SWAP_KINDS)}
            ${btn('pickKinds', '', t('defiTab'), '', '', DEFI_KINDS)}
            ${btn('pickKinds', '', t('transfers'), '', '', TRANSFER_KINDS)}
            ${btn('pickKinds', '', t('approvals'), '', '', AUTH_KINDS)}
            ${btn('pickKinds', '', t('clear'), '', '', '')}
          </div>
          <div class="kindGrid">${Object.keys(actions)
            .map(
              (k) =>
                `<label class="check kindOpt"><input type="checkbox" name="kinds" value="${k}" ${picked.has(k) ? 'checked' : ''}><span class="badge ${k}">${esc(actionLabel(k))}</span></label>`,
            )
            .join('')}</div>
          <p>${esc(t('emptyMeansAllTypes'))}</p>`,
          (_data, form) => {
            const vals = [...form.querySelectorAll('input[name="kinds"]:checked')].map((el) => el.value)
            setFilter({ ...filters, kind: vals.join(','), newTrades: '', multiBuys: '' })
          },
          t('applyTypes'),
        )
        break
      }
      case 'pickKinds': {
        const set = new Set(v ? v.split(',') : [])
        for (const el of dialog.querySelectorAll('input[name="kinds"]')) el.checked = set.has(el.value)
        break
      }
      case 'detail':
        details(rows[+v])
        break
      case 'more':
        await loadRows(true)
        break
      case 'group':
        if (page() === 'wallet') {
          group = v
          paint()
        } else {
          location.hash = 'feed'
          setFilter({ ...filters, group: v, address: '' })
        }
        break
      case 'history':
        dialog.close()
        location.hash = 'feed'
        setFilter({ ...blank(), hideSpam: filters.hideSpam, address: v })
        break
      case 'limit':
        dialog.querySelector('[name=min]').value = +v ? v : ''
        break
      case 'mcPreset': {
        const [minMc, maxMc] = v.split(':')
        dialog.querySelector('[name=minMc]').value = minMc || ''
        dialog.querySelector('[name=maxMc]').value = maxMc || ''
        break
      }
      case 'agePreset':
        dialog.querySelector('[name=maxAge]').value = v || ''
        break
      case 'mcfilter':
        modal(
          t('mcAgeModalTitle'),
          `<div class="line">
            ${field('minMc', t('minMcLabel'), filters.minMc, t('unlimitedShort'), 'type="number" min="0" step="any"')}
            ${field('maxMc', t('maxMcLabel'), filters.maxMc, t('unlimitedShort'), 'type="number" min="0" step="any"')}
          </div>
          <div class="line limits">
            ${btn('mcPreset', '', t('noLimitMc'), '', '', ':')}
            ${btn('mcPreset', '', t('earlyUnder1M'), '', '', ':1000000')}
            ${btn('mcPreset', '', '$100K–$10M', '', '', '100000:10000000')}
            ${btn('mcPreset', '', t('blueChip10M'), '', '', '10000000:')}
          </div>
          ${field('maxAge', t('maxAgeHoursLabel'), filters.maxAge, t('noLimitAge'), 'type="number" min="0" step="any"')}
          <div class="line limits">
            ${btn('agePreset', '', t('noLimitAge'), '', '', '')}
            ${btn('agePreset', '', '≤ 1' + t('hourUnit'), '', '', '1')}
            ${btn('agePreset', '', '≤ 24' + t('hourUnit'), '', '', '24')}
            ${btn('agePreset', '', '≤ 7' + t('dayUnit'), '', '', '168')}
            ${btn('agePreset', '', '≤ 30' + t('dayUnit'), '', '', '720')}
          </div>
          <p>${esc(t('mcAgeNote'))}</p>`,
          (f) =>
            setFilter({
              ...filters,
              minMc: +f.minMc > 0 ? f.minMc : '',
              maxMc: +f.maxMc > 0 ? f.maxMc : '',
              maxAge: +f.maxAge > 0 ? f.maxAge : '',
            }),
          t('applyFilters'),
        )
        break
      case 'filter':
        modal(
          t('amountGroupTitle'),
          groupSelect(filters.group) +
            `<div class="line">
              ${field('min', t('minUsdLabel'), filters.min, t('unlimitedShort'), 'type="number" min="0" step="any" inputmode="decimal"')}
              ${field('max', t('maxUsdLabel'), filters.max, t('unlimitedShort'), 'type="number" min="0" step="any" inputmode="decimal"')}
            </div>` +
            `<div class="line limits">${[0, 10, 100, 1000, 10000].map((n) => btn('limit', '', n ? '≥ ' + compactUsd(n) : t('unlimitedShort'), '', '', n)).join('')}</div>
          <label class="check"><input type="checkbox" name="unknown" value="1" ${filters.unknown === '1' ? 'checked' : ''}>${esc(t('keepUnpriced'))}</label>
          <label class="check"><input type="checkbox" name="keepAuth" value="1" ${filters.keepAuth !== '0' ? 'checked' : ''}>${esc(t('keepApprovals'))}</label>
          <p>${esc(t('amountFilterNote'))}</p>`,
          (f) =>
            setFilter({
              ...filters,
              ...f,
              min: +f.min > 0 ? f.min : '',
              max: +f.max > 0 ? f.max : '',
              unknown: (+f.min > 0 || +f.max > 0) && f.unknown ? '1' : '',
              keepAuth: +f.min > 0 || +f.max > 0 ? (f.keepAuth ? '1' : '0') : '',
            }),
          t('applyFilters'),
        )
        break
      case 'setChains': {
        const evmSelected = addresses.filter((a) => chainType(a) === 'evm')
        if (!evmSelected.length) {
          toast(t('selectAtLeastOneEvm'))
          break
        }
        modal(
          t('bulkChainsTitle', { n: evmSelected.length }),
          chainPickerHtml([]) + `<p>${esc(t('solUnaffected'))}</p>`,
          (_data, form) => {
            const chains = readPickedChains(form, evmSelected[0])
            return write('chains', { addresses: evmSelected, chains })
          },
          t('saveChainSettings'),
        )
        bindChainPicker(dialog.querySelector('form'), null)
        break
      }
      case 'save':
        modal(
          t('saveFilterTitle'),
          field('name', t('nameLabel'), '', t('browserLocalPh'), 'required maxlength="24"') +
            `<p>${esc(t('saveFilterNote'))}</p>`,
          (f) => {
            presets.push({ ...f, filters: { ...filters } })
            saveViews()
          },
        )
        break
      case 'preset':
        location.hash = 'feed'
        setFilter({ ...presets[+v].filters })
        break
      case 'unsave':
        presets.splice(+v, 1)
        saveViews()
        break
      case 'latest':
      case 'pause':
        if (!online) {
          connect()
          break
        }
        paused = act === 'pause' && !paused
        top()
        if (!paused) {
          await loadRows()
          window.scrollTo(0, 0)
        }
        break
      case 'sound':
        sound = !sound
        localStorage.setItem('sound', sound ? '1' : '0')
        if (sound) {
          unlockAudio()
          beep(true)
          toast(t('soundEnabledToast'))
        } else {
          if (audioCtx && audioCtx.state !== 'closed') audioCtx.close().catch(() => {})
          audioCtx = null
          toast(t('mutedToast'))
        }
        top()
        break
      case 'logout': {
        const response = await fetch('/auth/logout', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
        })
        if (!response.ok) throw Error(t('logoutFailed'))
        location.replace('/')
        break
      }
      case 'status':
        await current()
        health()
        break
      case 'move':
        modal(t('moveToGroup'), groupField(), (f) => write('group', { addresses, group: f.group }))
        break
      case 'bulkProfile':
        if (!profiles.length) {
          toast(t('saveProfileFirst'))
          break
        }
        modal(
          t('bulkProfileTitle', { n: addresses.length }),
          `<label>${esc(t('selectProfile'))}<select name="profileId" required>${profiles
            .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
            .join('')}</select></label>
          <p>${esc(t('bulkProfileDesc'))}</p>`,
          (f) => write('applyProfile', { addresses, profileId: f.profileId }),
          t('bulkApplyBtn'),
        )
        break
      case 'openToast': {
        const item = tradeToastMap.get(v)
        if (item) details(item)
        break
      }
      case 'toggle':
        await write(w.paused ? 'resume' : 'pause', { addresses })
        break
      case 'pauseMany':
      case 'resumeMany':
        await write(act.slice(0, -4), { addresses })
        break
      case 'delete':
      case 'deleteMany':
        modal(
          t('deleteWalletTitle'),
          `<p>${esc(t('deleteWalletConfirm', { n: addresses.length }))}</p>`,
          () => write('delete', { addresses }),
          t('confirmDelete'),
        )
        break
      case 'newrule':
      case 'editRule':
        rule(r)
        break
      case 'switch':
        await write('rule', { ...r, enabled: !r.enabled })
        break
      case 'deleteRule':
        modal(
          t('removeRuleTitle'),
          `<p>${esc(t('removeRuleConfirm', { name: r.name }))}</p>`,
          () => write('removeRule', { id: v }),
          t('remove'),
        )
        break
      case 'setup':
        modal(t('setupTgModalTitle'), t('setupTgModalBody'))
        break
    }
  } catch (err) {
    toast(err.message)
  }
})
document.addEventListener('input', (e) => {
  if (e.target.id !== 'search') return
  seq++
  if (page() === 'feed') filters.q = e.target.value.trim()
  else search = e.target.value.trim()
  clearTimeout(timer)
  timer = setTimeout(() => loadRows().catch((e) => toast(e.message)), 180)
})
document.addEventListener('change', (e) => {
  const t = e.target
  if (t.closest('dialog')) return
  if (t.name === 'chain') setFilter({ ...filters, chain: t.value })
  if (t.name === 'group') {
    group = t.value
    paint()
  }
  if (t.id === 'all' || t.name === 'pick') {
    for (const el of t.id === 'all' ? document.querySelectorAll('[name=pick]') : [t]) {
      el.checked = t.checked
      selected[el.checked ? 'add' : 'delete'](el.value)
    }
    $('#all').checked = ![...document.querySelectorAll('[name=pick]')].some((el) => !el.checked)
    bulk()
  }
})
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('#library').open = false
    document.body.classList.remove('open')
  }
  if (!dialog.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && $('#search')) {
    e.preventDefault()
    $('#search').select()
  }
})
window.addEventListener('hashchange', () => {
  paint()
  window.scrollTo(0, 0)
})
function notifyNewItems(items) {
  if (!items?.length) return
  if (!lastAlertId) {
    lastAlertId = items[0].id || 0
    return
  }
  const fresh = items.filter((e) => e.id > lastAlertId)
  if (!fresh.length) return
  lastAlertId = Math.max(lastAlertId, fresh[0].id)
  const alertable = fresh.filter((e) => e.walletAlert)
  if (!alertable.length) return
  beep()
  for (const e of alertable.slice(0, 2).reverse()) showTradeToast(e)
}
function refreshFeed() {
  if (!loaded || pending) return
  if (refreshing) {
    dirty = true
    return
  }
  pending = setTimeout(async () => {
    pending = null
    if (page() !== 'feed') {
      try {
        const probe = await api('feed?' + new URLSearchParams({ hideSpam: '1', limit: '5' }))
        notifyNewItems(probe.items)
      } catch {
        /* ignore probe errors */
      }
      return
    }
    if (paused || rows.length > 60 || scrollY > 160) {
      try {
        const probe = await api('feed?' + new URLSearchParams({ ...filters, limit: '5' }))
        const newest = probe.items?.[0]
        if (newest && newest.id !== rows[0]?.id) {
          paused = true
          waiting = true
          notifyNewItems(probe.items)
          top()
        }
      } catch {
        /* ignore probe errors */
      }
      return
    }
    const before = rows[0]?.id
    refreshing = true
    try {
      await loadRows()
      if (page() === 'feed' && rows[0] && rows[0].id !== before) notifyNewItems(rows)
    } catch {
      /* retry on next heartbeat */
    } finally {
      refreshing = false
      if (dirty) {
        dirty = false
        refreshFeed()
      }
    }
  }, 240)
}
let sse,
  lastHeartbeat = 0,
  needConfig = true
function lost() {
  online = false
  needConfig = true
  footer()
  top()
}
function connect() {
  sse?.close()
  lastHeartbeat = Date.now()
  const socket = (sse = new EventSource('/api/stream'))
  socket.addEventListener('expired', () => location.replace('/'))
  socket.onerror = () => {
    if (sse === socket && socket.readyState === EventSource.CLOSED) {
      fetch('/api/status').then((r) => {
        if (r.status === 401) location.replace('/')
      }).catch(() => {})
    }
    if (sse === socket) lost()
  }
  socket.onmessage = async (e) => {
    if (sse !== socket) return
    lastHeartbeat = Date.now()
    if (e.data === 'feed') {
      refreshFeed()
      return
    }
    if (e.data === 'config') needConfig = true
    if (syncing) return
    syncing = true
    try {
      do {
        const initial = needConfig
        needConfig = false
        await current()
        if (socket !== sse || socket.readyState !== EventSource.OPEN) return
        if (!online) {
          online = true
          footer()
          top()
        }
        if (initial || !loaded) await config(true)
      } while (needConfig && sse === socket && socket.readyState === EventSource.OPEN)
    } catch {
      if (sse === socket) lost()
    } finally {
      syncing = false
    }
  }
}
function checkConnection() {
  if (Date.now() - lastHeartbeat > 16000 || sse.readyState === EventSource.CLOSED) {
    lost()
    connect()
  }
}
window.addEventListener('online', connect)
window.addEventListener('offline', lost)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkConnection()
})
connect()
setInterval(checkConnection, 4000)
setInterval(
  () => document.querySelectorAll('time').forEach((t) => (t.textContent = ago(+t.dataset.time))),
  5000,
)
setInterval(() => {
  if (dialog.open && $('#healthPanel')) $('#healthPanel').innerHTML = healthPanel()
}, 1000)
