import sha3 from './vendor/js-sha3.cjs'

const topic = (sig) => '0x' + sha3.keccak256(sig)
const addrFromTopic = (t) => (typeof t === 'string' && t.length === 66 ? '0x' + t.slice(-40).toLowerCase() : '')

export const TRANSFER_TOPIC = topic('Transfer(address,address,uint256)')
export const WETH_DEPOSIT = topic('Deposit(address,uint256)')
export const WETH_WITHDRAWAL = topic('Withdrawal(address,uint256)')

const WRAPPED_NATIVE = {
  eth: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  base: '0x4200000000000000000000000000000000000006',
  arb: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
  bsc: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
  hyper: '0x5555555555555555555555555555555555555555',
  robin: '0x0bd7d308f8e1639fab988df18a8011f41eacad73',
}

// Canonical event topic0 -> behavior & protocol hints
const SWAP_TOPICS = new Map([
  [topic('Swap(address,uint256,uint256,uint256,uint256,address)'), 'DEX V2'],
  [topic('Swap(address,address,int256,int256,uint160,uint128,int24)'), 'Uniswap / Pancake V3'],
  [topic('Swap(address,address,int256,int256,uint160,uint128,int24,uint128,uint128)'), 'PancakeSwap V3'],
  [topic('Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)'), 'Uniswap V4'],
  [topic('TokenExchange(address,int128,uint256,int128,uint256)'), 'Curve'],
  [topic('TokenExchangeUnderlying(address,int128,uint256,int128,uint256)'), 'Curve'],
  [topic('Swap(bytes32,address,address,uint256,uint256)'), 'Balancer'],
  [topic('Swapped(address,address,address,address,uint256,uint256)'), '1inch'],
  [topic('Trade(address,address,address,uint256,uint256,uint256,bytes)'), 'CoW Swap'],
  [topic('TokenPurchase(address,address,uint256,uint256,uint256,uint256,uint256,uint256)'), 'Four.meme'],
  [topic('TokenSale(address,address,uint256,uint256,uint256,uint256,uint256,uint256)'), 'Four.meme'],
  ['0xcdad023039fb3b146aa9902d31a2512a3d2c7180d901044aa17f6d69fb0683c1', 'PF'],
])

const BORROW_TOPICS = new Map([
  [topic('Borrow(address,address,address,uint256,uint8,uint256,uint16)'), 'Aave V3'],
  [topic('Borrow(address,address,address,uint256,uint256,uint256,uint16)'), 'Aave V2'],
  [topic('Borrow(address,uint256,uint256,uint256)'), 'Compound / Venus'],
  [topic('Borrow(bytes32,address,address,address,uint256,uint256)'), 'Morpho Blue'],
  [topic('Borrow(address,uint256)'), 'Lending'],
])

const REPAY_TOPICS = new Map([
  [topic('Repay(address,address,address,uint256,bool)'), 'Aave V3'],
  [topic('Repay(address,address,address,uint256)'), 'Aave V2'],
  [topic('RepayBorrow(address,address,uint256,uint256,uint256)'), 'Compound / Venus'],
  [topic('Repay(bytes32,address,address,address,uint256,uint256)'), 'Morpho Blue'],
])

const LIQUIDATE_TOPICS = new Map([
  [topic('LiquidationCall(address,address,address,uint256,uint256,address,bool)'), 'Aave'],
  [topic('LiquidateBorrow(address,address,uint256,address,uint256)'), 'Compound / Venus'],
  [topic('Liquidate(bytes32,address,address,uint256,uint256,uint256,uint256,uint256)'), 'Morpho Blue'],
])

const DEPOSIT_TOPICS = new Map([
  [topic('Supply(address,address,address,uint256,uint16)'), 'Aave V3'],
  [topic('Deposit(address,address,address,uint256,uint16)'), 'Aave V2'],
  [topic('Supply(bytes32,address,address,uint256,uint256)'), 'Morpho Blue'],
  [topic('SupplyCollateral(bytes32,address,address,uint256)'), 'Morpho Blue'],
  [topic('Deposit(address,address,uint256,uint256)'), 'ERC-4626 Vault'],
  [topic('Mint(address,uint256,uint256)'), 'Lending / Pool'],
])

