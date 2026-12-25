import '../src/load.js'
import { endpoint } from '../src/alchemy.js'
import { heliusURL } from '../src/sol.js'
import { rpcFor } from '../src/rpc.js'
import { networks } from '../web/shared.js'

const { ALCHEMY_API_KEY: a, HELIUS_API_KEY: h } = process.env
console.log('只读验证，不上传钱包、不发送群消息。')
for (const c of (process.env.CHAINS ?? 'eth,bsc,base,arb,sol').split(',').map((s) => s.trim())) {
  const sol = c === 'sol',
    title = sol ? 'Helius Solana' : 'Alchemy ' + networks[c]?.[0]
  if (!(sol ? h : a)) {
    console.log(title, '未填写')
    continue
  }
  try {
    const rpc = rpcFor(c, { endpoints: [sol ? heliusURL(h) : endpoint(c, a)] })
    if (sol) await rpc('getSlot', [{ commitment: 'confirmed' }])
    else await rpc('eth_chainId')
    console.log(title, 'HTTP 验证成功')
  } catch {
    console.log(title, '未通过，请检查网络、密钥权限及配额')
    process.exitCode = 1
  }
}
