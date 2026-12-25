# opencielo 0.6.0 · 先验证网页实时订阅

## Windows 本机配置

1. 在 Alchemy 应用中允许 Ethereum、BNB Smart Chain、Base 和 Arbitrum One 的主网访问，准备该应用的普通 API Key。Solana 用 Helius 项目的 API Key。优先使用独立的免费项目，检查付费套餐、超量收费和自动充值设置。
2. 在实际运行的项目目录双击 **Setup-opencielo.cmd**。只问 ALCHEMY_API_KEY、HELIUS_API_KEY 两项。可粘贴密钥本身，也可粘贴对应服务商的官方主网 HTTPS 或 WSS 节点地址。向导只从识别出的地址中提取密钥。输入显示星号，直接回车保留原值或跳过。单个减号用于清除该项。两项均通过格式检查后才会更新文件。不要输入钱包私钥、助记词或管理员凭据。
3. 如果服务尚未启动，双击 **Start-opencielo.cmd**。Windows 桌面启动器或 npm start 会在加密文件更新后自动重载。刷新 [本机网页](http://127.0.0.1:4317/) 即可。直接运行 server.js 或修改 .env 需要手动重启。不要同时开两个实例。
4. 双击 **Check-opencielo.cmd** 仅向已配置的 RPC 读取链 ID 和 Solana slot，不上传名单或发送消息。网页右上角「采集状态」显示订阅和补扫状态。WS 的分子为已确认的过滤器数，分母为应建立的过滤器数。没有启用的对应链钱包时不会建立订阅。
5. 建议用一笔自然发生的入账核对区块浏览器中的交易哈希、方向和金额。点开详情可查看首次入库时间，确认后快讯标识会消失，保留首次来源。先观察一整天的漏报、重复和延迟再启用其他渠道。本机休眠和关机时服务会暂停。第一阶段无需配置 Telegram、域名、Webhook 或 VPS。
6. 长列表阅读时页面自动暂停，点击「动态已更新」回到最新一页。断线重连与每 5 秒的版本核对会补取当前筛选的最新 60 条，可点「加载更多」继续查历史。
**密钥边界** 配置向导使用 [Windows DPAPI](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/convertfrom-securestring) 在项目目录生成 .opencielo.dpapi。临时文件同样只含密文。不要把这些文件、.env、CSV、数据库、日志或备份发给别人。当前 Windows 账户下的程序仍有可能解密凭据。启动器先读取已有非空环境变量和 .env，再使用本机加密配置补空。避免在多处重复设置。操作后清空敏感剪贴板内容，不要把终端截图、密钥发到聊天。密钥若泄露，到对应服务撤销并更换。

## 默认链路和覆盖范围

| 网络 | 实时路径 | 断线和补充 |
| --- | --- | --- |
| Ethereum、Arbitrum | [Alchemy 日志订阅](https://www.alchemy.com/docs/reference/logs) 监听 ERC-20 的 Transfer 与 Approval，另用 [minedTransactions](https://www.alchemy.com/docs/reference/alchemy-minedtransactions) 监听直接交互 | 默认保留独立区块扫描 |
| BSC、Base | Alchemy 日志订阅监听 ERC-20 的 Transfer 与 Approval | 独立原生币转账通过区块扫描，或改用下文签名回调 |
| Solana | [Helius 标准 WebSocket](https://www.helius.dev/docs/rpc/websocket) 日志订阅，confirmed 后按需读取交易 | 按钱包轮流补扫。只出现关联代币账户、没有直接提及钱包地址的交易可能遗漏。索引补扫默认关闭 |

- 本机普通模式建立出站连接，无需域名、端口映射和 Webhook 管理令牌。服务商会收到相应链的启用钱包地址。修改名单后 WS 自动重新订阅。每 100 个 EVM 地址一组，Helius 每连接最多分配 500 个地址。高峰可能触发限流，详见 [Helius 限额](https://www.helius.dev/docs/billing/rate-limits)。
- 订阅通知只提供候选交易，按哈希取回执、交易和区块，在本机对账和解码。网页与 TG 使用同一 SQLite 记录，按链、钱包和交易哈希去重。多个规则命中也只创建一个待发送任务。多个已追踪钱包参与同一交易时，各钱包可分别收到提醒。首次入块标记为“入块快讯”，补扫确认后网页会去掉标记。遇到移除通知或补扫中发现孤块时清理未确认事件。已发往群里的消息不会撤回。网络超时、重组或进程中断仍可能造成重复群消息。
- 授权与撤销仅覆盖直接调用 ERC-20 approve 并产生日志的交易，详见 [解析范围](README.md#交易和估值)。仅靠 Address Activity 回调无法保证收到授权，请保留独立扫描或使用默认 WebSocket。NFT、合约内部原生币转账不在覆盖范围。网页可在金额筛选中单独保留缺价交易与授权。密集提醒会在 TG 队列排队。服务监控的是已入块事件，不跟踪内存池。
- 未填 Alchemy 时保持原有 EVM 扫描。HELIUS_API_KEY 存在时优先于 SOL_RPC、SOL_WS。未配置 Helius 时保留原来的 Solana 连接。没有填入的服务不会自动申请付费账号。

## 免费额度保护

- Alchemy 每日默认估算预算 750,000 CU，Helius 24,000 credits。31 天对应 2,325 万 CU 和 74.4 万 credits。四条 EVM 共享 Alchemy 预算。UTC 0 点重置，本地 SQLite 保存，重启不会把计数清零。可在 .env 调低 ALCHEMY_DAILY_CU、HELIUS_DAILY_CREDITS。
- 计数为本地估算。包括订阅消息、心跳和命中后的主要请求，普通 Alchemy 查询按每次 40 CU 预留，WebSocket 数据按收到的字节估算。Helius 逐条向上取整，可能提前暂停。其他应用、CLI 验证、未被接收的消息、额外认证、回调重试及供应商计量差异不会完全体现在这里。达到预算后停止该服务订阅与详情查询。Webhook 来源仍可能产生费用，必要时在 Alchemy 后台暂停。以服务商账单和账号侧限制为准。[Alchemy 定价](https://www.alchemy.com/pricing) · [Alchemy 推送计量](https://support.alchemy.com/articles/1890990699-how-are-webhooks-priced) · [Helius 定价](https://www.helius.dev/pricing) · [Helius 计量](https://www.helius.dev/docs/billing/credits)
- Helius 普通补扫按每个地址每轮一页估算，目标周期为 300 秒与地址数乘 7 秒中的较大值。100 个地址约 700 秒，1,000 个约 7,000 秒。在线推送独立运行。若 SOL_REPAIR_SECONDS 明确指定则覆盖此策略。大量历史、多页补扫与活跃钱包会更快消耗额度。
- 默认 ALCHEMY_REPAIR=1 保留原有四链扫描，**仍需区块流量**。不要在 ETH_RPC、BSC_RPC、BASE_RPC、ARB_RPC 重复填订阅密钥链接。留空走原有公共节点，若自行填写其他付费节点，独立扫描用量由该服务商计费。公共节点过载仍可能延迟。切换 ALCHEMY_REPAIR=0 可关闭所有 EVM 扫描，代价是失去断线补偿、补扫确认及 BSC/Base 纯原生币 WS 覆盖，新的 EVM 动态会保留快讯标记。

## 后续可选功能（网页验证阶段跳过）

Windows 群通知配置另行运行 npm run keys:setup -- --telegram，通过 npm run tg:check 本机核对群名。网页订阅向导不会要求机器人凭据。

### 可选 VPS 地址回调

使用 [VPS 部署指南](DEPLOY.md) 让电脑关机后网页和群提醒继续工作。Windows 加密文件不要迁移到服务器。把密钥直接放在服务器私有 .env 或由主机的密钥管理器注入。修改后执行 docker compose up -d --build --wait。默认出站订阅已经可以在 VPS 上运行。

若 BSC、Base 的独立原生币也要求推送，或希望使用 [Alchemy Address Activity](https://www.alchemy.com/docs/reference/address-activity-webhook)，每条链可单独替换其 WS。只公开需要的 HTTPS POST 路径，保留原始请求正文和 X-Alchemy-Signature 请求头。不要将后台和 /api 暴露到公网。在 Alchemy 后台创建对应主网 Webhook 并添加启用地址，以下路径放在自己的域名后面。

| 路径 | 服务器端的独立签名密钥 |
| --- | --- |
| /hooks/alchemy/eth | ALCHEMY_SIGNING_ETH |
| /hooks/alchemy/bsc | ALCHEMY_SIGNING_BSC |
| /hooks/alchemy/base | ALCHEMY_SIGNING_BASE |
| /hooks/alchemy/arb | ALCHEMY_SIGNING_ARB |

保持 ALCHEMY_API_KEY 用于获取回执。每个 Webhook 的 Signing Key 与普通 API Key 不同。Windows 可运行 npm run keys:setup -- --hooks 输入签名密钥。按[官方签名说明](https://support.alchemy.com/articles/1337366997-what-is-alchemy-signature-and-where-to-find-the-auth-token)校验原文。签名无效返回 401，密钥或路径未配置返回 404，队列或预算受限可返回 503。签名有效的主网 ADDRESS_ACTIVITY 请求会提取本地启用地址的交易哈希，写入持久化队列再返回成功。回调模式需在 Alchemy 同步维护地址名单。不要把签名密钥放进 URL。


