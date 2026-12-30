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

const $ = (s) => document.querySelector(s),
  dialog = $('dialog')
const pages = { feed: '实时动态', wallet: '钱包管理', bell: '提醒规则' }
const SWAP_KINDS = 'buy,sell,swap'
const DEFI_KINDS = 'borrow,repay,deposit,withdraw,stake,unstake,lp_add,lp_remove,claim,bridge,liquidate,wrap,unwrap'
const TRANSFER_KINDS = 'in,out,multi'
const AUTH_KINDS = 'approve,revoke'
function theme(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  const b = $('#theme')
  b.innerHTML = icon(light ? 'moon' : 'sun', 18)
  b.title = light ? '切换深色模式' : '切换浅色模式'
  b.setAttribute('aria-label', b.title)
}
theme(localStorage.getItem('theme') === 'light')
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
  const label = !online ? '连接已断开，正在重连' : stale ? '同步失败，正在重试' : '动态已更新'
  el.innerHTML = btn(
    'latest',
    online ? 'feed' : 'network',
    label + ' · ' + (online ? '查看最新' : '重新连接'),
    'primary',
  )
}
const page = () => (Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'feed')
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
  select('group', val, Object.fromEntries(arr.map((g) => [g, g])), '所有分组')
const addr = (address) => `<span class="mono">${esc(short(address))}</span>`
const time = (t) => new Date(t * 1000).toLocaleString('zh-CN', { hour12: false })
function ago(t) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - t))
  return s < 60
    ? s + ' 秒前'
    : s < 3600
      ? Math.floor(s / 60) + ' 分钟前'
      : s < 86400
        ? Math.floor(s / 3600) + ' 小时前'
        : Math.floor(s / 86400) + ' 天前'
}
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 5 })
const usd = (v) =>
  v == null
    ? '—'
    : v > 0 && v < 0.01
      ? '< $0.01'
      : '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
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
  if (sec < 3600) return Math.max(1, Math.floor(sec / 60)) + '分'
  if (sec < 86400) return Math.floor(sec / 3600) + '小时'
  if (sec < 86400 * 60) return Math.floor(sec / 86400) + '天'
  if (sec < 86400 * 365) return Math.floor(sec / (86400 * 30)) + '月'
  return (sec / (86400 * 365)).toFixed(1) + '年'
}
function toast(s) {
  const t = $('#toast')
  t.textContent = s
  t.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (t.hidden = true), 3200)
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
  card.innerHTML = `<button type="button" class="tToastBody" data-act="openToast" data-v="${esc(String(e.id))}">
    <div class="line">${chainLogo(e.chain)}<strong>${esc(e.label || short(e.address))}</strong><span class="badge ${e.kind}">${esc(actions[e.kind] || e.kind)}</span>${e.watchHit ? '<em class="signalTag watchHit">专项监控</em>' : ''}${e.firstBuy ? '<em class="signalTag firstBuy">首买</em>' : ''}</div>
    <div class="tToastMain">${esc(legsText)}</div>
    <small>${e.usd != null ? '约 ' + usd(e.usd) : '暂无估值'}${e.protocol ? ' · ' + esc(e.protocol) : ''}${e.mc ? ' · MC ' + compactUsd(e.mc) : ''}</small>
  </button><button type="button" class="bare square tToastClose" aria-label="关闭提醒">${icon('close', 14)}</button>`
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
  if (!r.ok) throw Error(result.error || '服务连接失败')
  return result
}
function side() {
  const p = page(),
    g = p === 'feed' ? filters.group : group
  $('#nav').innerHTML = Object.entries(pages)
    .map(
      ([k, v]) =>
        `<a href="#${k}" class="${k === p ? 'chosen' : ''}">${icon(k, 19)}${v}${k === 'wallet' ? '<em>' + wallets.length + '</em>' : ''}</a>`,
    )
    .join('')
  $('#groups').innerHTML =
    `<h4>${examples() ? '示例分组' : '钱包分组'} ${small('add', 'plus', '添加钱包并分组')}</h4>` +
    ['', ...groups()]
      .map(
        (v, i) =>
          `<button class="sidebtn ${g === v && p !== 'bell' ? 'on' : ''}" data-act="group" data-v="${esc(v)}"><span style="color:${i ? colors[(i - 1) % colors.length] : '#81889c'}">${icon(i ? 'folder' : 'grid')}</span><span class="clip">${esc(v || '全部钱包')}</span><em>${list().filter((w) => !v || w.group === v).length}</em></button>`,
      )
      .join('') +
    `<h4>已保存的筛选 ${small('save', 'plus', '保存当前筛选')}</h4>` +
    (presets.length
      ? presets
          .map(
            (v, i) =>
              `<div class="line">${btn('preset', 'save', v.name, 'sidebtn', '', i)}${small('unsave', 'close', '移除', i)}</div>`,
          )
          .join('')
      : '<p class="hint">保存常用筛选，方便下次查看</p>')
  footer()
}
function footer() {
  const states = Object.values(status).map((s) => s.state),
    err = states.includes('error') || states.includes('slow') || tg.error
  const text = !online
    ? '服务断开'
    : tg.error
      ? '提醒发送异常'
      : err
        ? '部分网络延迟'
        : states.includes('ok')
          ? '监控运行中'
          : '网络待命'
  $('#bottom').innerHTML =
    `<button class="health" data-act="status"><i class="dot ${!online || err ? 'warn' : !states.includes('ok') ? 'idle' : ''}"></i>${text}${icon('right', 14)}</button>
    `
}
function top() {
  const p = page()
  liveNotice()
  const densityToggle =
    p === 'feed'
      ? `<span class="seg" role="group" aria-label="视图密度">${btn('density', '', 'Classic', density === 'classic' ? 'on' : '', '标准视图', 'classic')}${btn('density', '', 'Lite', density === 'lite' ? 'on' : '', '紧凑视图', 'lite')}</span>`
      : ''
  $('#title').innerHTML =
    `${small('menu', 'menu', '菜单')}${p === 'feed' ? '<span class="signal">' + icon('feed', 23) + '</span>' : ''}<h1>${pages[p]}</h1>` +
    densityToggle +
    (p === 'feed' && !examples()
      ? `<span class="state"><i class="dot ${!online || paused || stale ? 'warn' : ''}"></i>${!online ? '离线' : paused ? '已暂停' : stale ? '待同步' : '页面已连接'}</span>`
      : '') +
    '<span class="grow"></span>' +
    (p === 'feed'
      ? small('sound', sound ? 'sound' : 'mute', sound ? '关闭提示音' : '开启提示音') +
        (examples()
          ? ''
          : small('pause', paused ? 'play' : 'pause', paused ? '恢复刷新' : '暂停页面刷新'))
      : '') +
    (p === 'wallet' ? btn('csv', 'export', '导出', 'sub') : '') +
    (p === 'bell'
      ? btn('newrule', 'plus', '新建规则', 'primary')
      : btn('add', 'plus', '添加钱包', 'primary'))
  $('#banner').innerHTML = examples()
    ? `<div class="notice">${icon('info')}示例模式 · 以下为模拟交易，添加首个钱包后自动切换到真实监控。${btn('hide', '', '退出示例', 'bare')}</div>`
    : p === 'bell'
      ? `<div class="notice">${icon('send')}${tg.enabled ? 'Telegram 已配置 · 待发送 ' + tg.pending + ' 条 ' + esc(tg.error) : 'Telegram 尚未配置，规则保存后可在服务端启用。'}${btn('setup', '', '配置说明', 'bare')}</div>`
      : ''
}
function tools() {
  const p = page(),
    f = filters
  const query = `<div class="search">${icon('search')}<input type="search" id="search" aria-label="搜索" placeholder="${p === 'feed' ? '搜索钱包、代币、协议、合约、哈希' : '搜索名称或地址'}" value="${esc(p === 'feed' ? f.q : search)}"></div>`
  const pickedKinds = f.kind ? f.kind.split(',').filter(Boolean) : []
  const kindLabel = !pickedKinds.length
    ? '交易类型'
    : pickedKinds.length === 1
      ? actions[pickedKinds[0]] || pickedKinds[0]
      : `类型 (${pickedKinds.length})`
  const usdLabel =
    +f.min > 0 && +f.max > 0
      ? `${compactUsd(f.min)}–${compactUsd(f.max)}`
      : +f.min > 0
        ? `≥ ${compactUsd(f.min)}`
        : +f.max > 0
          ? `≤ ${compactUsd(f.max)}`
          : '金额 · USD'
  const mcParts = []
  if (+f.minMc > 0 && +f.maxMc > 0) mcParts.push(`MC ${compactUsd(f.minMc)}–${compactUsd(f.maxMc)}`)
  else if (+f.minMc > 0) mcParts.push(`MC ≥ ${compactUsd(f.minMc)}`)
  else if (+f.maxMc > 0) mcParts.push(`MC ≤ ${compactUsd(f.maxMc)}`)
  if (+f.maxAge > 0) mcParts.push(+f.maxAge >= 24 ? `≤ ${Math.round(+f.maxAge / 24)}天` : `≤ ${f.maxAge}h`)
  const mcLabel = mcParts.length ? mcParts.join(' · ') : 'MC / 币龄'
  const allTab = !f.kind && f.newTrades !== '1' && f.multiBuys !== '1'
  $('#tools').innerHTML =
    p === 'feed'
      ? `<div class="bar">${query}${select('chain', f.chain, networks, '所有网络')}${btn('txtypes', '', kindLabel, pickedKinds.length ? 'chosen' : '')}${btn('filter', 'filter', usdLabel, +f.min > 0 || +f.max > 0 ? 'chosen' : '')}${btn('mcfilter', '', mcLabel, mcParts.length ? 'chosen' : '')}${small('save', 'save', '保存筛选')}</div>
    <div class="tabs">
      ${btn('quick', '', '全部动态', allTab ? 'active' : '', '', 'all')}
      ${btn('quick', 'rocket', '新开仓', f.newTrades === '1' ? 'active' : '', '钱包首次买入某代币', 'newTrades')}
      ${btn('quick', 'flame', '多钱包共振', f.multiBuys === '1' ? 'active' : '', '24h 内 ≥ 2 个关注钱包买入同一代币', 'multiBuys')}
      ${btn('quick', '', '交易 Swap', f.kind === SWAP_KINDS ? 'active' : '', '仅看买入、卖出与兑换', 'swap')}
      ${btn('quick', '', 'DeFi 借贷/质押', f.kind === DEFI_KINDS ? 'active' : '', '借贷、存取、质押、加撤池、分红与跨链', 'defi')}
      ${btn('quick', '', '转入/转出', f.kind === TRANSFER_KINDS ? 'active' : '', '', 'transfer')}
      ${btn('quick', '', '授权', f.kind === AUTH_KINDS ? 'active' : '', '', 'auth')}
      <span class="grow"></span>
      ${btn('spam', 'shield', f.hideSpam === '1' ? '已屏蔽垃圾/粉尘' : '显示全部含垃圾', f.hideSpam === '1' ? 'spamOn' : 'spamOff', '切换是否自动隐藏仿冒代币、< $1 粉尘与无估值垃圾空投')}
      ${hasActiveFilter(f) ? btn('reset', '', '重置', 'bare') : ''}
    </div>
    ${f.group || f.address ? `<div class="chips">${btn('reset', 'close', f.group || short(f.address), 'chosen')}</div>` : ''}`
      : p === 'wallet'
        ? `<div class="bar">${query}${groupSelect(group)}${btn('import', 'import', '批量导入')}</div><div id="bulk"></div>`
        : ''
}
function identity(w) {
  return `<div class="identity">${avatar(w.address)}<div><strong>${esc(w.label || short(w.address))}</strong><small>${esc(w.group || '未分组')}</small></div></div>`
}
function amount(l, chain) {
  const n = Math.abs(Number(l.amount))
  const val = Number.isNaN(n)
    ? l.amount.replace(/^-/, '')
    : n > 0 && n < 0.00001
      ? n.toExponential(3)
      : fmt(n)
  const spoof = isSpoofToken(chain, l.id, l.symbol)
  return `<span class="leg" title="${esc(l.amount + ' ' + l.id)}">${tokenIcon(chain, l.id, l.symbol)}${esc(val)} <b>${esc(l.symbol)}</b>${spoof ? '<em class="spoofTag" title="合约地址与官方代币不符，疑似仿冒或空投钓鱼代币">非官方</em>' : ''}</span>`
}
function estimate(e) {
  if (e.pricePending) return '估值中…'
  if (e.usd == null) return '暂无估值'
  const p = e.pricePool
  const warning =
    p && (p.liquidity < 10000 || e.usd > p.liquidity * 0.05)
      ? ' · 流动性有限'
      : p?.quiet
        ? ' · 近 5 分钟无成交额'
        : ''
  return '约 ' + usd(e.usd) + (p ? ' · ' + esc(e.priceSource) + warning : '')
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
      return (
        `<section class="thread"><div class="who">${avatar(w.address)}
      <div><button class="bare" data-act="history" data-v="${esc(w.address)}" title="只看这个钱包">${esc(w.label || short(w.address))}</button>
      <div class="line">${addr(w.address)}${small('copy', 'copy', '复制钱包地址', w.address)}</div></div>
      ${w.group ? btn('group', 'folder', w.group, 'bucket', '查看分组 · ' + w.group, w.group) : ''}</div>` +
        indices
          .map((i) => {
            const e = rows[i]
            const auth = isAllowance(e)
            const token = e.legs[0]
            const peerName = e.peerLabel || short(e.peer)
            const peerAction =
              e.kind === 'in' || e.kind === 'claim' || e.kind === 'withdraw' || e.kind === 'borrow' || e.kind === 'unstake'
                ? '来自'
                : e.kind === 'out' || e.kind === 'deposit' || e.kind === 'repay' || e.kind === 'stake'
                  ? '转至'
                  : e.peerLabel
                    ? '经由'
                    : '交互'
            const peer = auth
              ? `<span class="peer" title="${esc(token.id)}">代币合约 <b class="mono">${esc(token.id)}</b></span>`
              : e.peer
                ? `<span class="peer" title="${esc(e.peer)}">${peerAction} <b class="${e.peerLabel ? 'peerTag' : ''}">${esc(peerName)}</b></span>`
                : ''
            const primary = primaryTokenLeg(e)
            const charts = !auth && primary ? tokenChartUrls(e.chain, primary.id) : null
            const extHtml = charts
              ? `<span class="extLinks">${charts.gmgn ? `<a href="${charts.gmgn}" target="_blank" rel="noreferrer" data-ext="1" title="在 GMGN 查看行情与聪明钱">GMGN</a>` : ''}<a href="${charts.dexscreener}" target="_blank" rel="noreferrer" data-ext="1" title="在 DexScreener 查看 K 线与池子">DexS</a></span>`
              : ''
            const mcText = e.mc ? ` · <span class="mcTag">MC ${compactUsd(e.mc)}</span>` : ''
            const ageText = e.tokenCreated
              ? ` · <span class="ageTag">币龄 ${tokenAge(e.tokenCreated, e.time)}</span>`
              : ''
            const signalHtml =
              (e.watchHit
                ? '<em class="signalTag watchHit" title="命中该钱包的「指定链 + 代币/合约」专项监控规则">专项监控</em>'
                : '') +
              (e.firstBuy
                ? '<em class="signalTag firstBuy" title="该钱包首次买入此代币">🚀 首买</em>'
                : '') +
              (e.multiBuys >= 2
                ? `<em class="signalTag multiBuy" title="24 小时内有 ${e.multiBuys} 个关注钱包买入此代币">🔥 ${e.multiBuys}钱包共振</em>`
                : '')
            return `<button class="entry" data-act="detail" data-v="${i}">
          <span class="badge ${e.kind}">${icon(e.kind, 14)}${actions[e.kind] || e.kind}</span>
          <span class="trade"><span class="legs">${
            auth
              ? `<span class="leg allowance">${tokenIcon(e.chain, token.id, token.symbol)}${e.unlimited ? '无限额度' : esc(token.amount)} <b>${esc(token.symbol)}</b>${isSpoofToken(e.chain, token.id, token.symbol) ? '<em class="spoofTag" title="合约地址与官方代币不符，疑似仿冒代币">非官方</em>' : ''}</span>`
              : e.legs
                  .slice(0, 2)
                  .map((l) => amount(l, e.chain))
                  .join(e.kind === 'multi' ? ' · ' : icon('arrow', 15))
          }${e.legs.length > 2 ? ' +' + (e.legs.length - 2) : ''}${signalHtml}${peer}</span>
          <small>${auth ? `授权对象 ${e.peerLabel ? '<b class="proto">' + esc(e.peerLabel) + '</b> · ' : ''}<span class="mono spender">${esc(e.peer)}</span>` : estimate(e) + (e.protocol ? ' · <b class="proto">' + esc(e.protocol) + '</b>' : '') + mcText + ageText}${e.early ? ' · 入块快讯' : ''}${extHtml}</small></span>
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
      ? '<h2>暂时没有符合条件的动态</h2><p>记录监控开始后的资产变化与授权。可调整筛选，或查看网络状态。</p>' +
        btn('status', 'network', '网络状态')
      : '<h2>开始监控钱包</h2><p>添加公开地址，或导入 Cielo 的 CSV 文件。</p>' +
        btn('import', 'import', '批量导入') +
        btn('demo', '', '查看示例', 'bare')
  $('#view').innerHTML = rows.length
    ? timeline() +
      (more ? btn('more', '', '加载更多', 'load') : '') +
      '<p class="footnote">买卖与兑换按资产净变化推断 · 美元估值按单边计算，查价完成后自动更新 · 授权额度不计入交易金额</p>'
    : '<div class="empty">' + empty + '</div>'
}
function bulk() {
  if (!$('#bulk')) return
  $('#bulk').innerHTML = selected.size
    ? `<div class="line">已选 ${selected.size} 项 ${btn('move', 'folder', '分组')}${btn('setChains', 'network', '定制网络')}${profiles.length ? btn('bulkProfile', 'bell', '套用模板') : ''}${btn('pauseMany', '', '暂停')}${btn('resumeMany', '', '恢复')}${btn('deleteMany', 'trash', '删除', 'danger')}</div>`
    : ''
}
function formatWalletMonitor(w) {
  const p = normalizeWalletPrefs(w.prefs)
  const chainText =
    chainType(w.address) === 'sol'
      ? 'Solana'
      : !w.chains?.length
        ? '全部 EVM'
        : w.chains.map((c) => networks[c]?.[0] || c).join(' · ')
  const prof = p.profileId ? profiles.find((x) => x.id === p.profileId) : null
  const tags = []
  if (prof) tags.push(`<span class="mTag prof">${esc(prof.name)}</span>`)
  if (p.kinds.length) tags.push(`<span class="mTag">${p.kinds.length} 类行为</span>`)
  if (p.minUsd > 0) tags.push(`<span class="mTag">≥ ${compactUsd(p.minUsd)}</span>`)
  if (p.newTradeOnly) tags.push('<span class="mTag">仅首买</span>')
  if (p.tokenFilter && p.tokens.length) tags.push(`<span class="mTag">限 ${p.tokens.length} 币</span>`)
  for (const r of p.chainRules || []) {
    const cn = networks[r.chain]?.[0] || r.chain
    const tgt = r.targets.length === 1 ? (r.targets[0].length > 14 ? short(r.targets[0]) : r.targets[0]) : r.targets.length + '目标'
    tags.push(`<span class="mTag watch">${esc(cn + ': ' + (r.only ? '仅 ' : '') + tgt)}</span>`)
  }
  if (p.filterFeed) tags.push('<span class="mTag">过滤Feed</span>')
  if (!p.inApp) tags.push('<span class="mTag muted">关弹窗</span>')
  if (!p.tg) tags.push('<span class="mTag muted">关TG</span>')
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
    ? `<div class="sheet"><div class="wrow head"><input type="checkbox" id="all" aria-label="全选" ${filtered.every((w) => selected.has(w.address)) ? 'checked' : ''}><span>名称 / 分组</span><span>地址</span><span>定制监控</span><span>24h</span><span>状态</span><span></span></div>` +
      filtered
        .map(
          (
            w,
          ) => `<div class="wrow"><input type="checkbox" name="pick" aria-label="选择钱包" value="${w.address}" ${selected.has(w.address) ? 'checked' : ''}>
    <button class="bare" data-act="history" data-v="${w.address}">${identity(w)}</button>
    <div class="line">${chainType(w.address) === 'sol' ? 'SOL' : 'EVM'} ${addr(w.address)}${small('copy', 'copy', '复制地址', w.address)}</div>
    ${formatWalletMonitor(w)}
    <span>${counts.get(w.address)?.n || 0}</span><span class="badge ${w.paused ? '' : 'buy'}">${w.paused ? '已暂停' : '启用'}</span>
    <div class="line">${small('edit', 'edit', '定制监控 / 编辑钱包', w.address)}${small('toggle', w.paused ? 'play' : 'pause', w.paused ? '恢复' : '暂停', w.address)}${small('delete', 'trash', '删除', w.address)}</div></div>`,
        )
        .join('') +
      '</div>'
    : '<div class="empty"><h2>没有找到钱包</h2><p>这里会展示团队共享的钱包和分组。</p>' +
      btn('add', 'plus', '添加钱包', 'primary') +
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
    <small>${esc([r.group || '所有分组', r.address && short(r.address), networks[r.chain]?.[0] || '所有网络', actions[r.kind] || '全部类型', r.token, +r.min ? '≥ ' + usd(+r.min) : '不限金额'].filter(Boolean).join(' · '))}</small></div>
    ${btn('switch', '', r.enabled ? '已启用' : '已停用', r.enabled ? 'chosen' : '', '切换规则', r.id)}${small('editRule', 'edit', '修改规则', r.id)}${small('deleteRule', 'trash', '删除规则', r.id)}</div>`,
        )
        .join('')
    : '<div class="empty"><span class="tile">' +
      icon('send', 24) +
      '</span><h2>设置 Telegram 提醒</h2><p>独立于网页筛选。只推送符合已启用规则的动态。</p>' +
      btn('newrule', 'plus', '新建规则', 'primary') +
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
function modal(title, content, submit, go = '保存', wide = false) {
  delete dialog.dataset.pending
  dialog.classList.toggle('wide', !!wide)
  dialog.innerHTML = `<form><div class="line"><h2 class="grow">${esc(title)}</h2>${small('close', 'close', '关闭')}</div>${content}
    <p id="error"></p>${submit ? `<div class="end">${btn('close', '', '取消')}<button type="submit" class="primary">${go}</button></div>` : ''}</form>`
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
  if (op === 'add') toast(`新增 ${r.count} 个钱包，跳过 ${data.rows.length - r.count} 个重复地址`)
  else toast('已保存')
  selected.clear()
  await config()
}
const groupField = (value = '') =>
  field('group', '分组', value, '选择已有分组或输入新名称', 'list="list" maxlength="40"') +
  '<datalist id="list">' +
  [...new Set(wallets.map((w) => w.group).filter(Boolean))]
    .map((g) => `<option value="${esc(g)}"></option>`)
    .join('') +
  '</datalist>'
function chainPickerHtml(selectedChains = []) {
  const custom = selectedChains.length > 0
  return `<fieldset class="chainBox"><legend>监控网络（仅 EVM 地址生效）</legend>
    <label class="check"><input type="checkbox" name="allChains" value="1" ${custom ? '' : 'checked'}>监控全部已启用 EVM 网络（默认）</label>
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
      const t = chainType(addrInput.value.trim())
      box.hidden = t === 'sol'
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
  if (!picked.length) throw Error('请至少选择一个要监控的网络')
  return picked
}
function edit(w) {
  const isSol = w && chainType(w.address) === 'sol'
  const initPrefs = normalizeWalletPrefs(w?.prefs)
  const initChains = w?.chains || []
  const allActionKeys = Object.keys(actions)
  const renderProfileOpts = (selectedId) =>
    `<option value="">自定义配置（不绑定模板）</option>` +
    profiles
      .map(
        (p) =>
          `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.name)}</option>`,
      )
      .join('')
  modal(
    w ? '编辑钱包与定制监控' : '添加钱包',
    (!w
      ? `<div class="line"><span class="grow">只需公开地址，无需连接钱包</span>${btn('import', 'import', '批量导入', 'bare')}</div>`
      : '') +
      `<section class="modalSection">
        <div class="secHead"><strong>钱包信息</strong></div>
        ${field(
          'address',
          '钱包地址',
          w?.address,
          '0x… 或 Solana 地址',
          w ? 'readonly' : 'required maxlength="44"',
        )}
        <div class="twoCol">
          ${field('label', '名称', w?.label, '可选', 'maxlength="64"')}
          ${groupField(w?.group ?? (examples() ? '' : page() === 'wallet' ? group : filters.group))}
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>监控模板 <em class="newPill">NEW</em></strong><small>复用已保存的配置，或在下方按需自定义</small></div>
        <div class="line profileBar">
          <select name="profileId" class="grow" aria-label="选择监控模板">${renderProfileOpts(initPrefs.profileId)}</select>
          <button type="button" id="saveProfToggle" class="subBtn">存为模板</button>
          <button type="button" id="delProfBtn" class="bare danger" ${initPrefs.profileId ? '' : 'hidden'}>删除</button>
        </div>
        <div id="newProfRow" class="line" hidden>
          <input type="text" name="newProfileName" placeholder="模板名称，如：大额聪明钱" maxlength="40" class="grow">
          <button type="button" id="saveProfConfirm" class="primary">保存模板</button>
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>接收提醒与显示渠道</strong></div>
        <div class="switchList">
          <label class="switchCard">
            <div><b>应用内交易提醒</b><small>命中下方过滤条件时，在任意页面弹出交易提示并响铃</small></div>
            <input type="checkbox" class="toggle" name="inApp" value="1" ${initPrefs.inApp ? 'checked' : ''}>
          </label>
          <label class="switchCard">
            <div><b>Telegram 推送</b><small>${tg.enabled ? '允许该钱包命中规则时推送到 Telegram' : '服务端未配置 Telegram，配置后自动生效'}</small></div>
            <input type="checkbox" class="toggle" name="tg" value="1" ${initPrefs.tg ? 'checked' : ''}>
          </label>
          <label class="switchCard">
            <div><b>同步过滤实时动态（Feed）</b><small>开启后，不满足下方过滤条件的动态也会从实时动态流隐藏</small></div>
            <input type="checkbox" class="toggle" name="filterFeed" value="1" ${initPrefs.filterFeed ? 'checked' : ''}>
          </label>
        </div>
      </section>
      <section class="modalSection">
        <div class="secHead"><strong>监控与提醒过滤</strong><button type="button" id="resetWalletPrefs" class="bare linkBtn">恢复默认</button></div>
        <details class="filterBox" id="walletKindsBox">
          <summary><div class="grow"><b>交易类型过滤</b><small>指定哪些链上行为触发提醒</small></div><span class="sumCount" id="wKindsCount"></span></summary>
          <div class="chipPreview" id="wKindsPreview"></div>
          <div class="filterBody">
            <div class="line limits">
              <button type="button" data-wkinds="">全选</button>
              <button type="button" data-wkinds="${SWAP_KINDS}">仅 Swap</button>
              <button type="button" data-wkinds="${DEFI_KINDS}">DeFi 借贷/质押</button>
              <button type="button" data-wkinds="${TRANSFER_KINDS}">转账</button>
              <button type="button" data-wkinds="${AUTH_KINDS}">授权</button>
            </div>
            <div class="kindGrid">${allActionKeys
              .map(
                (k) =>
                  `<label class="check kindOpt"><input type="checkbox" name="wkinds" value="${k}" ${!initPrefs.kinds.length || initPrefs.kinds.includes(k) ? 'checked' : ''}><span class="badge ${k}">${esc(actions[k])}</span></label>`,
              )
              .join('')}</div>
          </div>
        </details>
        <details class="filterBox chainBox" id="walletChainsBox" ${isSol ? 'hidden' : ''}>
          <summary><div class="grow"><b>监控链选择（EVM）</b><small>限定该地址监控与提醒的链</small></div><span class="sumCount" id="wChainsCount"></span></summary>
          <div class="chipPreview" id="wChainsPreview"></div>
          <div class="filterBody">
            <label class="check"><input type="checkbox" name="allChains" value="1" ${initChains.length ? '' : 'checked'}>监控全部已启用 EVM 网络（默认）</label>
            <div class="chainGrid" ${initChains.length ? '' : 'hidden'}>${evmChains
              .map(
                (c) =>
                  `<label class="check chainOpt"><input type="checkbox" name="chains" value="${c}" ${!initChains.length || initChains.includes(c) ? 'checked' : ''}>${chainLogo(c)}<span>${esc(networks[c][0])}</span></label>`,
              )
              .join('')}</div>
          </div>
        </details>
        <div class="filterRow">
          <div class="grow"><b>最低金额门槛（Min. USD）</b><small>忽略低于该美元估值的动态</small></div>
          <div class="usdInput"><span>$</span><input type="number" name="minUsd" min="0" step="any" placeholder="0.00" value="${initPrefs.minUsd || ''}"></div>
        </div>
        <div class="line limits">
          ${[0, 100, 500, 1000, 10000].map((n) => `<button type="button" data-wmin="${n}">${n ? '≥ ' + compactUsd(n) : '不限'}</button>`).join('')}
        </div>
        <label class="switchCard compact">
          <div><b>仅首次建仓提醒（New Trade）</b><small>仅当该钱包首次买入某个代币时触发提醒</small></div>
          <input type="checkbox" class="toggle" name="newTradeOnly" value="1" ${initPrefs.newTradeOnly ? 'checked' : ''}>
        </label>
        <div class="tokenFilterWrap">
          <label class="switchCard compact">
            <div><b>指定代币过滤（全链通用）</b><small>开启后仅在交易涉及指定合约或代币符号时提醒</small></div>
            <input type="checkbox" class="toggle" name="tokenFilter" value="1" ${initPrefs.tokenFilter ? 'checked' : ''}>
          </label>
          <div id="wTokenInputWrap" ${initPrefs.tokenFilter ? '' : 'hidden'}>
            <textarea rows="2" name="tokens" placeholder="输入代币合约 / Mint 地址或符号，逗号或换行分隔，如：USDC, 0x...">${esc((initPrefs.tokens || []).join(', '))}</textarea>
          </div>
        </div>
        <div class="chainRulesBox">
          <div class="secHead">
            <div><b>指定链的代币 / 合约专项监控</b><small>例如只监控该地址在 Arbitrum 上的 UNI 或早期合约活动，忽略该链其他无关动态</small></div>
            <button type="button" id="addChainRuleBtn" class="subBtn">+ 添加规则</button>
          </div>
          <div id="chainRulesList"></div>
        </div>
      </section>`,
    (data, form) => {
      const addrVal = data.address.trim()
      if (!chainType(addrVal)) throw Error('请输入有效的 EVM 或 Solana 公开地址')
      const chains = readPickedChains(form, addrVal)
      const prefs = readWalletPrefsFromForm(form, addrVal)
      return write(w ? 'edit' : 'add', {
        rows: [{ address: addrVal, label: data.label, group: data.group, chains, prefs }],
      })
    },
    w ? '应用设置' : '开始监控',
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
    if (!rawTargets.length) throw Error(`请为「${networks[chain]?.[0] || chain}」专项规则填写至少一个代币/合约地址或符号`)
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
  if (!pickedKinds.length) throw Error('请至少选择一种交易类型')
  const kinds = pickedKinds.length >= allActionKeys.length ? [] : pickedKinds
  const tokenFilter = !!form.elements.tokenFilter?.checked
  const rawTokens = String(form.elements.tokens?.value || '')
    .split(/[\s,，]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (tokenFilter && !rawTokens.length) throw Error('开启指定代币过滤后，请至少填写一个代币地址或符号')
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
      <select data-cr="chain" aria-label="规则网络">${allowed
        .map((c) => `<option value="${c}" ${c === chain ? 'selected' : ''}>${esc(networks[c][0])}</option>`)
        .join('')}</select>
      <input type="text" data-cr="targets" class="grow" placeholder="合约/Mint 地址（推荐防假币）或符号，如 UNI" value="${esc((rule.targets || []).join(', '))}">
      <button type="button" class="bare square" data-cr="del" title="移除规则">${icon('close', 15)}</button>
    </div>
    <div class="cRuleOpts">
      <label class="check"><input type="checkbox" data-cr="only" ${rule.only !== false ? 'checked' : ''}>仅监控此链上这些目标（忽略该链其他活动）</label>
      <label class="check"><input type="checkbox" data-cr="bypass" ${rule.bypassMinUsd !== false ? 'checked' : ''}>豁免最低金额与垃圾屏蔽（支持早期无估值代币）</label>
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
        ? `全部 ${allActionKeys.length} 类`
        : `${pickedKinds.length} / ${allActionKeys.length} 类`
    const kPrev = form.querySelector('#wKindsPreview')
    kPrev.innerHTML =
      pickedKinds.length >= allActionKeys.length
        ? '<span class="miniChip">全部交易类型</span>'
        : pickedKinds
            .slice(0, 6)
            .map((k) => `<span class="miniChip">${esc(actions[k])}</span>`)
            .join('') +
          (pickedKinds.length > 6 ? `<span class="miniChip muted">+${pickedKinds.length - 6}</span>` : '')

    if (addrInput) chainBox.hidden = chainType(addrInput.value.trim()) === 'sol'
    if (allChainsCb && chainGrid) {
      chainGrid.hidden = allChainsCb.checked
      const pickedChains = allChainsCb.checked
        ? evmChains
        : [...form.querySelectorAll('input[name="chains"]:checked')].map((el) => el.value)
      form.querySelector('#wChainsCount').textContent = allChainsCb.checked
        ? `全部 ${evmChains.length} 条`
        : `${pickedChains.length} / ${evmChains.length} 条`
      form.querySelector('#wChainsPreview').innerHTML = allChainsCb.checked
        ? '<span class="miniChip">全部已启用 EVM 链</span>'
        : pickedChains
            .map((c) => `<span class="miniChip">${esc(networks[c][0])}</span>`)
            .join('') || '<span class="miniChip danger">未选择链</span>'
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
      form.querySelector('#error').textContent = '请填写模板名称'
      return
    }
    try {
      const prefs = readWalletPrefsFromForm(form)
      const chains =
        !chainBox.hidden && allChainsCb && !allChainsCb.checked
          ? [...form.querySelectorAll('input[name="chains"]:checked')].map((el) => el.value)
          : []
      if (!chainBox.hidden && allChainsCb && !allChainsCb.checked && !chains.length)
        throw Error('请至少选择一个要监控的网络')
      await api('update', { op: 'profile', name, chains, ...prefs })
      const cfg = await api('config')
      profiles = cfg.profiles || []
      const created = profiles.find((x) => x.name === name)
      profSel.innerHTML =
        `<option value="">自定义配置（不绑定模板）</option>` +
        profiles
          .map(
            (p) =>
              `<option value="${esc(p.id)}" ${p.id === created?.id ? 'selected' : ''}>${esc(p.name)}</option>`,
          )
          .join('')
      form.elements.newProfileName.value = ''
      newProfRow.hidden = true
      form.querySelector('#error').textContent = ''
      toast('模板已保存')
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
        `<option value="">自定义配置（不绑定模板）</option>` +
        profiles.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')
      profSel.value = ''
      toast('模板已删除')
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
    '批量导入',
    `<p>支持 EVM 和 Solana。可粘贴地址或选择 Cielo CSV，按地址、名称、分组读取。重复地址保留原配置。</p>
    <input type="file" id="file" accept=".csv,.txt" aria-label="选择钱包文件">
    <textarea rows="4" name="csv" aria-label="钱包列表" placeholder="address,label,group" required></textarea>
    ${groupField()}<small>留空沿用 CSV 分组。Cielo 的 Alerts 列不导入。</small>
    <section id="csvReview" aria-live="polite" hidden></section>`,
    (f) => {
      const { rows, issues, additions } = review(f.csv, f.group)
      if (!rows.length || !additions) throw Error('没有可新增的钱包')
      if (rows.length > 2000) throw Error('请分批导入，每批最多 2,000 行')
      if (issues.length && !f.skip) throw Error('请修正问题行或勾选跳过')
      return write('add', { rows })
    },
    '导入钱包',
  )
  const form = dialog.querySelector('form'), csv = form.elements.csv
  const button = form.querySelector('[type=submit]'), panel = $('#csvReview')
  const file = $('#file')
  function preview() {
    form.querySelector('#error').textContent = ''
    const { rows, issues, duplicates, additions, evm, sol } = review(csv.value, form.elements.group.value)
    const tooMany = rows.length > 2000
    panel.hidden = !rows.length && !issues.length
    panel.innerHTML = `<strong>可新增 ${additions} 个钱包</strong>
      <div>有效 ${rows.length} 行 · EVM ${evm} · Solana ${sol} · 重复 ${duplicates}</div>`
    button.textContent = additions ? '导入 ' + additions + ' 个钱包' : '导入钱包'
    button.disabled = !additions || tooMany || issues.length > 0
    if (tooMany) form.querySelector('#error').textContent = '请分批导入，每批最多 2,000 行'
    if (!issues.length) return
    const detail = document.createElement('div')
    detail.className = 'csvIssues'
    detail.textContent = issues.map(x => `第 ${x.line} 行  ${x.hint}  ${x.problem}`).join('\n')
    panel.append(detail)
    if (!additions || tooMany) return
    panel.insertAdjacentHTML('beforeend', `<label class="csvSkip"><input type="checkbox" name="skip" required>跳过以上 ${issues.length} 行，仅导入有效地址</label>`)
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
      form.querySelector('#error').textContent = '文件读取失败，请重新选择或直接粘贴地址'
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
  field('min', '最低估值（USD）', v || '', '不限制', 'type="number" step="any" min="0"') +
  '<p>设置正数门槛后，未估值交易会被排除。</p>'
function rule(r = {}) {
  modal(
    'Telegram 提醒规则',
    field('name', '规则名称', r.name, '如：大额买入', 'required maxlength="60"') +
      '<div class="line">' +
      select('chain', r.chain, networks, '所有网络') +
      select('kind', r.kind, transferActions, '所有类型') +
      '</div>' +
      groupSelect(r.group, [
        ...new Set([...wallets.map((w) => w.group), r.group].filter(Boolean)),
      ]) +
      field('address', '限定单个钱包', r.address, '可选，填写已监控的地址') +
      field('token', '代币', r.token, '可选，建议用合约或 Mint 地址，亦可填符号') +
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
  const names = { ok: '正常', idle: '等待钱包', error: '采集暂停', slow: '正在补扫', off: '未启用' }
  return (
    bar('Alchemy · CU', alchemy) +
    bar('Helius · credits', status.sol?.usage) +
    (alchemy || status.sol?.usage
      ? '<small>今日订阅用量估算 · UTC 零点重置，实际计费以服务商为准</small>'
      : '') +
    Object.entries(status)
      .map(([k, v]) => {
        const retry = v.retryAt ? Math.max(0, Math.ceil((v.retryAt - Date.now()) / 1000)) : 0
        const line = [
          v.height ? '#' + v.height : '',
          v.time ? time(v.time) : '',
          v.time ? '距区块时间 ' + Math.max(0, Math.round(Date.now() / 1000 - v.time)) + ' 秒' : '',
          v.lag > 0 ? (v.state === 'error' ? '上次检测落后 ' : '落后 ') + v.lag + ' 块' : '',
          v.total ? '已订阅 ' + v.subscriptions + '/' + v.total : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const source = [
          v.provider,
          v.mode === 'local' ? '本地匹配' : v.mode === 'logs' ? '批量日志' : '',
          v.switches ? '已切换 ' + v.switches + ' 次' : '',
          v.calls ? '本次运行 HTTP 请求 ' + fmt(v.calls) + ' 次' : '',
          v.cycle && v.total ? '补扫目标周期 ' + v.cycle + ' 秒' : '',
        ]
          .filter(Boolean)
          .join(' · ')
        const error =
          v.state === 'error'
            ? (v.error || '正在恢复') + (retry ? '，约 ' + retry + ' 秒后重试' : '，正在重试')
            : v.lastIssue && Date.now() - v.issueAt < 90000
              ? '近期已处理 · ' + v.lastIssue
              : v.error
        const s = v.stream
        const detail = s
          ? [
              'Alchemy',
              s.mode === 'webhook'
                ? 'Webhook ' + (s.lastHook ? ago(s.lastHook / 1000) + '收到回调' : '待验证')
                : 'WS ' + s.active + '/' + s.total,
              s.repair ? '开启补扫' : '仅订阅',
              s.mode === 'ws' && (['base', 'bsc'].includes(k) || s.logsOnly) && native
                ? s.repair
                  ? '原生币靠补扫'
                  : '无独立原生币'
                : '',
              '命中 ' + s.received,
              '待处理 ' + (s.pending || 0),
              s.missed ? '未解析 ' + s.missed : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : ''
        return `<div class="item"><div class="line">${chainLogo(k)}${networks[k][0]}<span class="grow"></span><span class="healthTag ${v.state}">${s && v.state === 'error' ? '补扫异常' : v.state === 'slow' && (k === 'sol' || s?.issue) ? '订阅待恢复' : names[v.state]}</span></div>
      ${detail ? '<small>' + esc(detail) + '</small>' : ''}${s?.issue ? '<small class="fault">' + esc(s.issue) + '</small>' : ''}
      ${line ? '<small>' + esc(line) + '</small>' : ''}${source ? '<small>' + esc(source) + '</small>' : ''}
      ${error ? '<small class="fault">' + esc(error) + '</small>' : ''}</div>`
      })
      .join('') +
    `<div class="item"><div class="line">${icon('send')} Telegram <span class="grow"></span>${tg.enabled ? '已配置 · 待发送 ' + tg.pending : '未配置'}</div>
  ${tg.enabled && !rules.some((r) => r.enabled) ? '<small class="fault">尚无启用的提醒规则，请先在「提醒规则」中新增一条。</small>' : ''}
  <small>${tg.last ? '最近成功 ' + time(tg.last / 1000) : ''} ${esc(tg.error)}</small></div>
  <p>独立原生币转账（EVM）${native ? '开启' : '关闭'} · 估值 ${prices ? '开启 · 后台查价 ' + (priceJobs || 0) + ' 条' : '关闭'}<br>
  暂停采集时保留断点，恢复后按顺序补扫。若长期落后，请换用专用节点。EVM 不含合约内部原生币转账。Solana ${status.sol?.indexed ? '已启用代币账户补扫' : '仅覆盖直接提及钱包的交易'}，排队 ${status.sol?.backlog || 0} 条。</p>`
  )
}
function health() {
  modal('采集状态', '<div id="healthPanel">' + healthPanel() + '</div>' +
    (emailLogin ? btn('logout', '', '退出登录', 'bare') : ''))
}
function details(e) {
  const auth = isAllowance(e)
  const base = networks[e.chain][2],
    sol = e.chain === 'sol'
  const link = (id, path) =>
    `<a class="mono" href="${base}/${path}/${encodeURIComponent(id)}" target="_blank" rel="noreferrer">${esc(id)} ${icon('external', 13)}</a>`
  const primary = primaryTokenLeg(e)
  const charts = !auth && primary ? tokenChartUrls(e.chain, primary.id) : null
  const metaBits = [
    e.watchHit ? '命中专项监控规则' : '',
    e.firstBuy ? '🚀 该钱包首次买入' : '',
    e.multiBuys >= 2 ? `🔥 24h 内 ${e.multiBuys} 个关注钱包买入` : '',
    e.mc ? '市值 MC ' + compactUsd(e.mc) : '',
    e.tokenCreated ? '币龄 ' + tokenAge(e.tokenCreated, e.time) : '',
  ].filter(Boolean)
  modal(
    '交易详情',
    identity(e) +
      `<p>${networks[e.chain][0]} · ${time(e.time)} · ${actions[e.kind] || e.kind}${e.protocol ? ' · ' + esc(e.protocol) : ''}${auth ? ' · 仅变更额度' : ' · ' + estimate(e)}</p>` +
      (metaBits.length ? `<div class="line detailMeta">${metaBits.map((b) => `<span class="metaPill">${esc(b)}</span>`).join('')}</div>` : '') +
      (charts
        ? `<div class="line detailLinks">${charts.gmgn ? `<a class="extBtn" href="${charts.gmgn}" target="_blank" rel="noreferrer">在 GMGN 查看 ${icon('external', 13)}</a>` : ''}<a class="extBtn" href="${charts.dexscreener}" target="_blank" rel="noreferrer">在 DexScreener 查看 ${icon('external', 13)}</a></div>`
        : '') +
      (e.note ? `<p>${esc(e.note)}</p>` : '') +
      (e.early ? '<p>入块快讯 · 尚未由补扫确认，链重组后可能变化。</p>' : '') +
      (e.historical
        ? '<p>历史回补 · 时间按原区块显示</p>'
        : e.firstSeen
          ? `<div class="item"><b>${esc(e.firstSource)} · 首次入库</b><small>${time(e.firstSeen / 1000)} · 距区块时间 ${((e.firstSeen - e.time * 1000) / 1000).toFixed(1)} 秒</small><small>包含确认等待和补扫耗时，链上时间与本机时钟可能存在偏差。</small></div>`
          : '') +
      (e.id < 0
        ? '<p>模拟数据，仅供预览</p>'
        : `<div class="line">${link(e.address, sol ? 'account' : 'address')}${small('copy', 'copy', '复制钱包', e.address)}</div>`) +
      (auth
        ? `<div class="item"><b>${e.unlimited ? '无限授权' : '新额度'} · ${esc(e.legs[0].symbol)}</b><p class="mono">${esc(e.legs[0].amount)}</p>
      代币合约<div class="line">${link(e.legs[0].id, 'token')}${small('copy', 'copy', '复制代币合约', e.legs[0].id)}</div>
      授权对象（Spender）${e.peerLabel ? ' · ' + esc(e.peerLabel) : ''}<div class="line">${link(e.peer, 'address')}${small('copy', 'copy', '复制授权对象', e.peer)}</div></div>`
        : e.legs
            .map(
              (l) =>
                `<div class="item"><div class="line">${tokenIcon(e.chain, l.id, l.symbol)}<b>${l.amount.startsWith('-') ? '' : '+'}${esc(l.amount)} ${esc(l.symbol)}</b>${isSpoofToken(e.chain, l.id, l.symbol) ? '<small class="spoofTag">非官方合约 · 疑似仿冒</small>' : ''}${l.inferred ? '<small class="inferredTag">路由结算还原</small>' : ''}</div>${e.id > 0 && l.id !== 'native' ? link(l.id, 'token') : ''}</div>`,
            )
            .join('')) +
      (e.id > 0
        ? `<p>${!auth && e.peer ? (e.peerLabel ? '交互协议 / 标签：<b>' + esc(e.peerLabel) + '</b><br>' : '单一交互地址<br>') + link(e.peer, 'address') + '<br>' : ''}交易哈希 · #${e.height}<br>${link(e.hash, 'tx')}</p>`
        : '') +
      (auth
        ? '<p>额度为本次交易设置的值，后续使用可能改变余额和可用额度。</p>'
        : (e.id > 0
            ? e.priceTime && e.usd != null
              ? `<div class="item"><b>参考估值 · $${esc(String(e.usd))}</b>
          <small>${esc(e.priceSource || 'DefiLlama')} · ${e.pricePool ? '查询时间' : '报价时间'} ${time(e.priceTime)}</small>
          <small>计价资产 · ${esc(e.pricedId)}</small>${e.unitPrice ? '<small>单价 · $' + esc(String(e.unitPrice)) + '</small>' : ''}
          ${
            e.pricePool
              ? `<small>${esc(e.pricePool.dex)} · 池流动性 ${usd(e.pricePool.liquidity)}</small>
          <small>池地址 · <span class="mono">${esc(e.pricePool.address)}</span></small>
          <small>按查询时的池报价估算，未计滑点和代币税。池流动性有限时，实际可卖出金额可能明显更低。</small>`
              : ''
          }</div>`
              : e.pricePending
                ? '<p>后台正在查价。交易已记录，获得报价后自动更新。</p>'
                : '<p>' +
                  (e.kind === 'multi'
                    ? '多资产交易不合计估值。'
                    : '缺少有效报价或代币精度。低流动性、报价冲突和过期价格也会被排除。此交易不按零美元计算。') +
                  '</p>'
            : '') + '<p>买卖和兑换按净流向推断。估值为单边参考价，可能与实际成交额不同。</p>') +
      btn('history', 'feed', '只看这个钱包', '', '', e.address),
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
        toast('已复制地址')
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
          '选择交易类型（可多选）',
          `<div class="line limits">
            ${btn('pickKinds', '', '交易 Swap', '', '', SWAP_KINDS)}
            ${btn('pickKinds', '', 'DeFi 借贷/质押', '', '', DEFI_KINDS)}
            ${btn('pickKinds', '', '转账', '', '', TRANSFER_KINDS)}
            ${btn('pickKinds', '', '授权', '', '', AUTH_KINDS)}
            ${btn('pickKinds', '', '清空', '', '', '')}
          </div>
          <div class="kindGrid">${Object.entries(actions)
            .map(
              ([k, label]) =>
                `<label class="check kindOpt"><input type="checkbox" name="kinds" value="${k}" ${picked.has(k) ? 'checked' : ''}><span class="badge ${k}">${esc(label)}</span></label>`,
            )
            .join('')}</div>
          <p>留空表示显示全部交易类型。</p>`,
          (_data, form) => {
            const vals = [...form.querySelectorAll('input[name="kinds"]:checked')].map((el) => el.value)
            setFilter({ ...filters, kind: vals.join(','), newTrades: '', multiBuys: '' })
          },
          '应用类型',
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
          '市值（MC）与币龄筛选',
          `<div class="line">
            ${field('minMc', '最低市值 MC（USD）', filters.minMc, '不限', 'type="number" min="0" step="any"')}
            ${field('maxMc', '最高市值 MC（USD）', filters.maxMc, '不限', 'type="number" min="0" step="any"')}
          </div>
          <div class="line limits">
            ${btn('mcPreset', '', '不限 MC', '', '', ':')}
            ${btn('mcPreset', '', '< $1M 早期', '', '', ':1000000')}
            ${btn('mcPreset', '', '$100K–$10M', '', '', '100000:10000000')}
            ${btn('mcPreset', '', '≥ $10M 蓝筹', '', '', '10000000:')}
          </div>
          ${field('maxAge', '代币最大开盘时长（小时）', filters.maxAge, '不限币龄', 'type="number" min="0" step="any"')}
          <div class="line limits">
            ${btn('agePreset', '', '不限币龄', '', '', '')}
            ${btn('agePreset', '', '≤ 1小时', '', '', '1')}
            ${btn('agePreset', '', '≤ 24小时', '', '', '24')}
            ${btn('agePreset', '', '≤ 7天', '', '', '168')}
            ${btn('agePreset', '', '≤ 30天', '', '', '720')}
          </div>
          <p>MC 与币龄来自 DexScreener / GeckoTerminal 实时池数据；设置筛选后仅显示已获取到对应数据的代币交易。</p>`,
          (f) =>
            setFilter({
              ...filters,
              minMc: +f.minMc > 0 ? f.minMc : '',
              maxMc: +f.maxMc > 0 ? f.maxMc : '',
              maxAge: +f.maxAge > 0 ? f.maxAge : '',
            }),
          '应用筛选',
        )
        break
      case 'filter':
        modal(
          '金额与分组筛选',
          groupSelect(filters.group) +
            `<div class="line">
              ${field('min', '最低估值（USD）', filters.min, '不限', 'type="number" min="0" step="any" inputmode="decimal"')}
              ${field('max', '最高估值（USD）', filters.max, '不限', 'type="number" min="0" step="any" inputmode="decimal"')}
            </div>` +
            `<div class="line limits">${[0, 10, 100, 1000, 10000].map((n) => btn('limit', '', n ? '≥ ' + compactUsd(n) : '不限', '', '', n)).join('')}</div>
          <label class="check"><input type="checkbox" name="unknown" value="1" ${filters.unknown === '1' ? 'checked' : ''}>保留暂无估值的交易</label>
          <label class="check"><input type="checkbox" name="keepAuth" value="1" ${filters.keepAuth !== '0' ? 'checked' : ''}>保留授权与撤销授权</label>
          <p>按未舍入的单边估值筛选，支持设置最低与最高金额区间。刷新页面后筛选条件会自动保留。</p>`,
          (f) =>
            setFilter({
              ...filters,
              ...f,
              min: +f.min > 0 ? f.min : '',
              max: +f.max > 0 ? f.max : '',
              unknown: (+f.min > 0 || +f.max > 0) && f.unknown ? '1' : '',
              keepAuth: +f.min > 0 || +f.max > 0 ? (f.keepAuth ? '1' : '0') : '',
            }),
          '应用筛选',
        )
        break
      case 'setChains': {
        const evmSelected = addresses.filter((a) => chainType(a) === 'evm')
        if (!evmSelected.length) {
          toast('请先选择至少一个 EVM 钱包')
          break
        }
        modal(
          `批量定制监控网络（${evmSelected.length} 个 EVM 钱包）`,
          chainPickerHtml([]) + '<p>Solana 钱包不受此设置影响。</p>',
          (_data, form) => {
            const chains = readPickedChains(form, evmSelected[0])
            return write('chains', { addresses: evmSelected, chains })
          },
          '保存网络设置',
        )
        bindChainPicker(dialog.querySelector('form'), null)
        break
      }
      case 'save':
        modal(
          '保存筛选',
          field('name', '名称', '', '本浏览器可用', 'required maxlength="24"') +
            '<p>保存当前实时动态页的筛选条件。</p>',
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
          toast('已开启响铃提醒')
        } else {
          if (audioCtx && audioCtx.state !== 'closed') audioCtx.close().catch(() => {})
          audioCtx = null
          toast('已静音')
        }
        top()
        break
      case 'logout': {
        const response = await fetch('/auth/logout', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
        })
        if (!response.ok) throw Error('退出失败，请重试')
        location.replace('/')
        break
      }
      case 'status':
        await current()
        health()
        break
      case 'move':
        modal('移动到分组', groupField(), (f) => write('group', { addresses, group: f.group }))
        break
      case 'bulkProfile':
        if (!profiles.length) {
          toast('请先在编辑钱包中保存一个监控模板')
          break
        }
        modal(
          `批量套用监控模板（${addresses.length} 个钱包）`,
          `<label>选择监控模板<select name="profileId" required>${profiles
            .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
            .join('')}</select></label>
          <p>将把该模板的链选择（仅 EVM）、提醒渠道与过滤条件同步应用到所选钱包。</p>`,
          (f) => write('applyProfile', { addresses, profileId: f.profileId }),
          '批量套用',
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
          '删除钱包',
          `<p>将从团队中删除 ${addresses.length} 个钱包及其历史动态。此操作无法撤销。</p>`,
          () => write('delete', { addresses }),
          '确认删除',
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
          '移除规则',
          '<p>移除 ' + esc(r.name) + '？</p>',
          () => write('removeRule', { id: v }),
          '移除',
        )
        break
      case 'setup':
        modal(
          '配置 Telegram',
          '<p>通过 @BotFather 创建机器人，添加至团队群并允许发言。在 Windows 双击 Setup-opencielo.cmd 隐藏输入，或在服务器 .env 填写以下两项，重启服务后新建提醒规则。</p><pre>TG_BOT_TOKEN=机器人令牌\nTG_CHAT_ID=团队群 ID</pre><p>命中的钱包地址、名称和交易详情会发往该群。请勿在聊天中发送令牌。可用 npm run tg:check 核对机器人和群组。部署到常开服务器后，关掉电脑也可接收提醒。</p>',
        )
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
