<div align="center">
  <img src="web/mark.svg" width="56" height="56" alt="opencielo logo" />
  <h1>opencielo</h1>
  <p><strong>开源自托管、零运行时依赖的多链钱包实时监控台</strong></p>
  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/Switch%20Language-English-2b2e46?style=for-the-badge" alt="English" /></a>
    <a href="./README.zh-CN.md"><img src="https://img.shields.io/badge/当前语言-简体中文-6650ed?style=for-the-badge" alt="简体中文" /></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 24" />
    <img src="https://img.shields.io/badge/运行时依赖-0-12b98c?style=flat-square" alt="零运行时依赖" />
    <img src="https://img.shields.io/badge/存储-SQLite-003b57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT 许可" /></a>
  </p>
</div>

---

## 为什么做 opencielo？

Cielo Finance 即将关闭（shut down），因此我开发并开源了这版自托管替代方案，方便有链上钱包追踪需求的人在自己本地电脑或 VPS 上轻松部署运行，完全掌控数据、节点成本与在线时间。

- 单个 Node.js 进程 + 内置 SQLite + 原生 JS / CSS / SVG / SSE，零第三方 npm 运行时依赖，无需编译。
- 100% 独立实现，不依赖任何 Cielo 账号、API 或代码，MIT 开源许可。

---

## 核心特性

- **开箱支持 7 条链**：Ethereum、BSC、Base、Arbitrum One、HyperEVM、Robinhood Chain 与 Solana；支持免费公共 RPC，也可接入 Alchemy / Helius 实时流加速。
- **单地址精细化监控与模板复用**：支持为每个钱包单独定制监控链、交易类型、最低金额门槛、仅首次建仓提醒、指定代币过滤、指定链的代币/合约专项监控（默认豁免最低金额与垃圾屏蔽，兼容早期无估值代币）、应用内交易弹窗/响铃、Telegram 开关及可选 Feed 同步过滤，并支持保存为监控模板批量套用。
- **EVM & Solana 深度交易解析**：完整解析 DEX 交易与路由结算、借贷、还款、存取、质押、加撤池、分红领奖、跨链、包装解包与 ERC-20 授权撤销；Solana 内置 30+ 主流协议识别（Jupiter、Pump.fun、PumpSwap、Raydium、Orca、Meteora、Kamino、marginfi、Drift、Jito、deBridge、Wormhole 等）。
- **防仿冒代币图标 + 垃圾/粉尘自动屏蔽**：严格按「链 + 合约地址」匹配官方图标（绝不按代币名套用），自动标出疑似仿冒合约，默认折叠仿冒币、`< $1` 粉尘转账与无流动性的垃圾空投；响铃与 Telegram 推送均自动过滤噪音。
- **交易信号与高效盯盘**：自动采集并展示代币市值（MC）与币龄（Token Age），支持首次买入与多钱包共振（24h 内 ≥ 2 个关注钱包买入）一键筛选、多选交易类型、筛选自动持久化、Classic / Lite 视图切换以及 GMGN / DexScreener 一键直达。
- **平滑迁移 Cielo 与 Telegram 提醒**：直接导入 Cielo 导出的 CSV（单批最多 2,000 行，仅需公开地址），支持按链、钱包、分组、行为类型、代币合约和美元金额配置 Telegram 推送规则。

---

## 支持网络

| 网络 | 链标识 | 原生币 | 默认公共 RPC | 确认深度 |
| --- | --- | --- | --- | --- |
| Ethereum | `eth` | ETH | PublicNode → dRPC | 2 块 |
| BSC | `bsc` | BNB | PublicNode → BNB Chain | 5 块 |
| Base | `base` | ETH | PublicNode → Base | 4 块 |
| Arbitrum One | `arb` | ETH | Arbitrum → PublicNode | 10 块 |
| HyperEVM | `hyper` | HYPE | Hyperliquid → Hypurrscan → Stakely | 4 块 |
| Robinhood Chain | `robin` | ETH | Robinhood Chain Mainnet RPC | 10 块 |
| Solana | `sol` | SOL | Solana 主网公共节点 | `confirmed` |

---

## 快速开始

环境要求：[Node.js 24 或更高版本](https://nodejs.org/)（使用内置 `node:sqlite`）。

### 本地运行

```bash
git clone https://github.com/megneto/opencielo.git
cd opencielo
cp .env.example .env   # 可选：自定义 RPC、启用链或 Telegram 配置
npm start
```

在浏览器打开 [http://127.0.0.1:4317](http://127.0.0.1:4317)（`127.0.0.1` 仅指代运行服务的那台本机电脑）。Windows 用户也可以直接双击 `Start-opencielo.cmd` 启动（或双击 `Setup-opencielo.cmd` 通过系统 DPAPI 加密保存 Alchemy / Helius 密钥）。

### Docker / VPS 常驻部署

```bash
cp .env.example .env   # 对外提供服务前，请设置至少 16 位的随机 TEAM_PASSWORD
docker compose up -d --build
```

> 建议通过 Nginx / Caddy 为 `127.0.0.1:4317` 套一层 HTTPS 反向代理，关闭 SSE 缓冲（`X-Accel-Buffering: no`）并将读取超时设为 30 秒以上，切勿将 HTTP Basic 认证直接裸露在公网。

---

## 从 Cielo 迁移

1. 从 Cielo 导出监控钱包列表：
   - 登录 [app.cielo.finance](https://app.cielo.finance)，进入 **Tracking → Tracked Wallets**（或 **My Wallets / Lists** 页面）。
   - 点击 **Export CSV** 导出关注钱包列表（含免费版在内均支持）。如使用 Cielo Telegram 机器人，也可发送 `/list` 查看已跟踪地址。
   - 注意：只导出关注钱包的公开地址 CSV，切勿导入 Cielo 交易钱包的私钥。
2. 导入到 `opencielo`：
   - 打开 **钱包管理 → 批量导入**，上传或粘贴 CSV（原生兼容 `address,label,group` 及 Cielo 的 `Wallet,Label,List name,Alerts` 表头，第 4 列提醒配置会自动忽略，单批最多 2,000 行）。
   - 在导入预览中核对重复项、不支持的链或异常行，确认后即可开始监控。

---

## 进阶文档

| 文档 | 说明 |
| --- | --- |
| [SUBSCRIPTIONS.md](./SUBSCRIPTIONS.md) | Alchemy + Helius 实时订阅配置与每日免费额度保护 |
| [DEPLOY.md](./DEPLOY.md) | VPS 完整版部署、Cloudflare Worker 群提醒与 Telegram 配置 |
| [HOSTING.md](./HOSTING.md) | 各链节点成本、带宽与延迟参考 |
| [gce/](./gce) | GCE / VPS 团队部署参考模板（Nginx + 邮箱一次性链接网关 + systemd） |
| [pages/](./pages) | Cloudflare Pages 反向代理函数模板（通过私有 `BACKEND_ORIGIN` 隐藏源站 IP）与默认静态首页 |
| [.env.example](./.env.example) | 全部环境变量说明 |

---

## 开发与验证

```bash
npm test          # 运行完整单测与集成测试（本地模拟，不发真实请求）
npm run bench     # SQLite 压力测试（1,000 钱包 / 50,000 条动态）
npm run smoke     # 只读抽样验证公共主网 RPC 与查价链路
npm run backup    # 生成 WAL 一致性快照到 private-backups/
```

## 开源许可

[MIT](./LICENSE)
