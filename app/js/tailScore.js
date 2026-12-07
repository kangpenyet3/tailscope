// TailScope — Tail Score (0–100), computed client-side from LIVE pool data.
// The formula is shown verbatim in the UI ("How the score works") so anyone
// can reproduce it from the same API response. No hidden inputs, no mock data.
//
// Components (max points in brackets):
//   1. Volume Momentum        [25]  h24 volume vs h6 volume, steady pace = 4x
//   2. Liquidity Depth        [25]  reserve (liquidity) vs FDV
//   3. Buy/Sell Balance       [20]  h24 buys share, ideal ~55% buys
//   4. Transaction Activity   [15]  log-scaled h24 transaction count
//   5. Pool Age               [15]  young-but-proven sweet spot, capped
//
// Inputs are taken from a GeckoTerminal pool object:
//   attributes.volume_usd.h24 / h6, reserve_in_usd, fdv_usd,
//   transactions.h24.buys / sells, pool_created_at.

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// 1. Volume momentum: r = h24 / h6. A token trading at a steady pace all day
//    has r ≈ 4. Score = 25 * r/4, capped at 25 (r >= 4 = full marks).
function volumeMomentumScore(h24, h6) {
  if (!h24 || h24 <= 0) return 0;
  if (!h6 || h6 <= 0) return 25; // all volume is older than 6h: not fading now
  return clamp(25 * (h24 / h6 / 4), 0, 25);
}

// 2. Liquidity depth: liq/fdv >= 0.20 = full marks (deep vs its valuation).
//    Score = 125 * (liq/fdv), capped at 25.
function liquidityDepthScore(reserveUsd, fdvUsd) {
  if (!reserveUsd || !fdvUsd || fdvUsd <= 0) return 0;
  return clamp(125 * (reserveUsd / fdvUsd), 0, 25);
}

// 3. Buy/sell balance: buy share b = buys / (buys + sells). Ideal 0.55.
//    Score = 20 - 40 * |b - 0.55|, floored at 0.
function buySellScore(buys, sells) {
  const total = (buys || 0) + (sells || 0);
  if (total === 0) return 0;
  const b = buys / total;
  return clamp(20 - 40 * Math.abs(b - 0.55), 0, 20);
}

// 4. Transaction activity: log scale, 10,000 h24 txns = full marks.
//    Score = 15 * log10(1 + txns) / log10(10001).
function activityScore(txns) {
  if (!txns || txns <= 0) return 0;
  return clamp((15 * Math.log10(1 + txns)) / Math.log10(10001), 0, 15);
}

// 5. Pool age: <1h = 5 (too new to judge); 1h–7d ramps 5 → 15;
//    >7d = 12 (mature — still solid, but no longer "fresh long-tail").
function ageScore(poolCreatedAt, nowMs = Date.now()) {
  if (!poolCreatedAt) return 0;
  const ageH = (nowMs - new Date(poolCreatedAt).getTime()) / 3600000;
  if (ageH < 0) return 0;
  if (ageH < 1) return 5;
  if (ageH <= 168) return 5 + (10 * ageH) / 168;
  return 12;
}

// Full breakdown. `poolAttrs` = pool.attributes from GeckoTerminal.
// Returns { total, components: [{key,label,score,max,detail}] }.
function computeTailScore(poolAttrs) {
  const vol = poolAttrs.volume_usd || {};
  const tx = poolAttrs.transactions || {};
  const h24 = tx.h24 || {};
  const components = [
    {
      key: "momentum",
      label: "Volume momentum (h24 vs h6)",
      max: 25,
      score: volumeMomentumScore(
        parseFloat(vol.h24) || 0,
        parseFloat(vol.h6) || 0,
      ),
      detail: `h24 $${fmtNum(parseFloat(vol.h24) || 0)} / h6 $${fmtNum(parseFloat(vol.h6) || 0)}`,
    },
    {
      key: "liquidity",
      label: "Liquidity depth (reserve vs FDV)",
      max: 25,
      score: liquidityDepthScore(
        parseFloat(poolAttrs.reserve_in_usd) || 0,
        parseFloat(poolAttrs.fdv_usd) || 0,
      ),
      detail: `reserve $${fmtNum(parseFloat(poolAttrs.reserve_in_usd) || 0)} / FDV $${fmtNum(parseFloat(poolAttrs.fdv_usd) || 0)}`,
    },
    {
      key: "buysell",
      label: "Buy/sell balance (h24)",
      max: 20,
      score: buySellScore(h24.buys || 0, h24.sells || 0),
      detail: `${h24.buys || 0} buys / ${h24.sells || 0} sells`,
    },
    {
      key: "activity",
      label: "Transaction activity (h24)",
      max: 15,
      score: activityScore(
        (h24.buys || 0) + (h24.sells || 0),
      ),
      detail: `${(h24.buys || 0) + (h24.sells || 0)} txns in 24h`,
    },
    {
      key: "age",
      label: "Pool age",
      max: 15,
      score: ageScore(poolAttrs.pool_created_at),
      detail: poolAttrs.pool_created_at
        ? `created ${poolAttrs.pool_created_at}`
        : "unknown",
    },
  ];
  const total = components.reduce((s, c) => s + c.score, 0);
  return { total: Math.round(total * 10) / 10, components };
}

function scoreLabel(total) {
  if (total >= 75) return "Strong";
  if (total >= 55) return "Watch";
  if (total >= 35) return "Speculative";
  return "High risk";
}

function fmtNum(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(Math.round(n));
}

if (typeof module !== "undefined") {
  module.exports = {
    computeTailScore,
    volumeMomentumScore,
    liquidityDepthScore,
    buySellScore,
    activityScore,
    ageScore,
    scoreLabel,
  };
}