const WITHDRAW_TOPICS = new Map([
  [topic('Withdraw(address,address,address,uint256)'), 'Aave'],
  [topic('Withdraw(bytes32,address,address,address,uint256,uint256)'), 'Morpho Blue'],
  [topic('WithdrawCollateral(bytes32,address,address,address,uint256)'), 'Morpho Blue'],
  [topic('Redeem(address,uint256,uint256)'), 'Compound / Venus'],
  [topic('Withdraw(address,address,address,uint256,uint256)'), 'ERC-4626 Vault'],
])

const STAKE_TOPICS = new Map([
  [topic('Staked(address,uint256)'), 'Staking'],
  [topic('Submitted(address,uint256,address)'), 'Lido'],
])

const UNSTAKE_TOPICS = new Map([
  [topic('Withdrawn(address,uint256)'), 'Staking'],
  [topic('Unstaked(address,uint256)'), 'Staking'],
])

const LP_ADD_TOPICS = new Map([
  [topic('IncreaseLiquidity(uint256,uint128,uint256,uint256)'), 'Uniswap / Pancake V3'],
  [topic('ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)'), 'Uniswap V4'],
])

const LP_REMOVE_TOPICS = new Map([
  [topic('DecreaseLiquidity(uint256,uint128,uint256,uint256)'), 'Uniswap / Pancake V3'],
])

const V2_SYNC = topic('Sync(uint112,uint112)')
const V2_MINT = topic('Mint(address,uint256,uint256)')
const V2_BURN = topic('Burn(address,uint256,uint256,address)')

const CLAIM_TOPICS = new Map([
  [topic('FlapDividendDistributed(address,address,uint256)'), 'Flap Dividend'],
  [topic('RewardPaid(address,uint256)'), 'Staking Reward'],
  [topic('RewardsClaimed(address,address,address,uint256)'), 'Aave Reward'],
  [topic('Claimed(uint256,address,uint256)'), 'Airdrop / Claim'],
  [topic('Claimed(address,uint256)'), 'Airdrop / Claim'],
  [topic('Collect(uint256,address,uint256,uint256)'), 'LP Fee Collect'],
])

const BRIDGE_TOPICS = new Map([
  [topic('FundsMovement(address,address,address,uint256,bytes)'), 'Relay'],
  [topic('DepositForBurn(uint64,address,uint256,address,bytes32,uint32,bytes32,bytes32)'), 'Circle CCTP'],
  [topic('MessageReceived(address,uint32,uint64,bytes32,bytes)'), 'Circle CCTP'],
  [topic('OFTSent(bytes32,uint32,address,uint256,uint256)'), 'LayerZero OFT'],
  [topic('OFTReceived(bytes32,uint32,address,uint256)'), 'LayerZero OFT'],
  [topic('V3FundsDeposited(address,address,uint256,uint256,uint256,uint32,uint32,uint32,uint32,address,address,address,bytes)'), 'Across'],
  [topic('FilledV3Relay(address,address,uint256,uint256,uint256,uint256,uint32,uint32,uint32,uint32,address,address,address,bytes,(address,bytes,uint256,uint8))'), 'Across'],
])

