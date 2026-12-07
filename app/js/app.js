// TailScope — UI logic. All numbers come from api.js (live APIs only).
// State: loading / error / empty are shown honestly; a 429 shows a backoff
// message, never fabricated numbers.

const $ = (sel) => document.querySelector(sel);
const state = {
  trending: [],
  newPools: [],
  watchlist: loadWatchlist(),
  detailPool: null,
  detailChart: null,
  lastRefresh: null,
  countdown: 60,
  tab: "trending",
};

function loadWatchlist() {
  try {
    return JSON.parse(localStorage.getItem("tailscope_watchlist") || "[]");
  } catch {
    return [];
  }
}
function saveWatchlist() {
  try {
    localStorage.setItem("tailscope_watchlist", JSON.stringify(state.watchlist));
  } catch { /* ignore */ }
}

// ---------- id helpers ----------
// GeckoTerminal pool `id` is "solana_<poolAddress>"; path params and Solscan
// want the RAW address (attributes.address). Token ids in relationships /
// included are likewise "solana_<mint>".
function stripNet(id) {
  return String(id || "").replace(/^solana_/, "");
}
function poolAddrOf(p) {
  if (!p) return "";
  if (p.attributes && p.attributes.address) return p.attributes.address;
  return stripNet(p.id);
}
function baseMintOf(p) {
  return stripNet(p && p.relationships && p.relationships.base_token &&
    p.relationships.base_token.data && p.relationships.base_token.data.id);
}
function quoteMintOf(p) {
  return stripNet(p && p.relationships && p.relationships.quote_token &&
    p.relationships.quote_token.data && p.relationships.quote_token.data.id);
}
function dexIdOf(p) {
  return (p && p.relationships && p.relationships.dex &&
    p.relationships.dex.data && p.relationships.dex.data.id) ||
    (p && p.attributes && p.attributes.dex_id) || "";
}

// ---------- formatting helpers ----------
function fmtUsd(n) {
  n = Number(n);
  if (!isFinite(n)) return "—";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(2);
}
function fmtPrice(p) {
  p = Number(p);
  if (!isFinite(p) || p === 0) return "—";
  if (p >= 1) return "$" + p.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return "$" + p.toFixed(6);
}
function fmtPct(v) {
  v = Number(v);
  if (!isFinite(v)) return "—";
  const s = (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
  return s;
}
function pctClass(v) {
  v = Number(v);
  if (!isFinite(v)) return "";
  return v >= 0 ? "up" : "down";
}
function fmtAge(iso) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return "just now";
  const m = Math.floor(ms / 60000);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h " + (m % 60) + "m";
  const d = Math.floor(h / 24);
  if (d < 30) return d + "d " + (h % 24) + "h";
  return Math.floor(d / 30) + "mo";
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}
function shortAddr(a) {
  return a ? a.slice(0, 4) + "…" + a.slice(-4) : "—";
}
function errHtml(err, context) {
  if (err instanceof RateLimitError) {
    return `<div class="alert warn">Rate limited by the API (429). ` +
      `Backing off — retrying automatically in ~${Math.round(err.retryAfterMs / 1000)}s, ` +
      `or press Refresh. No data shown is stale or invented.</div>`;
  }
  return `<div class="alert err">Could not load ${esc(context)}: ${esc(err.message)}. ` +
    `Check your connection and press Refresh.</div>`;
}

// ---------- market overview ----------
async function loadMarket() {
  const box = $("#market-strip");
  try {
    const data = await getMarketOverview();
    const sol = data.find((c) => c.id === "solana");
    $("#sol-price").textContent = sol ? fmtPrice(sol.current_price) : "—";
    $("#sol-change").textContent = sol ? fmtPct(sol.price_change_percentage_24h) : "—";
    $("#sol-change").className = "chg " + pctClass(sol?.price_change_percentage_24h);
    box.innerHTML = data.map((c) => `
      <div class="mkt-card">
        <div class="mkt-name"><img src="${esc(c.image)}" alt="" onerror="this.style.display='none'">${esc(c.symbol.toUpperCase())}</div>
        <div class="mkt-price">${fmtPrice(c.current_price)}</div>
        <div class="chg ${pctClass(c.price_change_percentage_24h)}">${fmtPct(c.price_change_percentage_24h)}</div>
        <div class="mkt-mcap">MCap ${fmtUsd(c.market_cap)}</div>
      </div>`).join("");
  } catch (err) {
    box.innerHTML = errHtml(err, "market overview");
  }
}

