# opencielo · 自托管多链钱包监控台

一个轻量、零运行时依赖的自托管 Cielo 风格链上钱包实时监控系统：单个 Node.js 进程 + 本地 SQLite，原生 JS / CSS / SVG / SSE 构建，无需编译，MIT 许可。独立实现，不依赖 Cielo 账户、API 或代码。

### 核心特性

- **7 条主流链实时覆盖**：Ethereum、BSC、Base、Arbitrum One、**HyperEVM**（ChainID `999`）、**Robinhood Chain**（ChainID `4663`）与 Solana；支持免费公共 RPC 与 Alchemy / Helius 混合订阅加速。
- **单地址自定义监控链**：每个 EVM 地址默认监控全部已启用链，也支持单个或批量定制仅监控指定网络。
- **深度交易行为解析与协议标签**：
  - **EVM**：完整解析收据日志与路由结算路径，精准识别买入 / 卖出 / 兑换 / 借款 / 还款 / 存入 / 提取 / 质押 / 解押 / 加池 / 撤池 / 分红领奖 / 跨链 / 清算 / 包装解包 / 授权撤销，内置主流 DEX、聚合器、借贷与交易所标签库。
  - **Solana**：内置 30+ 主流协议识别（Jupiter、OKX DEX、Pump.fun、PumpSwap、Raydium、Orca、Meteora、Kamino、marginfi、Save、Drift、Marinade、Jito、deBridge、Wormhole、CCTP 等）与日志语义分类。
- **防仿冒代币图标 + 垃圾/粉尘自动屏蔽**：严格按「链 + 合约地址」校验官方代币图标，绝不按名称套用；自动标记疑似仿冒合约，默认折叠仿冒币、`< $1` 粉尘转账与无流动性的垃圾空投，且响铃提醒与当前筛选条件联动不误响。
- **交易信号与高效盯盘界面**：
  - 自动采集并展示代币 **市值（MC）** 与 **币龄（Token Age）**；
  - 支持 **🚀 首买（新开仓）** 与 **🔥 多钱包共振（24h 内 ≥ 2 个关注钱包买入同币）** 标记与一键筛选；
  - 支持 **多选交易类型**、金额上下限、MC/币龄筛选、筛选状态自动持久化、**Classic / Lite** 视图密度切换、**GMGN / DexScreener** 一键直达与浏览器双音提示音。

**本机订阅配置** 请先看 [Alchemy + Helius 本机配置及用量保护](SUBSCRIPTIONS.md)。Windows 双击 `Setup-opencielo.cmd` 隐藏输入节点密钥，再用 `Check-opencielo.cmd` 只读检查，通过 `Start-opencielo.cmd` 启动会自动重载加密配置。

**电脑关机后继续监控** 请看 [Cloudflare 群提醒与 VPS 完整版部署指南](DEPLOY.md)。支持 EVM 节点切换、限流冷却和断点补扫；`gce/` 目录同时提供基于 Nginx + 邮箱一次性链接白名单网关的云端团队部署模板。

## 1. 启动

网页支持 **Classic / Lite** 视图密度与深浅色主题切换（默认深色）。每个钱包的交易归在一起，按当前已加载记录中该钱包最新活动排序。筛选与视图偏好自动保存在浏览器中。用 Ctrl+K 或 ⌘K 搜索。桌面端在顶部查看网络状态，移动端从菜单进入。HTTP 请求次数按进程累计，含重试，未包含 WebSocket 消息和外部估价。

选节点前请看 [实时监控成本与延迟估算](HOSTING.md)。

