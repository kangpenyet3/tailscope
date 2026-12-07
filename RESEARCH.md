# Long Tail Hackathon — Track Analytics — RESEARCH (2 Des 2026)

## Program
- **Long Tail**: hackathon Solana oleh CoinGecko API x Superteam. Build 1–15 Des 2026.
- **Submit**: Superteam Earn, https://superteam.fun/earn/hackathon/long-tail — tutup **15 Des 2026 23:59 UTC (= 16 Des 06:59 WIB)**. Hasil 22 Des.
- **Hadiah**: $25.000 USDC + paket API 1 tahun senilai $84.240, 20 pemenang (5/track). Per track $27.310 (USDC + API plans).
- **Track Analytics**: "dashboards, research and publishing tools built on market data".
- **Aturan (Builder Kit https://gcko.io/ao8aje5 + Solana Compass)**:
  - Produk harus JALAN dan memakai Solana.
  - 1 starter recipe per track (contoh: screener tokenized stocks; komparasi issuer saham tokenized) — **recipe dengan skin baru TIDAK dipertimbangkan untuk hadiah**. Produk harus ide sendiri.
  - **API key bocor (ter-commit) = diskualifikasi.** Key di `.env`, share `env.example` saja.
  - Setiap layar yang menampilkan data wajib bertuliskan **"Data by Coingecko API"**.
  - Builder Kit sediakan CoinGecko MCP server + Agent Skill, dan Solana MCP + dev skill.
  - Free Analyst plan ($129/bln) untuk builder terdaftar s.d. 31 Des — klaim via access form (butuh profil Superteam Earn → key dikirim email). **BUTUH AKUN/PROFIL USER → blocker sisi-user, bukan dikerjakan builder.**
- **Eligibility**: FAQ listing (JS-rendered, belum terbaca penuh) — belum terverifikasi eksplisit. Superteam Earn bersifat global; Indonesia tidak ada di daftar eksklusi standar (negara sanksi OFAC). Konfirmasi saat submit.
- **Submit butuh login Superteam Earn user** → submit oleh user (atau via device browser user), builder siapkan bahan lengkap.

## API — hasil tes live 2 Des 2026 (curl, tanpa key)
CoinGecko public `api.coingecko.com/api/v3`:
- ✅ `/ping`, ✅ `/coins/markets` (majors + sparkline + 24h change) — tanpa key.
- ✅ `/onchain/networks/solana/new_pools` — tanpa key.
- ❌ 401 tanpa key: `/onchain/networks/trending_pools`, `/onchain/simple/.../token_price/...`, pool detail, token info, OHLCV, top_holders, search pools. Butuh key (Demo/Analyst/Pro).

GeckoTerminal public `api.geckoterminal.com/api/v2` — **SEMUA tanpa key** (ini produk onchain CoinGecko, data sama):
- ✅ `/networks/solana/trending_pools`
- ✅ `/networks/solana/new_pools`
- ✅ `/networks/solana/pools/{address}?include=base_token,quote_token,dex`
- ✅ `/networks/solana/pools/{address}/ohlcv/day|hour|minute`
- ✅ `/networks/solana/tokens/{address}/info` (nama, simbol, decimals, image, coingecko_coin_id, deskripsi, links, gt_score)
- ✅ `/search/pools?query=...&network=solana`
- ✅ `/networks/solana/pools/{address}/trades`
- ✅ `/simple/networks/solana/token_price/{address}?include_24hr_price_change=true`
- ❌ `/networks/solana/tokens/{address}/top_holders` → 401 (butuh key).
- ❌ megafilter path v2 berbeda (404 di path yang dicoba) — tidak dipakai.

**Keputusan arsitektur**: produk KEYLESS — semua data dari GeckoTerminal public API + CoinGecko `/coins/markets`. Tanpa key di mana pun → risiko bocor NOL. Lapisan API diabstraksi (config.js) supaya key Analyst opsional bisa ditambahkan nanti (hanya via input di browser → localStorage, TIDAK PERNAH di-commit).

## Produk — "TailScope: Solana Long-Tail Token Analytics"
Dashboard analitik token long-tail Solana (BUKAN re-skin recipe):
1. **Trending Now** — pool Solana paling trending (harga, 24h, volume, FDV, likuiditas, txn, umur pool). Klik → detail.
2. **Fresh Launches** — pool terbaru (umur, FDV, likuiditas awal, txn pertama).
3. **Token Deep-Dive** — cari via alamat token / nama → info token, detail pool, chart OHLCV, trades terbaru, rasio beli/jual, GT score, link Solscan + GeckoTerminal.
4. **Tail Score (0–100)** — skor komposit dihitung client-side dari data live, rumus transparan ditampilkan: momentum volume (h24 vs h6), kedalaman likuiditas vs FDV, imbalan beli/jual, jumlah txn, umur pool. Bukan sekadar ranking volume.
5. **Market overview** — harga SOL + top majors Solana dari `/coins/markets`.
6. **Watchlist** (localStorage), auto-refresh 60 dtk + refresh manual, state loading/error (429 → pesan backoff).
7. Atribusi "Data by CoinGecko API" di setiap layar data + footer.

## Tooling / deploy
- Static SPA (HTML/CSS/JS, tanpa build step) — gampang di-host di mana saja.
- GitHub: `gh` CLI ada tapi **TIDAK login**; git identity global belum diset. Builder: init repo lokal + commit (identity lokal `forestnono5`), JANGAN buat akun/push tanpa kredensial.
- Vercel CLI ada (`/opt/hatch/bin/vercel`) — status login belum diketahui; builder cek, bila belum login JANGAN buat akun; siapkan output statis + instruksi deploy.
- JANGAN keluarkan dana apa pun.

## Status
- Riset SELESAI 2 Des 10:40-an. Builder di-spawn setelah riset.
- Blocker sisi-user: (1) klaim Analyst key (butuh profil Superteam Earn user — opsional, produk jalan tanpa key); (2) submit di Superteam Earn (butuh login user).