// ---------- pool tables ----------
function poolRow(p, idx) {
  const a = p.attributes;
  const base = a.base_token_price_usd;
  const chg = parseFloat(a.price_change_percentage?.h24);
  const tx = a.transactions?.h24 || {};
  const score = computeTailScore(a);
  const inWatch = state.watchlist.some((w) => w.pool === poolAddrOf(p));
  return `<tr data-pool="${esc(poolAddrOf(p))}" data-base="${esc(baseMintOf(p))}" data-name="${esc(a.name)}">
    <td>${idx + 1}</td>
    <td class="tok"><strong>${esc(a.name)}</strong><span class="sub">${esc(a.address ? shortAddr(a.address) : "")} · ${esc(dexIdOf(p))}</span></td>
    <td class="num">${fmtPrice(base)}</td>
    <td class="num ${pctClass(chg)}">${fmtPct(chg)}</td>
    <td class="num">${fmtUsd(a.volume_usd?.h24)}</td>
    <td class="num">${fmtUsd(a.fdv_usd)}</td>
    <td class="num">${fmtUsd(a.reserve_in_usd)}</td>
    <td class="num">${(tx.buys || 0) + (tx.sells || 0)}</td>
    <td class="num">${fmtAge(a.pool_created_at)}</td>
    <td class="num"><span class="score-badge ${scoreLabel(score.total).toLowerCase().replace(" ", "-")}">${score.total}</span></td>
    <td><button class="star ${inWatch ? "on" : ""}" data-act="watch" title="Toggle watchlist">${inWatch ? "★" : "☆"}</button></td>
  </tr>`;
}

function poolTableHtml(pools) {
  if (!pools || pools.length === 0) {
    return `<div class="alert">No pools returned by the API right now.</div>`;
  }
  return `<table class="pools"><thead><tr>
    <th>#</th><th>Token / Pool</th><th>Price</th><th>24h</th><th>Vol 24h</th>
    <th>FDV</th><th>Liquidity</th><th>Txns 24h</th><th>Age</th><th>Tail Score</th><th></th>
  </tr></thead><tbody>${pools.map(poolRow).join("")}</tbody></table>
  <p class="hint">Click a row for the deep-dive. ★ adds the pool to your watchlist. ${esc(CONFIG.ATTRIBUTION)}.</p>`;
}

async function loadTrending() {
  const box = $("#trending-body");
  box.innerHTML = `<div class="alert loading">Loading trending pools…</div>`;
  try {
    const res = await getTrendingPools();
    state.trending = res.data || [];
    box.innerHTML = poolTableHtml(state.trending);
  } catch (err) {
    box.innerHTML = errHtml(err, "trending pools");
  }
}

async function loadNewPools() {
  const box = $("#fresh-body");
  box.innerHTML = `<div class="alert loading">Loading fresh pools…</div>`;
  try {
    const res = await getNewPools();
    state.newPools = res.data || [];
    box.innerHTML = poolTableHtml(state.newPools);
  } catch (err) {
    box.innerHTML = errHtml(err, "fresh pools");
  }
}

// ---------- watchlist ----------
function renderWatchlist() {
  const box = $("#watchlist-body");
  if (state.watchlist.length === 0) {
    box.innerHTML = `<div class="alert">Your watchlist is empty. Star (☆) any pool in Trending or Fresh Launches, or add one from a deep-dive.</div>`;
    return;
  }
  box.innerHTML = `<table class="pools"><thead><tr>
    <th>Token / Pool</th><th>Price</th><th>24h</th><th>Tail Score</th><th>Updated</th><th></th>
  </tr></thead><tbody>${state.watchlist.map((w) => `
    <tr data-pool="${esc(w.pool)}" data-base="${esc(w.baseToken || "")}" data-name="${esc(w.name)}">
      <td class="tok"><strong>${esc(w.name)}</strong><span class="sub">${esc(shortAddr(w.pool))}</span></td>
      <td class="num" data-price>${w.price ? fmtPrice(w.price) : "—"}</td>
      <td class="num ${pctClass(w.change24h)}" data-chg>${w.change24h != null ? fmtPct(w.change24h) : "—"}</td>
      <td class="num">${w.score != null ? `<span class="score-badge">${w.score}</span>` : "—"}</td>
      <td class="num">${w.updatedAt ? new Date(w.updatedAt).toLocaleTimeString() : "—"}</td>
      <td><button class="star on" data-act="unwatch" title="Remove">★</button></td>
    </tr>`).join("")}</tbody></table>
  <p class="hint">Prices refresh every 60s via the GeckoTerminal token price endpoint. ${esc(CONFIG.ATTRIBUTION)}.</p>`;
}

