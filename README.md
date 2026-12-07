# TailScope — Solana Long-Tail Token Analytics

Analytics dashboard for Solana long-tail tokens: trending pools, fresh
launches, token deep-dives with OHLCV chart + latest trades, and a
transparent **Tail Score (0–100)** computed client-side from live data.

Built for the **Long Tail hackathon** (CoinGecko API × Superteam),
**Analytics track**. Original idea — not a re-skin of any starter recipe.

> **Data by CoinGecko API** — shown on every data screen in the app and in
> the footer. All numbers come from live APIs. No mock data anywhere.

## Features

- **Market Overview** — SOL price + top Solana-ecosystem majors
  (CoinGecko `/coins/markets`, keyless).
- **Trending Now** — most-trending Solana pools (GeckoTerminal):
  price, 24h change, volume, FDV, liquidity, txn count, pool age, Tail Score.
  Click any row for the deep-dive.
- **Fresh Launches** — newest Solana pools with age / FDV / early liquidity.
- **Token Deep-Dive** — search by token name, symbol, or mint address:
  pool detail, daily OHLCV chart (Chart.js), latest trades, buy/sell ratio,
  GeckoTerminal GT score, links to Solscan + GeckoTerminal.
- **Tail Score (0–100)** — composite score from live pool data, formula
  shown in the UI (see below).
- **Watchlist** — star any pool; saved in `localStorage` only, prices
  refresh via the token-price endpoint.
- **Auto-refresh every 60s** + manual refresh button, honest loading /
  error states (a 429 shows a backoff message, never invented numbers).
- **Keyless by design** — works with zero API key. An optional CoinGecko
  Analyst key can be pasted in the in-browser Settings field; it is stored
  only in that browser's `localStorage` and never written to any file.

## Tail Score formula (transparent, displayed in the UI)

Computed client-side from the pool's own live attributes
(`app/js/tailScore.js` — `computeTailScore`):

| Component | Max | Formula |
|---|---|---|
| Volume momentum | 25 | `25 × (h24 ÷ h6 ÷ 4)` — steady all-day pace ≈ 4× |
| Liquidity depth | 25 | `125 × (reserve ÷ FDV)` — full marks at reserve/FDV ≥ 0.20 |
| Buy/sell balance | 20 | `20 − 40 × \|buy-share − 0.55\|` — ideal ≈ 55% buys |
| Transaction activity | 15 | `15 × log₁₀(1+txns) ÷ log₁₀(10001)` — 10k txns = full marks |
| Pool age | 15 | <1h = 5 · 1h–7d ramps 5→15 · >7d = 12 (mature) |

Labels: ≥75 Strong · 55–74 Watch · 35–54 Speculative · <35 High risk.

Live example (2 Dec 2026, trending pools): CLAUDIA/SOL **76.7** (Strong),
CATE/SOL **80.7** (Strong), USELESS/SOL **73.4** (Watch),
TRUMP/USDC **70.3** (Watch). Full output in `verification/harness-output.json`.

## Run locally

```bash
cd app
python3 -m http.server 8000
# open http://localhost:8000
```

No build step, no dependencies to install. Only external resource is
Chart.js via CDN (`cdn.jsdelivr.net`); if it fails to load, the tables and
scores still work and the chart area reports it.

## Architecture

```
app/
  index.html        # static SPA shell, tabs, attribution on every screen
  css/style.css     # dark theme, responsive
  js/config.js      # base URLs, rate-limit policy, optional-key storage
  js/api.js         # ONE abstraction layer for all network calls
                    # (fetchJson with 429 backoff + ApiError/RateLimitError)
  js/tailScore.js   # Tail Score — pure functions, unit-tested in harness
  js/app.js         # UI: market strip, tables, deep-dive, watchlist, refresh
verification/
  harness.js            # Node harness: loads the REAL app files, hits every
                        # endpoint live, validates shapes, scores live pools
  harness-output.json   # harness results
  serve-log.txt         # local HTTP 200 checks for every app file
  sample-*.json         # real API responses captured 2 Dec 2026
```

## Endpoints used (all verified live, keyless — 2 Dec 2026)

CoinGecko public `https://api.coingecko.com/api/v3`:
- `GET /coins/markets?vs_currency=usd&ids=solana,...&price_change_percentage=24h`

GeckoTerminal public `https://api.geckoterminal.com/api/v2`:
- `GET /networks/solana/trending_pools`
- `GET /networks/solana/new_pools`
- `GET /search/pools?query=...&network=solana`
- `GET /networks/solana/tokens/{address}/info` (GT score, name, links)
- `GET /networks/solana/tokens/{address}/pools` (fallback when address search is empty)
- `GET /networks/solana/pools/{address}?include=base_token,quote_token,dex`
- `GET /networks/solana/pools/{address}/ohlcv/day?aggregate=1&limit=60`
- `GET /networks/solana/pools/{address}/trades`
- `GET /simple/networks/solana/token_price/{a,b,...}?include_24hr_price_change=true`

Deliberately NOT used: `/networks/solana/tokens/{address}/top_holders`
(returns 401 without a key — the app never calls it).

Note: pool path params use the **raw pool address**
(`attributes.address`), not the `solana_`-prefixed resource `id`; token
mints come from `relationships.base_token.data.id` minus the `solana_`
prefix. This was caught and fixed during verification (see harness log).

## Verify

```bash
node verification/harness.js   # live endpoint + Tail Score checks (exit 0 = pass)
```

Result 2 Dec 2026: **10/10 endpoints PASS**, Tail Score computed on 5 live
trending pools, 2 unit edge cases PASS. Details in
`verification/harness-output.json`.

## Deploy (static hosting, no server needed)

The `app/` folder is a complete static site — deploy it as-is.

**Vercel (drag & drop, no CLI/login needed):**
1. Open https://vercel.com/new and drag the `app/` folder in
   (or import the git repo and set the root directory to `app/`).
2. No build command, no environment variables. Deploy.

**GitHub Pages:**
1. Push this repo to GitHub, then Settings → Pages → deploy from branch,
   folder `/app` (or move `app/` contents to repo root / `docs/`).
2. No build step.

**Any static host** (Netlify Drop, Cloudflare Pages, nginx): serve `app/`
as the web root.

## API key (optional, keyless by default)

No key is needed. If you hold a CoinGecko Analyst key, paste it in the
app's Settings field — it lives only in that browser's `localStorage`.
Never put a key in any file: `.env` is git-ignored and `env.example`
documents the keyless setup.

## Hackathon submission

- Track: Analytics — Long Tail hackathon (CoinGecko API × Superteam)
- Submit: https://superteam.fun/earn/hackathon/long-tail
- Deadline: 15 Dec 2026 23:59 UTC (16 Dec 06:59 WIB) · Results: 22 Dec 2026
- Demo: deploy `app/` (see above) and link it in the submission.
- Repo: this repository (local git; push to GitHub when ready).

## Disclaimer

Not financial advice. Tail Scores are informational signals computed from
public on-chain pool data; long-tail tokens are extremely volatile.
