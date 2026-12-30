# Changelog

All notable changes to `opencielo` are documented in this file.

## 2026-12-30 (Update 5) — Swap USD Execution Price, Non-Archive Metadata Fallback & Full Label i18n

### Fixed
- **Protocol & counterparty labels now follow the active UI language** (`src/classify.js`, `web/i18n.js`, `web/app.js`):
  - Replaced hardcoded Chinese canonical labels in `src/classify.js` (`PF 结算路由`, `Flap 分红合约`, `Flap 分红`, `Staking 奖励`, `Aave 奖励`, `空投/领奖`, `LP 手续费领取`, `经由 ... 成交结算`) with clean English equivalents (`PF Settlement Router`, `Flap Dividend Distributor`, `Settled via ...`, etc.).
  - Added bidirectional label/note translation in `web/i18n.js` (`translateBackendText`) and wired it across Live Feed rows, Transaction Details, and in-app Trade Toasts so both new and historical events switch seamlessly between English, Simplified/Traditional Chinese, and all supported languages.
- **Swap USD execution price & non-archive RPC token pricing** (`web/app.js`, `web/i18n.js`, `web/style.css`, `src/evm.js`):
  - Added automatic per-token USD execution price calculation and display (`@ $110.59/wTAO`, `@ $1,574.55/ETH`, etc.) for `Buy`, `Sell`, and `Swap` events in Live Feed rows, Transaction Details (meta pill + `Swap Price` row), and Trade Toasts.
  - Added automatic `'latest'` block fallback in `src/evm.js` `token()` when `eth_call` at a historical block height fails on non-archive RPCs (such as Robinhood Chain during catch-up), preventing `raw` unpriced amounts so DefiLlama/DexScreener USD valuation succeeds reliably (`50/50` tests passing).

---

## 2026-12-30 (Update 4) — Horizon Brand Identity & Icon Rollout

### Changed
- **Adopted the Horizon (`天际星`) brand mark across all surfaces**:
  - Imported the complete Horizon brand asset kit (`docs/branding/horizon/`) with SVG/PNG icons, dark/light/monochrome variants, banner, and bilingual brand guidelines.
  - Replaced `web/mark.svg` and `pages/public/mark.svg` with `docs/branding/horizon/mark.svg` so the main app, browser favicon, GCE email login page, Cloudflare Pages landing page, and repository READMEs all use the Horizon icon.
  - Added `?v=2` favicon/logo cache-busting query string on `web/index.html`, `gce/login.html`, and `pages/public/index.html`.

---

## 2026-12-30 (Update 3) — Anti-Fake-Buy Airdrop Guard & Default Feed Filtering

### Fixed
- **Prevented third-party swap-and-airdrop spam from triggering fake `Buy` / `First Buy` / `Multi-Buy` signals** (`src/classify.js`):
  - Passive single-sided inflows initiated by a third party (`tx.from !== wallet` and `tx.to !== wallet`, with zero outflow from the tracked wallet) are no longer classified as `Buy` or given inferred DEX counter-legs (e.g., someone swapping BNB for a meme token and mass-airdropping it to public wallets in the same transaction now stays a plain `Receive`).
  - Distinguished verified cross-chain/intent settlement solvers (`Relay Router`, `Relay Solver`, `PF`, `CoW Swap`, `Across`) from standard DEX routers and added mass-airdrop spray detection (`>= 3` distinct recipients of the same token from the same sender).
  - Gated passive third-party DeFi event tagging so unrelated protocol logs in a stranger's transaction only apply when the log targets the tracked wallet.
- **Enabled `Also Filter Live Feed` (`filterFeed`) by default** (`web/shared.js`, `web/app.js`, `web/i18n.js`):
  - Setting per-wallet `Min. USD`, transaction types, `New Trade Only`, or token filters now automatically filters both alerts and the Live Feed by default (no extra toggle required; users can still switch it off to filter alerts only).
- **Email gateway static route allowlist** (`gce/gateway.mjs`, `test/gateway.test.js`):
  - Added `/i18n.js` to the email gateway static allowlist and added regression coverage for all frontend asset routes (`49/49` tests passing).

---

## 2026-12-30 (Update 2) — Robinhood Chain Logs Collector Fix & Multi-Language UI

### Fixed
- **Robinhood Chain (`robin`) collector HTTP 429 & lag recovery** (`src/rpc.js`, `src/evm.js`):
  - Switched Robinhood Chain (~10 blocks/s Arbitrum Orbit L2) from block-by-block `eth_getBlockByNumber` + `eth_getBlockReceipts` (`local` mode) to batch **`eth_getLogs` (`logs` mode)** by default, reducing RPC requests by ~2,000x.
  - Added configurable per-chain batch span (`<CHAIN>_BATCH`, defaulting to `4,000` blocks for `robin` in logs mode) with dynamic halving on RPC `eth_getLogs` range/result limits (`rangeLimit` without triggering node cooldown) and automatic ramp-up on success.
  - Added polite default rate limiting (`2 RPS` on public Robinhood RPC, configurable via `ROBIN_REPAIR_RPS`) and 4s steady-state polling to eliminate HTTP 429 stalls.
  - Captured full transaction metadata (`txs.set`) for any hash matched via `eth_getLogs` even when `tx.from` / `tx.to` is a third-party relayer or solver contract.