// Verified multi-chain protocol / router / lending / CEX address directory
const KNOWN_ADDRESSES = new Map([
  // Observed & verified from live feeds
  ['0x0729e2a4716d9f7dd17858d5d504426d228697f7', { name: 'Relay Router', protocol: 'Relay', role: 'router', solver: true }],
  ['0x836b336fca26913176efc45a5a6e5e72cd7bd13b', { name: 'PF Settlement Router', protocol: 'PF', role: 'router', solver: true }],
  ['0x12ff3eca831cc78c1c96729ce52e7a95f0ae1452', { name: 'Flap Dividend Distributor', protocol: 'Flap', role: 'claim' }],
  ['0x3e62e6b1d3f22408f24f052b5451cdaee061badc', { name: '0x BnbSettler', protocol: '0x', role: 'router' }],
  ['0x0000000000001ff3684f28c67538d4d072c22734', { name: '0x AllowanceHolder', protocol: '0x', role: 'router' }],
  ['0x28e2ea090877bf75740558f6bfb36a5ffee9e9df', { name: 'Uniswap V4 PoolManager', protocol: 'Uniswap V4', role: 'dex' }],
  ['0x000000000022d473030f116ddee9f6b43ac78ba3', { name: 'Uniswap Permit2', protocol: 'Permit2', role: 'router' }],
  // Relay Depository / Solver contracts
  ['0xf70da97812cb96acdf810712aa562db8dfa3dbef', { name: 'Relay Solver', protocol: 'Relay', role: 'router', solver: true }],
  ['0xa5f565650890fba1824ee0f21ebbbf660a179934', { name: 'Relay Depository', protocol: 'Relay', role: 'bridge', solver: true }],
  // Uniswap
  ['0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad', { name: 'Uniswap Universal Router', protocol: 'Uniswap', role: 'router' }],
  ['0x66a9893cc07d91d95644aedd05d03f95e1dba8af', { name: 'Uniswap Universal Router V4', protocol: 'Uniswap V4', role: 'router' }],
  ['0x6ff5693b99212da76ad316178a184ab56d299b43', { name: 'Uniswap Universal Router', protocol: 'Uniswap', role: 'router' }],
  ['0xef1c6e67703c7bd7107eed8303fbe6ec2554bf6b', { name: 'Uniswap Universal Router', protocol: 'Uniswap', role: 'router' }],
  ['0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45', { name: 'Uniswap SwapRouter02', protocol: 'Uniswap', role: 'router' }],
  ['0xe592427a0aece92de3edee1f18e0157c05861564', { name: 'Uniswap V3 Router', protocol: 'Uniswap V3', role: 'router' }],
  ['0x7a250d5630b4cf539739df2c5dacb4c659f2488d', { name: 'Uniswap V2 Router', protocol: 'Uniswap V2', role: 'router' }],
  ['0x000000000004444c5dc75cb358380d2e3de08a90', { name: 'Uniswap V4 PoolManager', protocol: 'Uniswap V4', role: 'dex' }],
  ['0x498581ff718922c3f8e6a244956af099b2652b2b', { name: 'Uniswap V4 PoolManager', protocol: 'Uniswap V4', role: 'dex' }],
  ['0x360e68faccca8ca495c1b759fd9eee466db9fb32', { name: 'Uniswap V4 PoolManager', protocol: 'Uniswap V4', role: 'dex' }],
  // PancakeSwap
  ['0x13f4ea83d0bd40e75c8222255bc855a974568dd4', { name: 'PancakeSwap SmartRouter', protocol: 'PancakeSwap', role: 'router' }],
  ['0x10ed43c718714eb63d5aa57b78b54704e256024e', { name: 'PancakeSwap V2 Router', protocol: 'PancakeSwap', role: 'router' }],
  ['0x1b81d678ffb9c0263b24a97847620c99d213eb14', { name: 'PancakeSwap V3 Router', protocol: 'PancakeSwap', role: 'router' }],
  ['0xd9c500dff816a1da21a48a732d3498bf09dc9aeb', { name: 'PancakeSwap Universal Router', protocol: 'PancakeSwap', role: 'router' }],
  // Major Aggregators
  ['0x111111125421ca6dc452d289314280a0f8842a65', { name: '1inch Aggregation Router v6', protocol: '1inch', role: 'router' }],
  ['0x1111111254eeb25477b68fb85ed929f73a960582', { name: '1inch Aggregation Router v5', protocol: '1inch', role: 'router' }],
  ['0xdef1c0ded9bec7f1a1670819833240f027b25eff', { name: '0x Exchange Proxy', protocol: '0x', role: 'router' }],
  ['0x9008d19f58aabd9ed0d60971565aa8510560ab41', { name: 'CoW Protocol Settlement', protocol: 'CoW Swap', role: 'router', solver: true }],
  ['0x881d40237659c251811cec9c364ef91dc08d300c', { name: 'MetaMask Swap Router', protocol: 'MetaMask Swap', role: 'router' }],
  ['0x6131b5fae19ea4f9d964eac0408e4408b66337b5', { name: 'KyberSwap Router', protocol: 'KyberSwap', role: 'router' }],
  ['0xdef171fe48cf0115b1d80b88dc8eab59176fee57', { name: 'ParaSwap Augustus', protocol: 'ParaSwap', role: 'router' }],
  ['0x6a000f20005980200259b80c5102003040001068', { name: 'ParaSwap Augustus v6', protocol: 'ParaSwap', role: 'router' }],
  ['0x3b3ae790df4f312e745d270119c6052904fb6790', { name: 'OKX DEX Router', protocol: 'OKX DEX', role: 'router' }],
  ['0x70c628149f7109c2b21c6074e69a5c7a79658844', { name: 'OKX DEX Router', protocol: 'OKX DEX', role: 'router' }],
  ['0x5c952063c7fc8610ffdb798152d69f0b9550762b', { name: 'Four.meme TokenManager', protocol: 'Four.meme', role: 'dex' }],
  // Lending Protocols
  ['0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2', { name: 'Aave V3 Pool', protocol: 'Aave V3', role: 'lending' }],
  ['0x794a61358d6845594f94dc1db02a252b5b4814ad', { name: 'Aave V3 Pool', protocol: 'Aave V3', role: 'lending' }],
  ['0xa238dd80c259a72e81d7e4664a9801593f98d1c5', { name: 'Aave V3 Pool', protocol: 'Aave V3', role: 'lending' }],
  ['0x6807dc923806fe8fd134338eabca509979a7e0cb', { name: 'Aave V3 Pool', protocol: 'Aave V3', role: 'lending' }],
  ['0x7d2768de32b0b80b7a3454c06bdac94a69ddc7a9', { name: 'Aave V2 Pool', protocol: 'Aave V2', role: 'lending' }],
  ['0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb', { name: 'Morpho Blue', protocol: 'Morpho Blue', role: 'lending' }],
  ['0xc13e21b648a5ee794902342038ff3adab66be987', { name: 'SparkLend Pool', protocol: 'Spark', role: 'lending' }],
  ['0xc3d688b66703497daa19211eedff47f25384cdc3', { name: 'Compound V3 USDC', protocol: 'Compound V3', role: 'lending' }],
  ['0xfd36e2c2a6789db23113685031d7f16329158384', { name: 'Venus Comptroller', protocol: 'Venus', role: 'lending' }],
  // Staking & Bridges
  ['0xae7ab96520de3a18e5e111b5eaab095312d7fe84', { name: 'Lido stETH', protocol: 'Lido', role: 'staking' }],
  ['0x888888888889758f76e7103c6cbf23abbf58f946', { name: 'Pendle Router', protocol: 'Pendle', role: 'defi' }],
  ['0x5c7bcd6e7de5423a257d81b442095a1a6ced35c5', { name: 'Across SpokePool', protocol: 'Across', role: 'bridge', solver: true }],
  ['0x09aea4b2242abc8bb4bb78d537a67a245a7bec64', { name: 'Across SpokePool', protocol: 'Across', role: 'bridge', solver: true }],
  ['0xe35e9842fceaca96570b734083f4a58e8f7c5f2a', { name: 'Across SpokePool', protocol: 'Across', role: 'bridge', solver: true }],
  ['0x4e8e101924ede233c13e2d8622dc8aed2872d505', { name: 'Across SpokePool', protocol: 'Across', role: 'bridge', solver: true }],
  // Major CEX Hot Wallets (publicly labeled on Etherscan/BscScan)
  ['0x28c6c06298d514db089934071355e5743bf21d60', { name: 'Binance 14', protocol: 'Binance', role: 'cex' }],
  ['0x21a31ee1afc51d94c2efccaa2092ad1028285549', { name: 'Binance 15', protocol: 'Binance', role: 'cex' }],
  ['0xdfd5293d8e347dfe59e90efd55b2956a1343963d', { name: 'Binance 16', protocol: 'Binance', role: 'cex' }],
  ['0x8894e0a0c962cb723c1976a4421c95949be2d4e3', { name: 'Binance Hot Wallet 6', protocol: 'Binance', role: 'cex' }],
  ['0xe2fc31f816a9b94326492132018c3aecc4a93ae1', { name: 'Binance Hot Wallet 7', protocol: 'Binance', role: 'cex' }],
  ['0x6cc5f688a315f3dc28a7781717a9a798a59fda7b', { name: 'OKX', protocol: 'OKX', role: 'cex' }],
  ['0x98ec059dc3adfbdd63429454aeb0c990fba4a128', { name: 'Coinbase', protocol: 'Coinbase', role: 'cex' }],
  ['0x71660c4005ba85c37ccec55d0c4493e66fe775d3', { name: 'Coinbase', protocol: 'Coinbase', role: 'cex' }],
  ['0xf89d7b9c864f589bbf53a82105107622b35eaa40', { name: 'Bybit Hot Wallet', protocol: 'Bybit', role: 'cex' }],
  ['0x1ab4973a48dc892cd9971ece8e01dcc7688f8f23', { name: 'Bitget', protocol: 'Bitget', role: 'cex' }],
  ['0x0d0707963952f2fba59dd06f2b425ace40b492fe', { name: 'Gate.io', protocol: 'Gate.io', role: 'cex' }],
  ['0x73d8bd54f7cf5fab43fe4ef40a62d390644946db', { name: 'Binance Alpha / Aggregator', protocol: 'Binance', role: 'router' }],
])