async function refreshWatchlistPrices() {
  const withToken = state.watchlist.filter((w) => w.baseToken);
  if (withToken.length === 0) return;
  try {
    const res = await getTokenPrices(withToken.map((w) => w.baseToken));
    const data = res.data?.attributes?.token_prices || res.data?.attributes || {};
    withToken.forEach((w) => {
      const p = data[w.baseToken];
      if (p) {
        w.price = parseFloat(p.usd_price ?? p.price ?? NaN) || w.price;
        const chg = p.usd_24h_change ?? p.h24_change;
        if (chg != null) w.change24h = parseFloat(chg);
        w.updatedAt = Date.now();
      }
    });
    saveWatchlist();
    if (state.tab === "watchlist") renderWatchlist();
  } catch (err) {
    console.warn("watchlist price refresh failed:", err.message);
  }
}

function toggleWatch(poolId, baseToken, name, score) {
  const i = state.watchlist.findIndex((w) => w.pool === poolId);
  if (i >= 0) state.watchlist.splice(i, 1);
  else state.watchlist.push({ pool: poolId, baseToken, name, score, updatedAt: Date.now() });
  saveWatchlist();
  renderWatchlist();
  if (state.tab === "trending") $("#trending-body").innerHTML = poolTableHtml(state.trending);
  if (state.tab === "fresh") $("#fresh-body").innerHTML = poolTableHtml(state.newPools);
  refreshWatchlistPrices();
}

// ---------- deep-dive ----------
function isAddress(q) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q.trim());
}

async function runSearch() {
  const q = $("#search-input").value.trim();
  const box = $("#search-results");
  if (!q) { box.innerHTML = `<div class="alert">Type a token name, symbol, or mint address.</div>`; return; }
  box.innerHTML = `<div class="alert loading">Searching GeckoTerminal…</div>`;
  try {
    const res = await searchPools(q);
    let pools = res.data || [];
    if (pools.length === 0 && isAddress(q)) {
      // Fallback: token info + its pools (address search sometimes misses).
      const tp = await getTokenPools(q);
      pools = tp.data || [];
    }
    if (pools.length === 0) {
      box.innerHTML = `<div class="alert">No Solana pools found for “${esc(q)}”. Try a mint address or another name.</div>`;
      return;
    }
    box.innerHTML = `<p class="hint">${pools.length} pool(s) found. ${esc(CONFIG.ATTRIBUTION)}.</p>` + poolTableHtml(pools.slice(0, 20));
  } catch (err) {
    box.innerHTML = errHtml(err, "search results");
  }
}

async function openDetail(poolAddress) {
  state.detailPool = poolAddress;
  const sec = $("#detail");
  sec.classList.remove("hidden");
  sec.scrollIntoView({ behavior: "smooth" });
  $("#detail-body").innerHTML = `<div class="alert loading">Loading pool detail…</div>`;
  try {
    const [detail, ohlcv, trades] = await Promise.all([
      getPoolDetail(poolAddress),
      getPoolOhlcv(poolAddress, "day", 60),
      getPoolTrades(poolAddress),
    ]);
    renderDetail(detail, ohlcv, trades);
  } catch (err) {
    $("#detail-body").innerHTML = errHtml(err, "pool detail");
  }
}