### Added
- **Multi-language UI with English default** (`web/i18n.js`, `web/index.html`, `web/app.js`, `web/style.css`, `src/server.js`):
  - Added an alphabetically sorted language selector (`Chinese (Simplified)`, `Chinese (Traditional)`, `English`, `French`, `German`, `Japanese`, `Korean`, `Portuguese`, `Russian`, `Spanish`, `Vietnamese`) directly on the main top navigation bar, persisted in `localStorage`.
  - Set **English** as the default interface language across navigation, filters, badges, modals, Wallet Management, Alert Rules, Transaction Details, and Collector Status (including translated backend collector status/error messages).
  - Added unit tests for Robinhood batch-logs mode / `rangeLimit` handling and `i18n` default language & alphabetical sorting (`48/48` tests passing).

---

## 2026-12-30 — Per-Wallet Custom Monitoring, Alert Profiles & Cloudflare Pages Proxy

### Added
- **Cloudflare Pages transparent proxy & fallback landing page** (`pages/`):
  - Added `pages/functions/[[path]].js` to transparently proxy all requests (including SSE `/api/stream` and `__Host-` session cookies) to a private `BACKEND_ORIGIN` environment variable configured in Cloudflare Pages—keeping the browser URL on `*.pages.dev` without committing any backend IP or hostname to Git.
  - When `BACKEND_ORIGIN` is unset, automatically serves the static open-source landing page in `pages/public/index.html`.
  - Updated `gce/gateway.mjs` and `gce/https.conf` to support optional `EXTRA_ORIGINS` and `PROXY_SECRET` for proxied email magic-link `continueUrl` and CSRF validation.
- **Cielo-style Edit Wallet modal** (`web/app.js`, `web/style.css`):
  - **Alert Profiles**: save reusable monitoring configurations (chains, alert channels, transaction types, minimum USD, first-buy-only, token filter) and apply them to individual wallets or in bulk from Wallet Management.
  - **Alert Channels**: per-wallet toggles for **In-App Trade Notifications** (clickable bottom-right trade toast + chime across all tabs), **Telegram Alerts**, and optional **Sync to Feed Filter**.
  - **Alert Filtering** (with one-click Reset to default):
    - Collapsible **Transaction Type Filters** with chip previews and quick presets (All / Swap / DeFi / Transfer / Auth).
    - Collapsible **Chain Selection** for EVM wallets (default all enabled chains, or custom subset).
    - **Min. USD** per-wallet valuation threshold with quick presets.
    - **New Trade Alerts** toggle (trigger only on a wallet's first buy of a token).
    - **Token Filter** toggle + contract/mint/symbol allowlist.
    - **Scoped Chain + Token/Contract Watch Rules (`chainRules`)**: monitor only specific token(s) or contract(s) on a chosen chain (e.g., only `UNI` or an early contract on Arbitrum while excluding all other activity on that chain, without affecting other chains). Includes built-in conflict protection (`bypassMinUsd` + spam exemption) so early unpriced/zero-value tokens are never dropped by wallet/Feed `Min. USD` thresholds or the spam shield, and automatically enables chain watching even if that chain wasn't checked globally.
- **Database & API** (`src/db.js`, `src/evm.js`, `src/events.js`, `web/shared.js`):
  - Stored `tx.to` (`e.to`) on EVM events so direct contract interactions match scoped contract rules alongside token legs and `peer`.
  - Additive SQLite migration adding `wallets.prefs` and a `profiles` table (`profile`, `removeProfile`, `applyProfile` update ops).
  - Enforced per-wallet preferences and scoped `chainRules` across chain watchlists, ingestion (`commit`), Telegram scheduling, SQLite feed filtering (pagination-exact), and `watchHit` / `walletAlert` flags for in-app toasts/audio.
- **Wallet Management overview**: shows per-wallet chains, bound profile badge, and active filter chips at a glance, plus bulk **Apply Profile**.

### Security & Hygiene
- Removed hardcoded Firebase project origin in `gce/login.js` in favor of a generic `*.firebaseapp.com` origin check.
- Expanded `.gitignore` with `*.pem`, `*.key`, `*.cred`, and `allow.txt`.
- Added unit tests covering per-wallet preferences, scoped chain + token/contract rules (including early unpriced token Min. USD & spam exemption), reusable profiles, feed filtering, Telegram/in-app alert gating, and proxied Cloudflare Pages gateway origin validation (`46/46` tests passing).

---

## 2026-12-29 — Multi-Chain Expansion, Signals, Spam Shield & Deep Solana Parsing

- Added **HyperEVM** (ChainID `999`) and **Robinhood Chain** (ChainID `4663`) on free public RPCs, plus per-wallet custom chain selection.
- Added deep Solana protocol & behavior parsing (30+ DEX/launchpad/lending/staking/bridge programs and verified SPL symbol registry).
- Added Market Cap (`MC`), Token Age, First Buy (`New Trades`), Multi-Buy (`2+` tracked wallets in 24h), default-ON spam/spoof/dust filter, multi-select Tx Types, persistent filters, Classic / Lite density toggle, and GMGN / DexScreener quick links.
- Added bilingual English (`README.md`) and Simplified Chinese (`README.zh-CN.md`) documentation.

## 2026-12-28 — EVM Behavior Classification & Anti-Spoof Token Icons

- Added full EVM receipt/log behavior classification (`src/classify.js`) for DEX swaps, router settlements, lending/borrowing, staking, LP actions, dividends/claims, bridges, and protocol/CEX labels.
- Replaced symbol-only token icon matching with strict `chain + contract` verification (`VERIFIED_TOKENS`) and spoofed-symbol warning badges.
- Enabled default-ON dual-tone audio notification chime.
