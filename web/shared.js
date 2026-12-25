export const networks = {
  eth: ['Ethereum', 'ETH', 'https://etherscan.io', 1, 'ethereum'],
  bsc: ['BSC', 'BNB', 'https://bscscan.com', 56, 'bsc'],
  base: ['Base', 'ETH', 'https://basescan.org', 8453, 'base'],
  arb: ['Arbitrum', 'ETH', 'https://arbiscan.io', 42161, 'arbitrum'],
  sol: ['Solana', 'SOL', 'https://solscan.io', 0, 'solana'],
}
export const transferActions = {
  buy: '买入',
  sell: '卖出',
  swap: '兑换',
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
export function parseCSV(text, group = '') {
  const rows = []
  for (const [i, line] of text.trim().split(/\r?\n/).entries()) {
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
    if (!i && /^(wallet( address)?|address|地址|钱包地址)$/i.test(fields[0])) continue
    if (quote || !chainType(fields[0])) throw Error('第 ' + (i + 1) + ' 行地址或引号有误')
    rows.push({
      address: addressOf(fields[0]),
      label: fields[1] || '',
      group: group || fields[2] || '',
    })
  }
  if (!rows.length) throw Error('请先填写钱包地址')
  return rows
}
export function matches(e, r) {
  if (
    (r.chain && r.chain !== e.chain) ||
    (r.kind && r.kind !== e.kind) ||
    (r.group && r.group !== e.group) ||
    (r.address && r.address !== e.address) ||
    (r.min > 0 &&
      (isAllowance(e) ? r.keepAuth !== '1' : e.usd == null ? r.unknown !== '1' : e.usd < r.min))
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