function renderDetail(detail, ohlcv, trades) {
  const p = detail.data;
  const a = p.attributes;
  const poolAddr = poolAddrOf(p);
  const baseMint = baseMintOf(p);
  const quoteMint = quoteMintOf(p);
  const inc = detail.included || [];
  const baseTok = inc.find((x) => x.type === "token" && stripNet(x.id) === baseMint);
  const dex = inc.find((x) => x.type === "dex");
  const score = computeTailScore(a);
  const tx = a.transactions?.h24 || {};
  const buys = tx.buys || 0, sells = tx.sells || 0;
  const buyShare = buys + sells ? Math.round((buys / (buys + sells)) * 100) : 0;

  let gtScore = "—", tokenName = a.name;
  // Token info (GT score) — best effort, shown only if it loads.
  getTokenInfo(baseMint).then((info) => {
    const ia = info?.data?.attributes || {};
    if (ia.gt_score != null) {
      const el = $("#gt-score");
      if (el) el.textContent = Number(ia.gt_score).toFixed(1) + " / 100";
    }
    if (ia.name) { const el = $("#detail-name"); if (el) el.textContent = ia.name + " (" + (ia.symbol || "") + ")"; }
    if (ia.description) { const el = $("#detail-desc"); if (el) el.textContent = ia.description; }
  }).catch(() => { /* GT score optional */ });

  const ohlcvList = (ohlcv?.data?.attributes?.ohlcv_list || []).slice().reverse();
  const labels = ohlcvList.map((c) => new Date(c[0] * 1000).toLocaleDateString());
  const closes = ohlcvList.map((c) => c[4]);
  const vols = ohlcvList.map((c) => c[5]);

  const tradeRows = (trades?.data || []).slice(0, 15).map((t) => {
    const ta = t.attributes;
    return `<tr><td>${new Date(ta.block_timestamp * 1000).toLocaleTimeString()}</td>
      <td class="${ta.kind === "buy" ? "up" : "down"}">${esc(ta.kind)}</td>
      <td class="num">${fmtPrice(ta.price_to_in_usd ?? ta.price_from_in_usd)}</td>
      <td class="num">${fmtUsd(ta.volume_in_usd)}</td>
      <td><a href="https://solscan.io/tx/${esc(ta.tx_hash)}" target="_blank" rel="noopener">${esc(shortAddr(ta.tx_hash))} ↗</a></td></tr>`;
  }).join("");

  $("#detail-body").innerHTML = `
    <div class="detail-head">
      <div>
        <h3 id="detail-name">${esc(tokenName)}</h3>
        <p class="sub">${esc(a.name)} · ${esc(dex?.attributes?.name || dexIdOf(p))} · pool ${esc(shortAddr(poolAddr))}</p>
        <p id="detail-desc" class="sub"></p>
      </div>
      <div class="score-big">
        <div class="score-num">${score.total}</div>
        <div class="score-label">${scoreLabel(score.total)} · Tail Score</div>
        <div class="sub">GT Score: <span id="gt-score">loading…</span></div>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat"><span>Price</span><strong>${fmtPrice(a.base_token_price_usd)}</strong></div>
      <div class="stat"><span>24h change</span><strong class="${pctClass(a.price_change_percentage?.h24)}">${fmtPct(a.price_change_percentage?.h24)}</strong></div>
      <div class="stat"><span>Volume 24h</span><strong>${fmtUsd(a.volume_usd?.h24)}</strong></div>
      <div class="stat"><span>FDV</span><strong>${fmtUsd(a.fdv_usd)}</strong></div>
      <div class="stat"><span>Liquidity</span><strong>${fmtUsd(a.reserve_in_usd)}</strong></div>
      <div class="stat"><span>Buys / Sells 24h</span><strong>${buys} / ${sells} (${buyShare}% buys)</strong></div>
      <div class="stat"><span>Pool age</span><strong>${fmtAge(a.pool_created_at)}</strong></div>
      <div class="stat"><span>Base token</span><strong>${esc(baseTok?.attributes?.symbol || shortAddr(baseMint))}</strong></div>
    </div>
    <div class="score-breakdown">
      <h4>How the Tail Score works <span class="sub">(transparent formula, live inputs)</span></h4>
      ${score.components.map((c) => `
        <div class="score-row"><span>${esc(c.label)}</span>
        <div class="bar"><div style="width:${(c.score / c.max) * 100}%"></div></div>
        <strong>${c.score.toFixed(1)} / ${c.max}</strong><span class="sub">${esc(c.detail)}</span></div>`).join("")}
      <p class="sub formula">Momentum = 25 × (h24 ÷ h6 ÷ 4) · Depth = 125 × (reserve ÷ FDV) · Balance = 20 − 40 × |buy-share − 0.55| · Activity = 15 × log₁₀(1+txns) ÷ log₁₀(10001) · Age: &lt;1h = 5, 1h–7d ramps 5→15, &gt;7d = 12. Capped at each max; total 0–100.</p>
    </div>
    <div class="chart-wrap"><canvas id="ohlcv-chart" height="220"></canvas>
      <p class="hint">Daily OHLCV (close price + volume), last ${closes.length} days. ${esc(CONFIG.ATTRIBUTION)}.</p></div>
    <div class="detail-links">
      <a href="https://www.geckoterminal.com/solana/pools/${esc(poolAddr)}" target="_blank" rel="noopener">View on GeckoTerminal ↗</a>
      <a href="https://solscan.io/token/${esc(baseMint)}" target="_blank" rel="noopener">Token on Solscan ↗</a>
      <a href="https://solscan.io/account/${esc(poolAddr)}" target="_blank" rel="noopener">Pool on Solscan ↗</a>
      <button id="watch-add" class="btn">☆ Add to watchlist</button>
    </div>
    <h4>Latest trades</h4>
    ${tradeRows ? `<table class="pools"><thead><tr><th>Time</th><th>Side</th><th>Price (USD)</th><th>Volume</th><th>Tx</th></tr></thead><tbody>${tradeRows}</tbody></table>` : `<div class="alert">No recent trades returned by the API.</div>`}
    <p class="hint">${esc(CONFIG.ATTRIBUTION)} · GeckoTerminal pool data.</p>`;

  $("#watch-add").addEventListener("click", () => {
    toggleWatch(poolAddr, baseMint, a.name, score.total);
    $("#watch-add").textContent = "★ In watchlist";
  });

  // Chart (close price line + volume bars), only if Chart.js CDN loaded.
  if (window.Chart && closes.length > 0) {
    if (state.detailChart) state.detailChart.destroy();
    const ctx = document.getElementById("ohlcv-chart");
    state.detailChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          { label: "Close (USD)", data: closes, borderColor: "#14f195", backgroundColor: "rgba(20,241,149,0.12)", fill: true, tension: 0.2, yAxisID: "y" },
          { label: "Volume (USD)", data: vols, type: "bar", backgroundColor: "rgba(153,69,255,0.45)", yAxisID: "y1" },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        scales: { y: { type: "logarithmic", ticks: { color: "#9aa3b2" }, grid: { color: "#232838" } },
                  y1: { position: "right", ticks: { color: "#9aa3b2" }, grid: { display: false } },
                  x: { ticks: { color: "#9aa3b2", maxTicksLimit: 8 }, grid: { display: false } } },
        plugins: { legend: { labels: { color: "#e6e9f0" } } },
      },
    });
  } else if (closes.length === 0) {
    const c = $("#ohlcv-chart");
    if (c) c.parentElement.insertAdjacentHTML("beforeend", `<div class="alert">No OHLCV data returned for this pool.</div>`);
  }
}

