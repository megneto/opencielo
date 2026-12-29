import { verifiedIconKey, isSpoofToken } from './shared.js'
export { verifiedIconKey, isSpoofToken }

export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const paths = {
  sun: 'M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M12 1v2M12 21v2M1 12h2M21 12h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5M18.5 5.5 20 4',
  moon: 'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
  feed: 'M2 12h5l3-9 4 18 3-9h5',
  wallet:
    'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6 M21 12h-5a2 2 0 0 0 0 4h5',
  bell: 'M5 10a7 7 0 1 1 14 0q0 5 2 7H3q2-2 2-7M10 20q2 3 4 0',
  folder: 'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  plus: 'M12 5v14M5 12h14',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4l13 8-13 8Z',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M16 16l5 5',
  filter:
    'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  save: 'M6 4h12v17l-6-4-6 4z',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  external: 'M10 5H5v14h14v-5M13 4h7v7M20 4 10 14',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  edit: 'M4 20l1-5L16 4q2-2 4 0t0 4L9 19zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6',
  network: 'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  import: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  export: 'M12 15V3M7 10l5 5 5-5M4 16v4h16v-4',
  swap: 'M3 8h17l-4-4M21 16H4l4 4',
  buy: 'M5 16l6-6 4 4 6-8M15 6h6v6',
  sell: 'M5 8l6 6 4-4 6 8M15 18h6v-6',
  in: 'M19 5 5 19M5 8v11h11',
  out: 'M5 19 19 5M8 5h11v11',
  multi: 'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  borrow: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  repay: 'M12 21V9m0 0-4 4m4-4 4 4M4 7V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2',
  deposit: 'M12 4v11m-4-4 4 4 4-4M5 19h14',
  withdraw: 'M12 15V4m-4 4 4-4 4 4M5 19h14',
  stake: 'M12 2l7 4v6c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4',
  unstake: 'M12 2l7 4v6c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12h6',
  lp_add: 'M12 5v14M5 12h14',
  lp_remove: 'M5 12h14',
  claim: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9-4.3-4.1 5.9-.9z',
  bridge: 'M3 16c2-5 5-8 9-8s7 3 9 8M5 16v4M19 16v4M9 11v9M15 11v9',
  liquidate: 'M13 2L3 14h7l-1 8 10-12h-7z',
  wrap: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  unwrap: 'M4 8l8-4 8 4v8l-8 4-8-4zM9 12h6',
  approve: 'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5zM8 11l3 3 5-6',
  revoke: 'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5zM9 8l6 6m0-6-6 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  send: 'M2 11 22 3l-5 18-6-5-4 3v-5zM7 14 18 7l-7 9',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  info: 'M2 12a10 10 0 1 0 20 0 10 10 0 0 0-20 0M12 11v6M12 7v.3',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  rocket: 'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5',
  flame: 'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4',
  shield: 'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5z',
}
export const icon = (id, size = 17) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id] || paths.info}"/></svg>`
function seed(s) {
  let n = 13
  for (const c of s) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0
  return n
}
export const colors = [
  '#7258ee',
  '#ef9152',
  '#4484ea',
  '#0eb698',
  '#ed6989',
  '#9f61ce',
  '#5e9b32',
  '#d15134',
]
export const color = (s) => colors[seed(s) % colors.length]
export function avatar(a) {
  let n = seed(a),
    s = ''
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0
      if (n % 10 > 4 || (y === 2 && x === 2)) s += `M${x} ${y}h1v1h-1ZM${4 - x} ${y}h1v1h-1Z`
    }
  return `<svg class="avatar" viewBox="-1 -1 7 7" style="background:${color(a)}22"><path fill="${color(a)}" d="${s}"/></svg>`
}
const coins = {
  ETH: [
    '#627ff1',
    '<path d="M12 2 5.8 12 12 15.5 18.2 12ZM12 17 6 13.6 12 22 18 13.6Z"/><path fill="#c2cfff" d="M12 2v13.5l6.2-3.5Zm0 15v5l6-8.4Z"/>',
  ],
  SOL: [
    '#161521',
    '<path fill="#42f5bc" d="M6 5h14l-3 3H3Z"/><path fill="#7999f9" d="M3 10.5h14l3 3H6Z"/><path fill="#b269ff" d="M6 16h14l-3 3H3Z"/>',
  ],
  BNB: [
    '#f3b716',
    '<path d="m12 2 6.6 6.6-2.3 2.3L12 6.6l-4.3 4.3-2.3-2.3Zm0 20-6.6-6.6 2.3-2.3 4.3 4.3 4.3-4.3 2.3 2.3ZM2 12l2.3-2.3L6.6 12l-2.3 2.3zm7.5 0L12 9.5l2.5 2.5-2.5 2.5zm8 0 2.3-2.3L22 12l-2.2 2.3z"/>',
  ],
  BASE: ['#114fff', '<path d="M4 11a8 8 0 1 1 0 2h10v-2z"/>'],
  ARB: [
    '#203856',
    '<path d="M12 2 3 7v10l9 5 9-5V7Z" stroke="white" fill="none"/><path d="M4 16 9 7h3L6 18zm4 3 6-12h3l-6 13z"/><path d="m13 16 2-4 3 6-3 2z" fill="#41b7fc"/>',
  ],
  USDC: [
    '#2677cd',
    '<text x="12" y="17" font-size="14">$</text><path stroke="white" fill="none" d="M8 5q-9 7 0 14M16 5q9 7 0 14"/>',
  ],
  USDT: [
    '#22aa87',
    '<path d="M5 5h14v3h-5v12h-4V8H5z"/><ellipse cx="12" cy="12" rx="9" ry="1.6" stroke="white" fill="none"/>',
  ],
  WBTC: ['#fc991d', '<text x="12" y="18" font-size="16">₿</text>'],
  LINK: [
    '#315adb',
    '<path d="m12 5 6 3.5v7L12 19l-6-3.5v-7Z" fill="none" stroke="white" stroke-width="3"/>',
  ],
  UNI: ['#f34297'],
  AAVE: ['#8876dc'],
  PEPE: ['#57a946'],
  JUP: ['#098e91'],
  WIF: ['#c19564'],
  ARB_TOKEN: ['#203856', '<text x="12" y="16" font-size="11">A</text>'],
  HYPE: [
    '#0d2e28',
    '<path fill="#97fce4" d="M7.2 8.2c-1.8 0-2.7 1.7-2.7 3.8s.9 3.8 2.7 3.8c1.5 0 2.5-1.4 3.5-2.6h2.6c1 1.2 2 2.6 3.5 2.6 1.8 0 2.7-1.7 2.7-3.8s-.9-3.8-2.7-3.8c-1.5 0-2.5 1.4-3.5 2.6h-2.6c-1-1.2-2-2.6-3.5-2.6z"/>',
  ],
  ROBIN: [
    '#00c805',
    '<path d="M16.5 5.5c-4.2 1-7.4 4.3-8.5 8.5l-1.5 4.5 2-.5 1.2-2.8c2.7-.2 5.7-2.1 7.2-5.2l-2.6.2 2.8-2.4z"/>',
  ],
  USDG: [
    '#0f7b5f',
    '<text x="12" y="16.5" font-size="11">G$</text>',
  ],
}

