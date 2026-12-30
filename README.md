<div align="center">
  <img src="web/mark.svg" width="56" height="56" alt="opencielo logo" />
  <h1>opencielo</h1>
  <p><strong>Self-hosted, zero-dependency multi-chain wallet tracker & real-time on-chain feed</strong></p>
  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/Language-English-6650ed?style=for-the-badge" alt="English" /></a>
    <a href="./README.zh-CN.md"><img src="https://img.shields.io/badge/切换语言-简体中文-2b2e46?style=for-the-badge" alt="简体中文" /></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js >= 24" />
    <img src="https://img.shields.io/badge/Dependencies-0-12b98c?style=flat-square" alt="Zero runtime dependencies" />
    <img src="https://img.shields.io/badge/Storage-SQLite-003b57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

---

## Why opencielo?

Cielo Finance is shutting down soon. `opencielo` is an open-source, self-hosted alternative built for traders, researchers, and teams who want to keep tracking wallets locally or on their own VPS—with full control over data, RPC costs, and uptime.

- Single Node.js process + built-in SQLite + vanilla JS/CSS/SVG/SSE (zero runtime npm dependencies, no build step).
- Fully independent implementation—no Cielo account, API, or proprietary code required.

---

## Features

- **7 Chains Out of the Box**: Ethereum, BSC, Base, Arbitrum One, HyperEVM, Robinhood Chain, and Solana. Works with free public RPCs or hybrid Alchemy / Helius real-time streams.
- **Per-Wallet Custom Monitoring & Alert Profiles**: Configure chains, transaction types, minimum USD threshold, first-buy-only mode, token allowlists, scoped chain + token/contract watch rules (with Min. USD & spam exemption for early unpriced tokens), in-app toast/sound alerts, Telegram toggle, and optional Feed filtering per wallet—or save reusable Alert Profiles to apply in bulk.
- **Deep EVM & Solana Parsing**: Decodes DEX swaps & settlement routers, lending/borrowing, staking, LP add/remove, claims, bridges, wraps, and ERC-20 approvals—plus 30+ Solana protocols (Jupiter, Pump.fun, PumpSwap, Raydium, Orca, Meteora, Kamino, marginfi, Drift, Jito, deBridge, Wormhole, etc.).
- **Anti-Spoof Icons & Spam Shield**: Token icons strictly match by `chain + contract` (never by symbol alone), flag impersonating contracts, fold spoof/dust (`< $1`) & unpriced airdrop spam by default, and keep sound & Telegram alerts noise-free.
- **Trading Signals & Fast Triage**: Live Market Cap (MC) and Token Age from DexScreener / GeckoTerminal, First Buy and Multi-Buy (2+ tracked wallets within 24h) filters, multi-select Tx Types, persistent filters, Classic / Lite density toggle, and one-click GMGN / DexScreener links.
- **Cielo CSV Import & Telegram Alerts**: Drop in your Cielo wallet export CSV (up to 2,000 rows per batch, public addresses only) and set custom Telegram rules by chain, wallet, group, action, token, or USD threshold.

---

## Supported Chains

| Network | Chain Key | Native | Default Public RPC | Confirmation |
| --- | --- | --- | --- | --- |
| Ethereum | `eth` | ETH | PublicNode → dRPC | 2 blocks |
| BSC | `bsc` | BNB | PublicNode → BNB Chain | 5 blocks |
| Base | `base` | ETH | PublicNode → Base | 4 blocks |
| Arbitrum One | `arb` | ETH | Arbitrum → PublicNode | 10 blocks |
| HyperEVM | `hyper` | HYPE | Hyperliquid → Hypurrscan → Stakely | 4 blocks |
| Robinhood Chain | `robin` | ETH | Robinhood Chain Mainnet RPC | 10 blocks |
| Solana | `sol` | SOL | Solana Mainnet Beta | `confirmed` |

---

## Quick Start

Requires [Node.js 24+](https://nodejs.org/) (uses built-in `node:sqlite`).

### Run Locally

```bash
git clone https://github.com/megneto/opencielo.git
cd opencielo
cp .env.example .env   # Optional: configure RPCs, CHAINS, or Telegram
npm start
```

Open [http://127.0.0.1:4317](http://127.0.0.1:4317) in your browser (`127.0.0.1` is your own local machine). On Windows, you can also double-click `Start-opencielo.cmd` (or `Setup-opencielo.cmd` to store Alchemy/Helius keys in Windows DPAPI).

### Run with Docker (VPS / Always-On)

```bash
cp .env.example .env   # Set a strong TEAM_PASSWORD (16+ chars) before exposing behind HTTPS
docker compose up -d --build
```

> Put a private HTTPS reverse proxy (Nginx / Caddy) in front of `127.0.0.1:4317` with SSE buffering disabled (`X-Accel-Buffering: no`) and read timeout > 30s. Never expose plain HTTP Basic Auth directly to the public internet.

---

## Migrating from Cielo

1. Export your tracked wallets from Cielo:
   - Log in to [app.cielo.finance](https://app.cielo.finance) and open **Tracking → Tracked Wallets** (or **My Wallets / Lists**).
   - Click **Export CSV** to download your public wallet list (available on all plans, including Free). If you use the Cielo Telegram bot, you can also send `/list` to view tracked addresses.
   - Note: only export your tracked wallets CSV (public addresses). Never upload private keys from Cielo's trading wallet export.
2. Import into `opencielo`:
   - Open **Wallets → Bulk Import** and upload or paste the CSV. It natively supports `address,label,group` and Cielo's `Wallet,Label,List name,Alerts` header (the `Alerts` column is ignored, up to 2,000 rows per batch).
   - Check the import preview (duplicates, unsupported chains, or malformed rows) and confirm.

---

## Documentation

| Guide | Description |
| --- | --- |
| [SUBSCRIPTIONS.md](./SUBSCRIPTIONS.md) | Alchemy & Helius real-time stream setup and daily CU/credit budget caps |
| [DEPLOY.md](./DEPLOY.md) | Always-on VPS deployment, Cloudflare Worker alerts & Telegram setup |
| [HOSTING.md](./HOSTING.md) | RPC cost, bandwidth & latency trade-offs across chains |
| [gce/](./gce) | Reference Nginx + email magic-link auth gateway & systemd templates for GCE/VPS |
| [pages/](./pages) | Cloudflare Pages reverse-proxy Function (`BACKEND_ORIGIN`) + fallback landing page |
| [.env.example](./.env.example) | Full environment variable reference |

---

## Development & Verification

```bash
npm test          # Run full unit & integration test suite (offline mocks)
npm run bench     # Benchmark SQLite feed queries (1,000 wallets / 50,000 events)
npm run smoke     # Read-only live public RPC & pricing sanity check
npm run backup    # Create a consistent SQLite WAL snapshot in private-backups/
```

## License

[MIT](./LICENSE)
