// Fictional records for the empty-state preview. Never sent to the server.
const people = [
  ['Orion.eth', '聪明钱'],
  ['Sol Hunter', 'Meme 猎手'],
  ['Blue Whale', '巨鲸观察'],
  ['Northstar', '机构钱包'],
  ['0xSage', '聪明钱'],
  ['Mochi.sol', 'Meme 猎手'],
  ['Atlas Capital', '机构钱包'],
  ['Kite.eth', 'DeFi 玩家'],
  ['Nova', 'DeFi 玩家'],
  ['Big Fish', '巨鲸观察'],
  ['Waves', '巨鲸观察'],
  ['Luna.sol', '聪明钱'],
]
export const sample = people.map(([label, group], i) => ({
  address: 'DEMO00' + (3000 + i * 571),
  label,
  group,
}))
const rows = [
  [0, 'eth', 'buy', -4.8, 'ETH', 1830, 'LINK', 12548, 8],
  [0, 'base', 'in', 2500, 'USDC', 0, '', 2500, 18],
  [1, 'sol', 'sell', -48500, 'WIF', 132.6, 'SOL', 21906, 26],
  [1, 'sol', 'out', -45, 'SOL', 0, '', 7434, 40],
  [2, 'base', 'in', 750000, 'USDC', 0, '', 750112, 51],
  [3, 'arb', 'swap', -28000, 'USDC', 10.74, 'WETH', 27998, 80],
  [4, 'bsc', 'out', -63.25, 'BNB', 0, '', 40159, 126],
  [5, 'sol', 'buy', -36.5, 'SOL', 7520, 'JUP', 6023, 230],
  [6, 'eth', 'in', 12.85, 'WBTC', 0, '', 1265201, 322],
  [7, 'base', 'buy', -6200, 'USDC', 827, 'UNI', 6199, 483],
  [8, 'arb', 'sell', -144, 'AAVE', 38200, 'USDC', 38204, 658],
  [9, 'eth', 'out', -120000, 'USDT', 0, '', 119982, 780],
  [10, 'bsc', 'swap', -80, 'BNB', 50650, 'USDT', 50643, 875],
  [11, 'sol', 'in', 500, 'SOL', 0, '', 82892, 960],
  [0, 'eth', 'buy', -4500, 'USDC', 450000000, 'PEPE', 4499, 1400],
]
export const demo = rows.map(([i, chain, kind, a, s, b, t, usd, age], j) => ({
  ...sample[i],
  chain,
  kind,
  usd,
  time: Math.floor(Date.now() / 1000) - age,
  id: -j - 1,
  hash: '示例 ' + (j + 1),
  legs: [
    { amount: String(a), symbol: s, id: s },
    ...(b ? [{ amount: String(b), symbol: t, id: t }] : []),
  ],
}))
