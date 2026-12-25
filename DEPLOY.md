# opencielo · 电脑关机后如何接收团队群提醒

**0.4 版本** 同时需要网页和群消息时选下方第三节 VPS，额外按 [订阅配置](SUBSCRIPTIONS.md) 设置 ALCHEMY_API_KEY 和 HELIUS_API_KEY。本机优先用加密向导，跳过下方手填 .env 的步骤。不要上传 .opencielo.dpapi 或同名前缀的临时文件。

先决定是否需要全天打开网页。两条路线任选一条，避免两个实例向同一群重复推送。

| 路线 | 电脑关机后 | 数据保存位置 | 需要准备 |
|---|---|---|---|
| Cloudflare Workers + Moralis Streams | 新交易通过 Webhook 推送到 Telegram，不提供云端网页或本机历史同步 | Worker 私有配置及 Durable Object 投递队列 | Cloudflare 账号、Moralis Streams、群机器人 |
| Linux VPS + Docker Compose | 网页、五链采集、历史、Telegram 全部运行 | 自己的服务器及 Docker 命名卷 | 常开服务器、Docker Compose、可用 RPC、群机器人 |
| 本机启动 | 关机期间暂停，重启后按节点历史能力补扫 | 本机 data 目录 | Node.js 24+ |

**建议** 如果当前主要关注少量钱包且希望收到群消息，可以先试 Cloudflare 路线。只接受确认事件，延迟受服务商确认策略影响。需要在网页里随时改名单、同时追求较低延迟和完整历史时，选 VPS。