export function addressInfo(addr) {
  return addr ? KNOWN_ADDRESSES.get(addr.toLowerCase()) || null : null
}

function parseUint(data) {
  if (!/^0x[0-9a-f]{64}$/i.test(data || '')) return 0n
  return BigInt(data)
}

/**
 * Analyze full receipt logs + tx metadata to determine:
 * - Semantic action override (borrow, repay, deposit, withdraw, stake, unstake, lp_add, lp_remove, claim, bridge, liquidate, wrap, unwrap)
 * - Protocol / venue name (e.g., Relay, PF, Uniswap V4, Aave V3, Flap 分红)
 * - Counterparty label (e.g., Relay Router, PF 结算路由, Flap 分红合约)
 * - Reconstructed counter-leg when a DEX swap settles via an intermediary router/solver/internal-native payout
 */
export function analyzeReceipt(chain, address, tx, rc, existingLegs, peer, quotes) {
  const logs = (rc?.logs || []).filter((l) => !l.removed && l.topics?.length)
  const wLower = address.toLowerCase()
  const pLower = (peer || '').toLowerCase()
  const txFrom = (tx?.from || '').toLowerCase()
  const toLower = (tx?.to || '').toLowerCase()
  const wrapped = WRAPPED_NATIVE[chain]

  const peerInfo = addressInfo(pLower)
  const toInfo = addressInfo(toLower)
  const fromInfo = addressInfo(txFrom)
  const hasOutflow = existingLegs.some((l) => l.raw < 0n)
  const isSelfInitiated = !tx || txFrom === wLower || toLower === wLower
  const isSolverSettlement = Boolean(peerInfo?.solver || toInfo?.solver || fromInfo?.solver)
  const passiveThirdPartyInflow = !hasOutflow && !isSelfInitiated

  const transfers = logs
    .filter((l) => l.topics.length === 3 && l.topics[0].toLowerCase() === TRANSFER_TOPIC && /^0x[0-9a-f]{64}$/i.test(l.data))
    .map((l, idx) => ({
      idx,
      token: l.address.toLowerCase(),
      from: addrFromTopic(l.topics[1]),
      to: addrFromTopic(l.topics[2]),
      val: BigInt(l.data),
    }))
    .filter((t) => t.val > 0n)

  // Detect third-party buy-and-airdrop spray: sender distributes same token to >= 3 recipients in one tx
  const isMassAirdrop =
    passiveThirdPartyInflow &&
    existingLegs.length === 1 &&
    Boolean(pLower) &&
    new Set(
      transfers
        .filter((t) => t.token === existingLegs[0].id.toLowerCase() && t.from === pLower)
        .map((t) => t.to),
    ).size >= 3

  // A pure passive inflow initiated by a third party is only a swap/buy if settled by a verified solver/intent router
  // (e.g. Relay Router / CoW Settlement) and NOT a batch airdrop spray.
  const canInferPassiveSwap = !passiveThirdPartyInflow || (isSolverSettlement && !isMassAirdrop)

  let hasSwap = false
  let swapProtocol = ''
  let hasBorrow = '', hasRepay = '', hasLiquidate = '', hasDeposit = '', hasWithdraw = ''
  let hasStake = '', hasUnstake = '', hasLpAdd = '', hasLpRemove = '', hasClaim = '', hasBridge = ''
  let hasSync = false, hasV2Mint = false, hasV2Burn = false
  let wethDeposit = 0n, wethWithdrawal = 0n
  let knownProtocol = ''
  let routerProtocol = ''

  if (peerInfo?.protocol) routerProtocol = peerInfo.protocol
  else if (toInfo?.protocol && !passiveThirdPartyInflow) routerProtocol = toInfo.protocol

  const logMentionsWallet = (l, emitter) =>
    l.topics.some((t) => addrFromTopic(t) === wLower) ||
    (l.data || '').toLowerCase().includes(wLower.slice(2)) ||
    emitter === pLower

  for (const l of logs) {
    const t0 = l.topics[0].toLowerCase()
    const emitter = (l.address || '').toLowerCase()
    const eInfo = addressInfo(emitter)
    if (eInfo?.protocol && !knownProtocol && (!passiveThirdPartyInflow || logMentionsWallet(l, emitter)))
      knownProtocol = eInfo.protocol

    if (SWAP_TOPICS.has(t0) && canInferPassiveSwap) {
      hasSwap = true
      if (!swapProtocol || SWAP_TOPICS.get(t0) === 'PF') swapProtocol = SWAP_TOPICS.get(t0)
    }
    const walletTargeted = !passiveThirdPartyInflow || logMentionsWallet(l, emitter)
    if (BORROW_TOPICS.has(t0) && !hasBorrow && walletTargeted) hasBorrow = BORROW_TOPICS.get(t0)
    if (REPAY_TOPICS.has(t0) && !hasRepay && walletTargeted) hasRepay = REPAY_TOPICS.get(t0)
    if (LIQUIDATE_TOPICS.has(t0) && !hasLiquidate && walletTargeted) hasLiquidate = LIQUIDATE_TOPICS.get(t0)
    if (DEPOSIT_TOPICS.has(t0) && !hasDeposit && walletTargeted) hasDeposit = DEPOSIT_TOPICS.get(t0)
    if (WITHDRAW_TOPICS.has(t0) && !hasWithdraw && walletTargeted) hasWithdraw = WITHDRAW_TOPICS.get(t0)
    if (STAKE_TOPICS.has(t0) && !hasStake && walletTargeted) hasStake = STAKE_TOPICS.get(t0)
    if (UNSTAKE_TOPICS.has(t0) && !hasUnstake && walletTargeted) hasUnstake = UNSTAKE_TOPICS.get(t0)
    if (LP_ADD_TOPICS.has(t0) && !hasLpAdd && walletTargeted) hasLpAdd = LP_ADD_TOPICS.get(t0)
    if (LP_REMOVE_TOPICS.has(t0) && !hasLpRemove && walletTargeted) hasLpRemove = LP_REMOVE_TOPICS.get(t0)
    if (CLAIM_TOPICS.has(t0) && !hasClaim) {
      // Ensure claim relates to this wallet when indexed/encoded or single-recipient claim
      const claimHit =
        logMentionsWallet(l, emitter) ||
        toLower === wLower ||
        txFrom === wLower
      if (claimHit) hasClaim = CLAIM_TOPICS.get(t0)
    }
    if (BRIDGE_TOPICS.has(t0) && !hasBridge && (walletTargeted || isSolverSettlement))
      hasBridge = BRIDGE_TOPICS.get(t0)
    if (t0 === V2_SYNC && !passiveThirdPartyInflow) hasSync = true
    if (t0 === V2_MINT && !passiveThirdPartyInflow) hasV2Mint = true
    if (t0 === V2_BURN && !passiveThirdPartyInflow) hasV2Burn = true
    if (wrapped && emitter === wrapped) {
      if (t0 === WETH_DEPOSIT) wethDeposit += parseUint(l.data)
      if (t0 === WETH_WITHDRAWAL) wethWithdrawal += parseUint(l.data)
    }
  }

  if (hasSync && hasV2Mint && !hasLpAdd) hasLpAdd = 'DEX V2'
  if (hasSync && hasV2Burn && !hasLpRemove) hasLpRemove = 'DEX V2'

  // Reconstruct missing swap counter-leg for single-sided wallet movement when DEX Swap occurred
  let counterLeg = null
  if (hasSwap && canInferPassiveSwap && existingLegs.length === 1) {
    const leg0 = existingLegs[0]
    const isOut = leg0.raw < 0n
    const token0 = leg0.id.toLowerCase()

    if (isOut) {
      // Wallet sent token0 -> router/peer; look for payout arriving back at peer (settlement swap) or WETH/WBNB unwrap
      const candidates = pLower
        ? transfers.filter((t) => t.to === pLower && t.from !== wLower && t.from !== pLower && t.token !== token0)
        : []
      const quoteHit = [...candidates].reverse().find((t) => quotes.has(chain + ':' + t.token))
      const pick = quoteHit || candidates.at(-1)
      if (pick) {
        counterLeg = { id: pick.token, raw: pick.val, inferred: true }
      } else if (wethWithdrawal > 0n && wethWithdrawal > wethDeposit && token0 !== 'native') {
        // Sold ERC-20 for native ETH/BNB via router internal call
        counterLeg = { id: 'native', raw: wethWithdrawal - wethDeposit, inferred: true }
      }
    } else {
      // Wallet received token0 <- router/solver (e.g. RelayRouter cross-chain buy); look for input token sent INTO peer
      const candidates = pLower
        ? transfers.filter((t) => t.to === pLower && t.from !== wLower && t.from !== pLower && t.token !== token0)
        : []
      const quoteHit = candidates.find((t) => quotes.has(chain + ':' + t.token))
      const pick = quoteHit || candidates[0]
      if (pick) {
        counterLeg = { id: pick.token, raw: -pick.val, inferred: true }
      } else if (isSelfInitiated && wethDeposit > 0n && wethDeposit > wethWithdrawal && token0 !== 'native') {
        counterLeg = { id: 'native', raw: -(wethDeposit - wethWithdrawal), inferred: true }
      }
    }
  }

  // Determine semantic kind override (ordered by specificity)
  let kindOverride = null
  let protocol = routerProtocol || knownProtocol || swapProtocol || ''
  let note = ''

  if (hasLiquidate) {
    kindOverride = 'liquidate'
    protocol = routerProtocol || hasLiquidate
  } else if (hasBorrow) {
    kindOverride = 'borrow'
    protocol = routerProtocol || hasBorrow
  } else if (hasRepay) {
    kindOverride = 'repay'
    protocol = routerProtocol || hasRepay
  } else if (hasSwap) {
    // Swap takes precedence over generic deposit/withdraw/bridge when DEX Swap executed
    protocol = routerProtocol || (swapProtocol === 'PF' ? 'PF' : swapProtocol || knownProtocol)
    if (existingLegs.length === 1 && !counterLeg) {
      // Even if counter-leg couldn't be recovered, it is still a DEX swap (sell if outflow, buy if inflow)
      kindOverride = existingLegs[0].raw < 0n ? 'sell' : 'buy'
    }
  } else if (hasLpAdd) {
    kindOverride = 'lp_add'
    protocol = routerProtocol || hasLpAdd
  } else if (hasLpRemove) {
    kindOverride = 'lp_remove'
    protocol = routerProtocol || hasLpRemove
  } else if (hasClaim) {
    kindOverride = 'claim'
    protocol = hasClaim
  } else if (hasStake) {
    kindOverride = 'stake'
    protocol = routerProtocol || hasStake
  } else if (hasUnstake) {
    kindOverride = 'unstake'
    protocol = routerProtocol || hasUnstake
  } else if (hasDeposit && existingLegs.some((l) => l.raw < 0n)) {
    kindOverride = 'deposit'
    protocol = routerProtocol || hasDeposit
  } else if (hasWithdraw && existingLegs.some((l) => l.raw > 0n)) {
    kindOverride = 'withdraw'
    protocol = routerProtocol || hasWithdraw
  } else if (hasBridge) {
    kindOverride = 'bridge'
    protocol = routerProtocol || hasBridge
  } else if (
    wrapped &&
    existingLegs.length === 2 &&
    existingLegs.some((l) => l.id === 'native') &&
    existingLegs.some((l) => l.id.toLowerCase() === wrapped)
  ) {
    const nat = existingLegs.find((l) => l.id === 'native')
    kindOverride = nat.raw < 0n ? 'wrap' : 'unwrap'
    protocol = chain === 'bsc' ? 'WBNB' : 'WETH'
  }

  // Add helpful protocol context when peer is a known CEX or protocol
  const peerLabel = peerInfo?.name || ''
  if (!protocol && peerInfo?.protocol) protocol = peerInfo.protocol
  if (counterLeg && protocol) note = `Settled via ${protocol}`

  return { kindOverride, protocol, peerLabel, counterLeg, note }
}