需要 [Node.js 24 或更高版本](https://nodejs.org/)。在 Windows 解压后双击 **Start-opencielo.cmd**，保留终端窗口。也可以在项目目录运行下面的命令。

```sh
npm start
```

打开 [http://127.0.0.1:4317](http://127.0.0.1:4317)。Node 24 可能提示内置 SQLite 仍为实验性功能。首次只在浏览器里显示示例，点击“退出示例”或添加钱包即可切换。只有启用的钱包才会启动相应链的采集。关闭网页不影响采集，关闭进程会停止服务。Ctrl+C 停止。

## 2. 从 Cielo 迁移

1. 打开 **钱包管理 → 批量导入**，粘贴文本或选择 UTF-8 CSV。兼容 [Cielo 的两列格式](https://docs.cielo.finance/wallet-tracking/my-wallets/bulk-import)。第一列是公开地址，名称和分组可选。没有私钥或助记词输入步骤。
2. 地址可单独一行，也支持 `address,label,group` 或 Cielo 的 `Wallet,Label,List name,Alerts` 表头。第四列提醒设置不会导入。含逗号的名称用双引号包住，字段内的双引号写两次。每条记录占一行。一次最多 2,000 行。重名钱包以地址区分，重复地址保留已有配置。EVM 地址转小写，Solana 保留大小写。请使用完整地址，不解析 ENS 或 .sol 域名。导入前核对新增和重复数量，遇到不支持的链或无效行，可修正原文或明确勾选跳过问题行。修改文本或分组后需重新确认跳过。
3. 分组可以在导入时统一指定，或勾选一批钱包后修改。每个地址一个分组。导出默认包含全部钱包，已勾选时只导出选中项。删除会同时删除对应历史，暂停会保留历史，恢复时从恢复时间起采集。
4. 点击导航中的网络状态，确认相应网络已同步。首次启动从节点当前确认点开始，不拉取导入前的历史。钱包列表 24h 动态是本地过去 24 小时的记录数，包括采集时间不足一天的情况。每个地址在同一链同一笔交易只计一次。
5. 在 **实时动态** 按分组、类型、链、估值、名称、地址、交易哈希、代币符号或完整合约筛选。点行查看原始数量、合约、区块、哈希与浏览器链接。筛选收藏保存在当前浏览器。钱包、交易与提醒规则存于团队共享数据库。声音只在开启后的页面有效，暂停刷新和向下阅读不会停止服务器采集。

## 3. Telegram 提醒

配置后可用 `npm run tg:check` 只读核对机器人及目标群，`npm run tg:test` 会向配置的目标发送一条测试消息。`npm run backup` 会把一致性快照写到 private-backups/，其中包含私有钱包和历史，请单独保管。

将 `.env.example` 复制为 `.env`。在 Windows PowerShell 中可以运行 `Copy-Item .env.example .env`。已有配置时直接编辑，请勿覆盖。

- 通过 [@BotFather](https://t.me/BotFather) 创建机器人，加入目标群，赋予发言权限。将机器人令牌填入 `TG_BOT_TOKEN`，群 ID 填入 `TG_CHAT_ID`，保留可能存在的负号。重启服务。在“提醒规则”确认显示已配置。
- 若不知道群 ID，在群里发一条指向该机器人的命令，再在可信环境中查看 [getUpdates](https://core.telegram.org/bots/api#getupdates) 返回的 `message.chat.id`。已接入 webhook 的机器人请从已有系统获取，避免干扰其更新。
- 新建规则，可限定链、分组、钱包、类型、代币和最低美元估值。规则内条件同时满足才推送，规则间取并集。默认没有规则，不发送。金额门槛大于 0 时，未知估值不触发。优先按合约地址或 Mint 匹配，代币名称可伪造。
- 团队共用一个目标聊天。启用后，命中的名称、分组、地址、数量和交易链接会发送给 Telegram 及目标聊天。使用 [sendMessage](https://core.telegram.org/bots/api#sendmessage)。配置前的历史不会补发。多规则命中同一钱包动态只排一个任务，发送前复核规则。失败会重试，队列落盘，每次发送至少间隔约 3.1 秒，积压会延迟。网络超时或重组可能造成重复通知，已发消息不会撤回。

## 4. 团队内网部署

默认只监听本机，默认无密码。多人使用建议部署到一台常开主机。团队成员共享一个账号，拥有相同的编辑和删除权限。没有独立用户或审计日志。

1. 在 `.env` 设置至少 16 个字符的随机 `TEAM_PASSWORD`。用户名为 `team`。不要提交 .env、数据库、CSV 或机器人令牌。
2. 推荐继续监听 127.0.0.1，在内网通过 HTTPS 反向代理到 4317，保留认证头、关闭 SSE 缓冲、读取超时超过 30 秒。若代理改写 Host，传给本机进程的 Host 需为 `127.0.0.1:4317`。HTTP Basic 本身不加密，请勿把服务裸露在公网。通过加密专网直连可改 `HOST=0.0.0.0`，同时限制防火墙来源。非回环绑定强制检查密码长度。
3. Docker 可选。先配置 .env 及密码，再执行 `docker compose up -d --build`。默认映射到宿主机 127.0.0.1:4317，数据保存在命名卷 `opencielo_data`。用 `docker compose logs -f` 检查，`docker compose down` 停止。不要加 `-v`，以免删除数据卷。容器与直接启动的数据库默认分离。
4. 单实例运行。直接启动的数据在 `data/`，可用 `DATA_DIR` 指定私有目录。备份时先停止服务，复制整个数据目录和单独保管的配置。默认每小时清理超过 30 天的动态及关联队列，`KEEP_DAYS=0` 停止自动清理。钱包和规则独立保留。

## 5. 数据源、性能与覆盖边界

**公共 RPC 适合试用。** 接近 1,000 个钱包或长期运行，请使用有足够配额的自建或专用节点。批量日志与 Solana RPC 服务商可看到监控地址及请求，价格服务可看到代币标识。团队若有隐私要求，请配置自己的节点并按需关闭估值。`CHAINS=eth,bsc,base,arb,hyper,robin,sol` 可按需缩减。更换配置后需重启。

| 网络 | HTTP 配置 | 默认来源 | 确认策略 |
| --- | --- | --- | --- |
| Ethereum | ETH_RPC | PublicNode → dRPC | 落后链头 2 块 |
| BSC | BSC_RPC | PublicNode → BNB Chain | 5 块 |
| Base | BASE_RPC | PublicNode → Base | 4 块 |
| Arbitrum | ARB_RPC | Arbitrum → PublicNode | 10 块 |
| HyperEVM | HYPER_RPC | Hyperliquid → Hypurrscan → Stakely | 4 块 |
| Robinhood | ROBIN_RPC | Robinhood Chain Mainnet RPC | 10 块 |
| Solana | SOL_RPC、SOL_WS | 主网公共节点 | confirmed |

### EVM

- 公共模式读取区块头的 logsBloom，在本机按标准 Transfer 或 Approval 主题及补齐到 32 字节的地址筛选候选区块。候选块通过 eth_getBlockReceipts 检查完整回执、交易哈希和区块哈希。可能有误命中，最终按回执和交易输入确认。单独的原生币转账仍检查成功回执。无需把整批钱包交给公共日志接口。公共节点需要支持区块回执，繁忙时带宽开销可能较大。
- 自定义 EVM 节点可填写多个逗号分隔的 HTTPS 地址，例如 BSC_RPC=https://node-a.example,https://node-b.example。配置后不回退到公共服务，逐个核对链 ID。默认按两个地址主题批量调用 [eth_getLogs](https://ethereum.org/en/developers/docs/apis/json-rpc/)，每 1,000 个地址一个批次，必须支持跨区块和无合约过滤。可降低 TOPIC_BATCH 或改 EVM_MODE=local 使用本机匹配。BLOCK_PARALLEL 控制每链读块并发，默认 5，上限 10。
- 发生 HTTP 429 时优先遵从 Retry-After。节点明确报告额度耗尽时暂停使用该节点 15 分钟，其他故障按类型冷却。所有节点不可用时保留进度，不越过失败区块。状态显示的落后数相对最近查询的确认目标，受 RPC 更新速度影响。
- [js-sha3 0.9.3](https://github.com/emn178/js-sha3) 以 MIT 许可随附在 src/vendor，用于与标准以太坊日志过滤器和 Moralis 签名兼容。无需 npm install。
- 默认 `NATIVE=1` 逐块读取完整交易以覆盖独立原生币转账，快链流量较大。只关心代币时可设为 0，只加载 ERC-20 命中块的完整交易，可能错过仅有 ETH/BNB 的转账。默认在确认深度外另有轮询、RPC 及定价延迟。深度变量见 .env.example。
- 不含合约内部原生币转账、NFT 专用事件、没有标准日志的余额变化或失败交易。涉及内部 ETH/BNB 付款的卖出可能被识别成转出。数量用 BigInt 累计，缺 decimals 时保留 raw，不假定 18。元数据会短暂缓存。跨块分叉在检查点哈希不符时回退最多 32 块重扫，不保证深度重组恢复。
- 上次成功写入的区块和事件同事务提交。超时、限流会退避重试，依赖节点保留相应历史。断线过久可能需要历史节点。“已连接”只说明页面与服务相通，采集状态中显示各链实际情况。

### Solana

- [logsSubscribe](https://solana.com/docs/rpc/websocket/logssubscribe) 每个地址一个订阅，按每 100 个地址分连接。[getSignaturesForAddress](https://solana.com/docs/rpc/http/getsignaturesforaddress) 独立分页补扫，使用 [getTransaction](https://solana.com/docs/rpc/http/gettransaction) 解析余额差，按 owner 汇总 SPL 余额变化。SOL 只给费用支付方加回手续费，建户租金、销户退款等也可能影响方向。confirmed 交易仍有回滚可能，不自动处理 Solana 分叉。
- 公共模式只覆盖直接提及钱包地址的交易。仅提及关联代币账户的被动收款可能遗漏。需要更完整的 SPL 收款时，配置支持 [Helius getTransactionsForAddress](https://www.helius.dev/docs/rpc/gettransactionsforaddress) 的 `SOL_RPC`、匹配的 `SOL_WS`，再设置 `SOL_INDEXED=1`。补扫将使用 `tokenAccounts=balanceChanged`，会消耗服务商额度，默认关闭。该路径已模拟测试，未用付费账户实测。
- `SOL_RPS` 限制每秒 HTTP 请求，默认 2。`SOL_REPAIR_SECONDS` 是一轮补扫的目标间隔，默认普通模式 45 秒、索引模式 300 秒，实际还要加上网络和活动量。1,000 个 Solana 地址在 2 RPS 下光查一轮签名就至少 500 秒。实时路径靠 WebSocket。选节点时同时确认订阅上限、请求速率和历史保留。观察状态中的订阅比例、排队数和 HTTP 429。

### 交易和估值

Ethereum、BSC、Base 和 Arbitrum 支持钱包直接调用 [ERC-20 approve](https://eips.ethereum.org/EIPS/eip-20)。校验成功回执及 Approval 日志中的代币、所有者、授权对象和数量。主动设为 0 显示撤销授权，最大 uint256 标为无限额度。额度是当时设置的值。代扣用尽额度不计作撤销。未覆盖 Permit、Permit2、智能钱包批量调用、NFT 和 Solana 的授权。授权仅显示在网页，不参与美元估值和转账提醒。

各钱包的授权和资产变动按链、钱包、交易哈希分别去重。资产变动按合约或 Mint 合并净变动。同一笔交易涉及两个监控钱包时会有两条视角。单一净变化标为转入或转出。两项相反方向变化时，以原生币和 `src/events.js` 中列出的常用报价资产判断买卖，否则标为兑换，其余列为多资产。这里的买卖是流向推断，无法验证路由协议或排除加减流动性、跨链、空投及伪造日志。不要仅凭符号和图标判断代币身份。

网页先记录并推送交易，SQLite 后台队列独立查价。每批最多 15 条，按链和代币地址合并请求。服务重启后继续处理未完成的查价。详情显示报价源和时间，DEX 报价还提供池地址、交易所和流动性。金额按资产单边净变动计算，优先采用报价资产，不把两边相加，也不假定稳定币恒为 1 美元。

1. [DefiLlama](https://github.com/DefiLlama/api-docs/blob/main/llms-free.txt) 按链和合约地址批量查询，原生币使用 CoinGecko 标识。正常报价缓存 60 秒。排除早于交易 30 分钟、晚于交易 60 秒、置信度低于 0.6 的报价。
2. [DexScreener](https://docs.dexscreener.com/api/reference) 按链和合约补价，每批最多 30 个地址。再缺价时查询 [GeckoTerminal](https://api.geckoterminal.com/api/v2/networks) 的代币池。服务端限流并缓存池报价约 10 秒，遇到限流或超时会退避。新交易仍缺价时，在时间窗内最多再试两次，间隔约 12 秒和 24 秒。各接口可能随时更改限额和可用性。
3. 只使用同链、基础代币合约匹配、报价币为已知合约、流动性至少 $1,000 且近一小时有成交额的池。优先选择流动性最高的池，若同源候选池中流动性至少为首池四分之一的池与首池报价相差超过 20%，拒绝该冲突报价。低于 $10,000 或估值超过池流动性 5% 时显示风险提示。这些是经验阈值。池报价时间表示抓取时间，不能验证最后成交时间。只在交易前 30 秒到交易后 60 秒内使用该快照，不用于旧交易回填。
4. 缺少有效报价、精度未知或多资产记录保留原始数量。估值不含滑点和税费，也不能确认代币可出售。授权不查价。服务端仅将代币标识发给价格源。`PRICES=0` 关闭所有外部估值，`DEX_PRICES=0` 仅用 DefiLlama，`GECKO_PRICES=0` 关闭最后一级。设置在本机服务重启后生效。

点「金额 · USD」设置最低金额。筛选在服务器分页前按未舍入数值比较，等于门槛时保留。设置正数后默认排除缺价交易，保留授权与撤销，两者可独立调整。新币监控建议勾选「保留暂无估值的交易」，这样待估值交易会立即可见，补价后再按金额重新筛选。清空金额或选「不限」取消门槛。「保存筛选」可将当前条件存到本机浏览器。

## 6. 开发与验证

```sh
npm test
npm run bench
npm run smoke
```

- `test` 在本机模拟 RPC、Telegram 和临时数据库，不发送真实消息。集成测试验证登录、写入保护、SSE 及重启恢复。
- `bench` 在内存中写入 1,000 个测试钱包和 50,000 条模拟动态，测量每页 60 条的查询耗时。结果不含网络、浏览器或磁盘持久化。
- `smoke` 会调用公共主网与取价接口，从近期公开交易选择样本，只读，不写团队数据库。单链可运行 `node scripts/smoke.js base`。若随机区块没有合适的净变化、节点超时或限流，可换时间再试。脚本会打印样本的高度、交易哈希和数量供核对。

实现入口为 `src/server.js`。采集器在 `src/evm.js` 和 `src/sol.js`，交易归并在 `src/events.js`，估值在 `src/prices.js`，存储和队列在 `src/db.js`，推送在 `src/telegram.js`，前端在 `web/`。钱包管理和动态设计参考 [Cielo Tracking](https://docs.cielo.finance/wallet-tracking/my-wallets) 与 [Feed](https://docs.cielo.finance/wallet-tracking/feed)。不包含跟单、下单、托管、钱包发现或收益分析。

