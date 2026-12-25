import {
  networks,
  actions,
  transferActions,
  short,
  parseCSV,
  matches,
  chainType,
  isAllowance,
} from './shared.js'
import { icon, esc, avatar, coin, chainLogo, colors } from './art.js'
import { sample, demo } from './demo.js'

const $ = (s) => document.querySelector(s),
  dialog = $('dialog')
const pages = { feed: '实时动态', wallet: '钱包管理', bell: '提醒规则' }
function theme(light) {
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  const b = $('#theme')
  b.innerHTML = icon(light ? 'moon' : 'sun', 18)
  b.title = light ? '切换深色模式' : '切换浅色模式'
  b.setAttribute('aria-label', b.title)
}
theme(localStorage.getItem('theme') === 'light')
const blank = () => ({ q: '', chain: '', kind: '', group: '', min: '', address: '' })
let wallets = [],
  rules = [],
  stats = [],
  status = {},
  tg = {},
  native = true,
  prices = true,
  priceJobs = 0,
  online = false,
  paused = false,
  preview = false
let filters = blank(),
  rows = [],
  more = false,
  selected = new Set(),
  search = '',
  group = '',
  seq = 0,
  revision = 0,
  timer,
  sound,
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
function toast(s) {
  const t = $('#toast')
  t.textContent = s
  t.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (t.hidden = true), 3200)
}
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
  $('#title').innerHTML =
    `${small('menu', 'menu', '菜单')}${p === 'feed' ? '<span class="signal">' + icon('feed', 23) + '</span>' : ''}<h1>${pages[p]}</h1>` +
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
  const query = `<div class="search">${icon('search')}<input type="search" id="search" aria-label="搜索" placeholder="${p === 'feed' ? '搜索钱包、代币、交易哈希' : '搜索名称或地址'}" value="${esc(p === 'feed' ? f.q : search)}"></div>`
  $('#tools').innerHTML =
    p === 'feed'
      ? `<div class="bar">${query}${select('chain', f.chain, networks, '所有网络')}${btn('filter', 'filter', +f.min > 0 ? '≥ $' + Number(f.min) : '金额 · USD', +f.min > 0 ? 'chosen' : '')}${small('save', 'save', '保存筛选')}</div>
    <div class="tabs">${Object.entries({ '': '全部动态', ...actions })
      .map(([k, v]) => btn('kind', '', v, k === f.kind ? 'active' : '', '', k))
      .join('')}
    <span class="grow"></span>${Object.values(f).some(Boolean) ? btn('reset', '', '重置', 'bare') : ''}</div>
    ${f.group || f.address ? `<div class="chips">${btn('reset', 'close', f.group || short(f.address), 'chosen')}</div>` : ''}`
      : p === 'wallet'
        ? `<div class="bar">${query}${groupSelect(group)}${btn('import', 'import', '批量导入')}</div><div id="bulk"></div>`
        : ''
}
function identity(w) {
  return `<div class="identity">${avatar(w.address)}<div><strong>${esc(w.label || short(w.address))}</strong><small>${esc(w.group || '未分组')}</small></div></div>`
}
function amount(l) {
  const n = Math.abs(Number(l.amount))
  const val = Number.isNaN(n)
    ? l.amount.replace(/^-/, '')
    : n > 0 && n < 0.00001
      ? n.toExponential(3)
      : fmt(n)
  return `<span class="leg" title="${esc(l.amount + ' ' + l.id)}">${coin(l.symbol)}${esc(val)} <b>${esc(l.symbol)}</b></span>`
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
            const peer = auth
              ? `<span class="peer" title="${esc(token.id)}">代币合约 <b class="mono">${esc(token.id)}</b></span>`
              : e.peer
                ? `<span class="peer">${e.kind === 'in' ? '来自' : e.kind === 'out' ? '转至' : '交互'} <b>${esc(short(e.peer))}</b></span>`
                : ''
            return `<button class="entry" data-act="detail" data-v="${i}">
          <span class="badge ${e.kind}">${icon(e.kind, 14)}${actions[e.kind]}</span>
          <span class="trade"><span class="legs">${
            auth
              ? `<span class="leg allowance">${coin(token.symbol)}${e.unlimited ? '无限额度' : esc(token.amount)} <b>${esc(token.symbol)}</b></span>`
              : e.legs
                  .slice(0, 2)
                  .map(amount)
                  .join(e.kind === 'multi' ? ' · ' : icon('arrow', 15))
          }${e.legs.length > 2 ? ' +' + (e.legs.length - 2) : ''}${peer}</span>
          <small>${auth ? `授权对象 <span class="mono spender">${esc(e.peer)}</span>` : estimate(e)}${e.early ? ' · 入块快讯' : ''}</small></span>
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
    ? `<div class="line">已选 ${selected.size} 项 ${btn('move', 'folder', '分组')}${btn('pauseMany', '', '暂停')}${btn('resumeMany', '', '恢复')}${btn('deleteMany', 'trash', '删除', 'danger')}</div>`
    : ''
}
function walletView() {
  const filtered = wallets.filter(
    (w) =>
      (!group || w.group === group) &&
      (w.address + ' ' + w.label).toLowerCase().includes(search.toLowerCase()),
  )
  const counts = new Map(stats.map((s) => [s.address, s]))
  $('#view').innerHTML = filtered.length
    ? `<div class="sheet"><div class="wrow head"><input type="checkbox" id="all" aria-label="全选" ${filtered.every((w) => selected.has(w.address)) ? 'checked' : ''}><span>名称 / 分组</span><span>地址</span><span>24h 动态</span><span>监控</span><span></span></div>` +
      filtered
        .map(
          (
            w,
          ) => `<div class="wrow"><input type="checkbox" name="pick" aria-label="选择钱包" value="${w.address}" ${selected.has(w.address) ? 'checked' : ''}>
    <button class="bare" data-act="history" data-v="${w.address}">${identity(w)}</button>
    <div class="line">${chainType(w.address) === 'sol' ? 'SOL' : 'EVM'} ${addr(w.address)}${small('copy', 'copy', '复制地址', w.address)}</div>
    <span>${counts.get(w.address)?.n || 0}</span><span class="badge ${w.paused ? '' : 'buy'}">${w.paused ? '已暂停' : '启用'}</span>
    <div class="line">${small('edit', 'edit', '编辑钱包', w.address)}${small('toggle', w.paused ? 'play' : 'pause', w.paused ? '恢复' : '暂停', w.address)}${small('delete', 'trash', '删除', w.address)}</div></div>`,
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
function modal(title, content, submit, go = '保存') {
  delete dialog.dataset.pending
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
      await submit(Object.fromEntries(new FormData(form)))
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
function edit(w) {
  modal(
    w ? '编辑钱包' : '添加钱包',
    (!w
      ? `<div class="line"><span class="grow">只需公开地址，无需连接钱包</span>${btn('import', 'import', '批量导入', 'bare')}</div>`
      : '') +
      field(
        'address',
        '钱包地址',
        w?.address,
        '0x… 或 Solana 地址',
        w ? 'readonly' : 'required maxlength="44"',
      ) +
      field('label', '名称', w?.label, '可选', 'maxlength="64"') +
      groupField(w?.group ?? (examples() ? '' : page() === 'wallet' ? group : filters.group)) +
      '<p>同一个 EVM 地址将监控所有启用的 EVM 网络。首次添加从当前时间开始。</p>',
    (data) => {
      if (!chainType(data.address.trim())) throw Error('请输入有效的 EVM 或 Solana 公开地址')
      return write(w ? 'edit' : 'add', { rows: [data] })
    },
    w ? '保存' : '开始监控',
  )
}
function upload() {
  modal(
    '批量导入',
    `<p>兼容 Cielo CSV，每行按地址、名称、分组排列。可仅填地址。重复地址保留原配置。</p><input type="file" id="file" accept=".csv,.txt">
    <textarea rows="7" name="csv" placeholder="address,label,group" required></textarea>${groupField()}<p>填写分组会覆盖 CSV 的第三列。任一行出错则整批取消。</p>`,
    (f) => write('add', { rows: parseCSV(f.csv, f.group.trim()) }),
    '导入钱包',
  )
  $('#file').onchange = async (e) => {
    if (e.target.files.length) $('textarea').value = await e.target.files[0].text()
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
  modal('采集状态', '<div id="healthPanel">' + healthPanel() + '</div>')
}
function details(e) {
  const auth = isAllowance(e)
  const base = networks[e.chain][2],
    sol = e.chain === 'sol'
  const link = (id, path) =>
    `<a class="mono" href="${base}/${path}/${encodeURIComponent(id)}" target="_blank" rel="noreferrer">${esc(id)} ${icon('external', 13)}</a>`
  modal(
    '交易详情',
    identity(e) +
      `<p>${networks[e.chain][0]} · ${time(e.time)} · ${actions[e.kind]}${auth ? ' · 仅变更额度' : ' · ' + estimate(e)}</p>` +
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
      授权对象（Spender）<div class="line">${link(e.peer, 'address')}${small('copy', 'copy', '复制授权对象', e.peer)}</div></div>`
        : e.legs
            .map(
              (l) =>
                `<div class="item"><div class="line">${coin(l.symbol)}<b>${l.amount.startsWith('-') ? '' : '+'}${esc(l.amount)} ${esc(l.symbol)}</b></div>${e.id > 0 && l.id !== 'native' ? link(l.id, 'token') : ''}</div>`,
            )
            .join('')) +
      (e.id > 0
        ? `<p>${!auth && e.peer ? '单一交互地址<br>' + link(e.peer, 'address') + '<br>' : ''}交易哈希 · #${e.height}<br>${link(e.hash, 'tx')}</p>`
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
  filters = f
  paint()
}
function saveViews() {
  localStorage.setItem('views', JSON.stringify(presets))
  side()
}
function beep() {
  if (!sound) return
  const o = sound.createOscillator(),
    g = sound.createGain()
  o.frequency.value = 790
  g.gain.value = 0.035
  g.gain.exponentialRampToValueAtTime(0.0001, sound.currentTime + 0.2)
  o.connect(g)
  g.connect(sound.destination)
  o.start()
  o.stop(sound.currentTime + 0.22)
}
document.addEventListener('click', async (e) => {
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
        setFilter({ ...filters, kind: v })
        break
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
        setFilter({ ...blank(), address: v })
        break
      case 'limit':
        dialog.querySelector('[name=min]').value = +v ? v : ''
        break
      case 'filter':
        modal(
          '筛选动态',
          groupSelect(filters.group) +
            field(
              'min',
              '最低估值（USD）',
              filters.min,
              '不限金额',
              'type="number" min="0" step="any" inputmode="decimal"',
            ) +
            `<div class="line limits">${[0, 1, 10, 100, 1000].map((n) => btn('limit', '', n ? '$' + n : '不限', '', '', n)).join('')}</div>
          <label class="check"><input type="checkbox" name="unknown" value="1" ${filters.unknown === '1' ? 'checked' : ''}>保留暂无估值的交易</label>
          <label class="check"><input type="checkbox" name="keepAuth" value="1" ${filters.keepAuth !== '0' ? 'checked' : ''}>保留授权与撤销授权</label>
          <p>按未舍入的单边估值筛选，包含等于门槛的交易。设置正数门槛后，勾选「保留暂无估值」可立即看到正在查价的新币，补价后自动重新筛选。</p>`,
          (f) =>
            setFilter({
              ...filters,
              ...f,
              min: +f.min > 0 ? f.min : '',
              unknown: +f.min > 0 && f.unknown ? '1' : '',
              keepAuth: +f.min > 0 ? (f.keepAuth ? '1' : '0') : '',
            }),
          '应用筛选',
        )
        break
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
        if (sound) {
          sound.close()
          sound = null
        } else {
          sound = new AudioContext()
          beep()
        }
        top()
        break
      case 'status':
        await current()
        health()
        break
      case 'move':
        modal('移动到分组', groupField(), (f) => write('group', { addresses, group: f.group }))
        break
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
function refreshFeed() {
  if (page() === 'bell' || !loaded || pending) return
  if (refreshing) {
    dirty = true
    return
  }
  pending = setTimeout(async () => {
    pending = null
    if (page() === 'feed' && (paused || rows.length > 60 || scrollY > 160)) {
      paused = true
      waiting = true
      top()
      return
    }
    const before = rows[0]?.id
    refreshing = true
    try {
      await loadRows()
      if (page() === 'feed' && rows[0] && rows[0].id !== before) beep()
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
  socket.onerror = () => {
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