function normId(chain, id) {
  if (!id) return ''
  return chain === 'sol' ? String(id) : String(id).toLowerCase()
}
function svgBadge(bg, art, fallbackChar) {
  return `<svg class="coin" viewBox="0 0 24 24" fill="white" text-anchor="middle" font-weight="bold"><circle cx="12" cy="12" r="12" fill="${bg}"/>${art || '<text x="12" y="17" font-size="14">' + esc(fallbackChar || '?') + '</text>'}</svg>`
}
export function tokenIcon(chain, id, symbol) {
  const verified = verifiedIconKey(chain, id)
  if (verified && coins[verified]) {
    const [bg, art] = coins[verified]
    return svgBadge(bg, art, verified[0])
  }
  const ch = (String(symbol || '').trim()[0] || '?').toUpperCase()
  const seedKey = chain && id ? chain + ':' + normId(chain, id) : String(symbol || '?')
  return svgBadge(color(seedKey), null, ch)
}
export function chainLogo(c) {
  const key = {
    eth: 'ETH',
    base: 'BASE',
    bsc: 'BNB',
    arb: 'ARB',
    hyper: 'HYPE',
    robin: 'ROBIN',
    sol: 'SOL',
  }[c]
  const [bg, art] = coins[key] || [color(c || '?')]
  return svgBadge(bg, art, (key || c || '?')[0])
}