// ---------- tabs / refresh / boot ----------
function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== "tab-" + tab));
  if (tab === "watchlist") renderWatchlist();
}

async function refreshAll(manual) {
  state.lastRefresh = Date.now();
  state.countdown = 60;
  await Promise.allSettled([loadMarket(), loadTrending(), loadNewPools(), refreshWatchlistPrices()]);
  $("#last-updated").textContent = "Last updated " + new Date(state.lastRefresh).toLocaleTimeString();
  if (manual) switchTab(state.tab);
}

document.addEventListener("DOMContentLoaded", () => {
  // Tabs
  document.querySelectorAll(".tab-btn").forEach((b) =>
    b.addEventListener("click", () => switchTab(b.dataset.tab)));
  // Row click (delegate) + star buttons
  document.addEventListener("click", (e) => {
    const star = e.target.closest("[data-act]");
    if (star) {
      e.stopPropagation();
      const row = star.closest("tr");
      if (star.dataset.act === "watch" || star.dataset.act === "unwatch") {
        const pool = row.dataset.pool, base = row.dataset.base, name = row.dataset.name;
        toggleWatch(pool, base, name, null);
      }
      return;
    }
    const row = e.target.closest("tr[data-pool]");
    if (row) openDetail(row.dataset.pool);
  });
  // Search
  $("#search-btn").addEventListener("click", runSearch);
  $("#search-input").addEventListener("keydown", (e) => { if (e.key === "Enter") runSearch(); });
  // Refresh
  $("#refresh-btn").addEventListener("click", () => refreshAll(true));
  // Optional API key (in-browser only, localStorage — never committed)
  const keyInput = $("#api-key-input");
  keyInput.value = getStoredApiKey();
  keyInput.addEventListener("change", () => {
    setStoredApiKey(keyInput.value.trim());
    refreshAll(true);
  });
  $("#detail-close").addEventListener("click", () => $("#detail").classList.add("hidden"));

  refreshAll(false);
  renderWatchlist();
  // Auto-refresh every 60s with countdown display
  setInterval(() => {
    state.countdown -= 1;
    $("#countdown").textContent = "Auto-refresh in " + state.countdown + "s";
    if (state.countdown <= 0) refreshAll(false);
  }, 1000);
});