GitHub 适合保存和发布干净源码。[Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 只提供静态网站。[托管 Actions](https://docs.github.com/en/actions/reference/limits) 单任务最多 6 小时，[定时工作流](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) 最短间隔 5 分钟。请勿上传 data、private-backups、cloudflare/private、.env、.dev.vars 或钱包 CSV。发布前应重新检查待提交文件。

## 一、准备团队群机器人

1. 在 Telegram 的 [@BotFather](https://t.me/BotFather) 中新建一个专用机器人，加进目标群，允许发言。无需给机器人管理员权限。不要把 Bot Token、Streams Secret、RPC 密钥或团队密码贴进聊天。
2. 在 opencielo 目录用 Windows PowerShell 执行以下命令。已有 .env 时保留原文件。

```powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

3. 在本地 .env 填写 `TG_BOT_TOKEN`，暂时留空 `TG_CHAT_ID`。在目标群发送 `/start@机器人用户名`，然后执行 `npm run tg:check`。脚本只打印机器人名称和可见群的名称、ID，不打印聊天内容，不改动 webhook。若已有 webhook 或更新已被其他程序取走，请在原机器人系统查询群 ID。
4. 在 .env 填入带负号的 `TG_CHAT_ID`，再执行 `npm run tg:check`，确认返回的群名。只有确认目标后才使用 `npm run tg:test`，它会发一条不含钱包信息的测试消息。不要把本机令牌放到公开前端。
5. 在本地网页的“提醒规则”中新建并启用规则。建议先限制一个钱包，不设金额门槛。确认收到新交易后再扩展。金额门槛会排除缺价交易。规则都未启用时没有交易推送。
6. 若只打算用 Cloudflare 推送，完成检查后从本机服务的 .env 移除 TG_BOT_TOKEN、TG_CHAT_ID，避免本地重启后也推送。请通过密码管理器保管密钥。VPS 方案把令牌和群 ID 填到 VPS 的 .env。

机器人通过 [Telegram Bot API](https://core.telegram.org/bots/api#sendmessage) 向一个团队群发送匹配事件，包含地址、名称、分组、交易数量、参考金额和浏览器链接。团队成员可见这些信息。

## 二、Cloudflare 无 VPS 方案

### 运行机制和限制

由 [Moralis Streams](https://docs.moralis.com/streams/overview) 监听公开地址并向 Worker 的 /moralis 发送事件。Worker 检查 [x-signature 签名](https://docs.moralis.com/streams/security-and-reliability/webhook-security)，只处理 confirmed 为 true 的事件。按链、地址、交易哈希去重，交给一个 SQLite Durable Object 排队、筛选并投递到 Telegram。重复投递保护约 8 天，不接收超过 7 天的旧事件。队列按群控制发送间隔。发送结果不明确时可能重试，不能保证绝对只发一次。

这条路线会把地址交给 Moralis，把启用的钱包、名称、分组及规则编入 Cloudflare Worker 私有部署。开启估值时将查询 DefiLlama，关闭时可在 Wrangler 配置的 [vars] 中设置 PRICES = "0"。不要把机器人令牌放入 vars。Worker 没有公开读取名单或历史的接口。钱包变更需要同步两处，配置不会从关机的电脑自动更新。

EVM 解析成功的普通原生币交易和 ERC-20 转账，不含内部原生币、NFT、授权、失败交易或完整 DEX 协议识别。Solana 根据 Webhook 返回的 owner 与代币余额差识别 SPL，只有返回了原生币余额前后值时才计算 SOL。只涉及 ATA 的入账可能遗漏。仅以 [支持网络和确认要求](https://docs.moralis.com/streams/supported-chains) 及实际载荷为准。分批回调可能只包含同一交易的部分资产，买卖方向、美元估值仅供参考。

[Cloudflare 的 SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 有免费额度，[Workers](https://developers.cloudflare.com/workers/platform/limits/) 有 CPU、请求数和子请求限制。[Moralis 按事件计量](https://docs.moralis.com/streams/pricing)，不是按地址计量。请确认套餐、开通的链、地址数、回调大小及告警预算。不要假设所有钱包都能免费运行。高频地址或批量载荷应先压测。Worker 拒绝超过 2,000,000 字节的已知长度请求，按交易拆分或降低 Stream 批量大小。

### 部署

1. 使用 Node.js 24，在 opencielo 项目目录运行以下命令。第一步从本机数据库读取启用的钱包和规则，只在本地生成文件。没有规则时会停止。若明确希望接收所有交易，可将第一条改为 `npm run cloud:prepare -- --all`，这会添加匹配全部事件的云端规则。

```powershell
npm run cloud:prepare
npx.cmd wrangler@4 deploy --dry-run --config cloudflare/wrangler.toml
```

2. 检查 cloudflare/private/team.json 及 evm.txt、sol.txt。先核对是否只包含需要监控的地址。准备好 [Moralis Streams 的 Secret Key](https://docs.moralis.com/streams/security-and-reliability/webhook-security)，它与 API Key 不同。确认授权上传和部署后运行下列命令。命令会修改所选 Cloudflare 账户，默认服务名为 opencielo-tg。如已有同名服务，请先在 wrangler.toml 中换名。Linux 将 npx.cmd 替换成 npx。

```powershell
npx.cmd wrangler@4 login
npx.cmd wrangler@4 deploy --config cloudflare/wrangler.toml
npx.cmd wrangler@4 secret put MORALIS_SECRET --config cloudflare/wrangler.toml
npx.cmd wrangler@4 secret put TG_BOT_TOKEN --config cloudflare/wrangler.toml
npx.cmd wrangler@4 secret put TG_CHAT_ID --config cloudflare/wrangler.toml
```

3. 每次在隐藏输入提示中填入一个值。记录 Worker 返回的网址，在路径后加上 `/moralis`。初始部署在缺密钥时返回 503。使用浏览器直接 GET 这个地址会返回 404，符合设计。
4. 在 Moralis 管理台 [新建 Stream](https://docs.moralis.com/streams/quickstart/create-your-first-stream)。选择实际需要的 Ethereum、BSC、Base、Arbitrum One 主网，以 evm.txt 中地址作为监控对象，启用普通交易和合约日志（包含 erc20Transfers），不要选全网。Solana 需要单独建 Stream，使用 sol.txt 的地址并保留余额信息。两者都填写上一步的 HTTPS 回调。建议一个交易的相关转账放在同一个回调中。
5. 等待 [测试回调](https://docs.moralis.com/streams/webhooks/test-webhooks) 返回 200。空回调不触发群提醒。用一笔自然发生的已确认交易核对钱包地址、哈希及群消息。返回 401 时检查 Streams Secret 是否匹配。503 时检查群 ID、绑定、额度和 Worker 日志。可用 `npx.cmd wrangler@4 tail --config cloudflare/wrangler.toml` 看运行错误，勿公开敏感日志。
6. 修改名单或规则后重新生成并部署，地址变更还要更新 Moralis。只需 Telegram 时可关掉本机进程。需要停用时先暂停相关 Stream，再由 Cloudflare 控制台停用 Worker。停用前检查服务商费用与队列。

## 三、完整 VPS 方案

建议先选一台 2 vCPU、2–4 GB 内存、SSD、网络稳定且可访问 RPC 和 Telegram 的 Linux VPS，实际规格取决于交易密度。优先关注可用流量及 RPC 配额，高频链的完整区块读取可能比计算本身更贵。VPS 不能解决 RPC 额度问题。使用专用 RPC 时可在 ETH_RPC、BSC_RPC、BASE_RPC、ARB_RPC 中以逗号列出多个同链节点。默认只在宿主机回环地址发布端口。

1. 服务器准备 Docker Engine 和支持 `docker compose up --wait` 的新版 Compose 插件，设置 Docker 随系统启动。把干净源码包传至私有目录并解压，进入 opencielo 目录。
2. 要保留本机历史、钱包和规则时，在本机项目中运行 `npm run backup`，核对 private-backups 下的新文件。迁移前停止本机采集，避免重复推送。通过 SSH/SCP 将需要的快照单独传至服务器私有目录，例如 `$HOME/migration.sqlite`。备份不含 .env，切勿直接复制正在写入的单个 SQLite 主文件。
3. 在 VPS 上任选一条。脚本首次运行会以私有权限创建 .env 和随机团队密码。已有 .env 时请设置至少 16 个字符的随机 TEAM_PASSWORD。

```sh
# 新建空库
sh deploy.sh
# 或只在首次迁移到空数据卷时使用这一条
sh deploy.sh "$HOME/migration.sqlite"
```

4. 编辑服务器 .env，填入群机器人令牌、群 ID 和专用 RPC，执行以下命令。

```sh
docker compose up -d --build --wait
docker compose ps
docker compose logs --tail 50 opencielo
docker compose exec opencielo npm run tg:check
```

5. 在个人电脑使用 SSH 隧道。把 USER 和 HOST 换成实际值。不要在公网开放 4317。

```sh
ssh -N -L 4318:127.0.0.1:4317 USER@HOST
```

6. 打开 [http://127.0.0.1:4318](http://127.0.0.1:4318)，用户名 team，密码见服务器 .env。检查钱包数、规则和各链确认进度。群名无误后可执行 `docker compose exec opencielo npm run tg:test`。SSH 隧道和浏览器都可以关掉，服务器端进程继续工作。团队长期共享可在受控的内网使用 HTTPS 反向代理，关闭 SSE 缓冲。
7. 服务使用 [unless-stopped](https://docs.docker.com/engine/containers/start-containers-automatically/) 在进程异常退出或 Docker 重启后恢复。健康检查仅检查本机 HTTP 服务，不代表所有链都同步。用户主动停止的容器需要手动开启。更新时沿用同一目录和卷，先备份再重建。不要运行 `docker compose down -v`，该命令会移除卷。

## 本次验证范围

通过 17 项 Node 测试。Cloudflare 路径通过 Wrangler 本地构建、模拟签名请求、错误签名拒绝及重复回调验证。没有向 Cloudflare 或 Moralis 上传钱包，没有向真实群发送消息。尚需使用实际账户验证线上回调和群权限。当前 Windows 环境无 Docker，VPS 方案未在真实容器中启动。
