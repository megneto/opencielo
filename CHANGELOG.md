# Changelog

All notable changes to `opencielo` are documented in this file.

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
