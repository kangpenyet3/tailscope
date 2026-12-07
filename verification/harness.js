// TailScope verification harness.
// Loads the ACTUAL app files (config.js, api.js, tailScore.js) into one
// shared vm context (same as <script> tags in the browser), then calls every
// endpoint the app uses against the LIVE APIs, validates the response shape
// against what the app's parsers expect, and runs computeTailScore on real
// live pool data. No mocks. Run: node verification/harness.js
// Output: verification/harness-output.json + console summary.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, "harness-output.json");

const ctx = vm.createContext({
  console,
  fetch,
  setTimeout,
  localStorage: undefined, // browser-only; config.js guards with try/catch
  module: { exports: {} },
  URL,
});
ctx.window = ctx;

for (const f of ["app/js/config.js", "app/js/api.js", "app/js/tailScore.js"]) {
  const code = fs.readFileSync(path.join(ROOT, f), "utf8");
  vm.runInContext(code, ctx, { filename: f });
}

const results = { startedAt: new Date().toISOString(), endpoints: {}, tailScoreSamples: [] };
let failures = 0;

async function check(name, fn, validate) {
  const t0 = Date.now();
  try {
    const data = await fn();
    const ms = Date.now() - t0;
    const problems = validate ? validate(data) : [];
    const ok = problems.length === 0;
    if (!ok) failures++;
    results.endpoints[name] = { ok, ms, problems, sample: JSON.stringify(data).slice(0, 500) };
    console.log(`${ok ? "PASS" : "FAIL"} ${name} (${ms}ms)${problems.length ? " — " + problems.join("; ") : ""}`);
    return data;
  } catch (err) {
    failures++;
    results.endpoints[name] = { ok: false, ms: Date.now() - t0, error: err.message };
    console.log(`FAIL ${name} — ${err.message}`);
    return null;
  }
}

function need(obj, pathStr, label) {
  const parts = pathStr.split(".");
  let cur = obj;
  for (const p of parts) {
    if (cur == null || !(p in cur)) return `${label}: missing ${pathStr}`;
    cur = cur[p];
  }
  return null;
}

(async () => {
  // 1. CoinGecko markets (market overview)
  const markets = await check("CG /coins/markets (majors)", () => ctx.getMarketOverview(), (d) => {
    const p = [];
    if (!Array.isArray(d) || d.length < 1) p.push("not a non-empty array");
    else {
      const sol = d.find((c) => c.id === "solana");
      if (!sol) p.push("solana missing");
      else ["current_price", "price_change_percentage_24h", "market_cap", "symbol"].forEach((k) => {
        const e = need(sol, k, "solana"); if (e) p.push(e);
      });
    }
    return p;
  });

  // 2. Trending pools
  const trending = await check("GT /networks/solana/trending_pools", () => ctx.getTrendingPools(), (d) => {
    const p = [];
    if (!Array.isArray(d?.data) || d.data.length === 0) return ["data empty"];
    const a = d.data[0].attributes;
    ["name", "address", "base_token_price_usd", "fdv_usd", "reserve_in_usd", "pool_created_at"].forEach((k) => {
      const e = need(a, k, "pool.attributes"); if (e) p.push(e);
    });
    if (!a.volume_usd?.h24) p.push("volume_usd.h24 missing");
    if (a.transactions?.h24?.buys == null) p.push("transactions.h24.buys missing");
    return p;
  });

  // 3. New pools
  await check("GT /networks/solana/new_pools", () => ctx.getNewPools(), (d) => {
    if (!Array.isArray(d?.data) || d.data.length === 0) return ["data empty"];
    return need(d.data[0].attributes, "pool_created_at", "pool.attributes") ? ["pool_created_at missing"] : [];
  });

  // Pick a real pool + token from trending for the deep-dive endpoints.
  // NOTE: pool `id` is "solana_<address>"; path params need the RAW address
  // (attributes.address), token mint comes from relationships.base_token.
  const pool0 = trending?.data?.[0];
  const poolAddr = pool0?.attributes?.address;
  const tokenAddr = (pool0?.relationships?.base_token?.data?.id || "").replace(/^solana_/, "");
  console.log(`Using live pool ${poolAddr} token ${tokenAddr} for deep-dive checks.`);

  // 4. Search pools
  await check("GT /search/pools?query=bonk", () => ctx.searchPools("bonk"), (d) => {
    if (!Array.isArray(d?.data) || d.data.length === 0) return ["data empty"];
    return [];
  });

  // 5. Token info (GT score)
  if (tokenAddr) {
    await check("GT /tokens/{address}/info", () => ctx.getTokenInfo(tokenAddr), (d) => {
      const p = [];
      const a = d?.data?.attributes;
      if (!a) return ["data.attributes missing"];
      ["name", "symbol", "decimals"].forEach((k) => { const e = need(a, k, "token"); if (e) p.push(e); });
      if (a.gt_score == null) p.push("gt_score missing (app tolerates, shown as loading)");
      return p;
    });
  }

  // 6. Token pools fallback (used when address search returns nothing)
  if (tokenAddr) {
    await check("GT /tokens/{address}/pools (fallback)", () => ctx.getTokenPools(tokenAddr), (d) => {
      if (!Array.isArray(d?.data)) return ["data not an array"];
      return [];
    });
  }

  // 7. Pool detail
  if (poolAddr) {
    await check("GT /pools/{address}?include=...", () => ctx.getPoolDetail(poolAddr), (d) => {
      const p = [];
      const a = d?.data?.attributes;
      if (!a) return ["data.attributes missing"];
      if (!Array.isArray(d.included) || d.included.length === 0) p.push("included (base/quote token, dex) empty");
      return p;
    });
  }

  // 8. OHLCV
  if (poolAddr) {
    await check("GT /pools/{address}/ohlcv/day", () => ctx.getPoolOhlcv(poolAddr, "day", 60), (d) => {
      const list = d?.data?.attributes?.ohlcv_list;
      if (!Array.isArray(list) || list.length === 0) return ["ohlcv_list empty"];
      if (!Array.isArray(list[0]) || list[0].length < 6) return ["ohlcv candle malformed"];
      return [];
    });
  }

  // 9. Trades
  if (poolAddr) {
    await check("GT /pools/{address}/trades", () => ctx.getPoolTrades(poolAddr), (d) => {
      if (!Array.isArray(d?.data)) return ["data not an array"];
      if (d.data.length > 0) {
        const ta = d.data[0].attributes;
        const missing = ["kind", "block_timestamp", "volume_in_usd", "tx_hash"]
          .filter((k) => ta?.[k] == null);
        if (missing.length) return ["trade missing: " + missing.join(", ")];
      }
      return [];
    });
  }

  // 10. Token price (watchlist refresh)
  if (tokenAddr) {
    await check("GT /simple/.../token_price/{address}", () => ctx.getTokenPrices([tokenAddr]), (d) => {
      const prices = d?.data?.attributes?.token_prices;
      if (!prices || !prices[tokenAddr]) return ["token_prices entry missing"];
      return [];
    });
  }

  // 11. Tail Score on REAL live data — top 5 trending pools
  if (trending?.data) {
    console.log("\nTail Score on live trending pools:");
    for (const p of trending.data.slice(0, 5)) {
      const s = ctx.computeTailScore(p.attributes);
      const row = {
        pool: p.id,
        name: p.attributes.name,
        price: p.attributes.base_token_price_usd,
        vol24h: p.attributes.volume_usd?.h24,
        fdv: p.attributes.fdv_usd,
        reserve: p.attributes.reserve_in_usd,
        score: s.total,
        label: ctx.scoreLabel(s.total),
        components: s.components.map((c) => `${c.key}=${c.score.toFixed(1)}/${c.max}`),
      };
      results.tailScoreSamples.push(row);
      console.log(`  ${s.total} (${row.label}) ${row.name} — ${row.components.join(" ")}`);
      if (!(s.total >= 0 && s.total <= 100)) { failures++; console.log("  FAIL score out of 0-100 range"); }
    }
  }

  // 12. Tail Score edge cases (unit checks on the same live-loaded code)
  const unitCases = [
    [{}, 0, "empty attrs -> 0-ish"],
    [{ volume_usd: { h24: 100000, h6: 25000 }, reserve_in_usd: 500000, fdv_usd: 1000000, transactions: { h24: { buys: 550, sells: 450 } }, pool_created_at: new Date(Date.now() - 3 * 864e5).toISOString() }, 55, "healthy pool -> mid/high"],
  ];
  for (const [attrs, minScore, label] of unitCases) {
    const s = ctx.computeTailScore(attrs);
    const ok = s.total >= minScore && s.total <= 100;
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} Tail Score unit: ${label} => ${s.total}`);
  }

  results.finishedAt = new Date().toISOString();
  results.failures = failures;
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED"} — full output: ${OUT}`);
  process.exit(failures === 0 ? 0 : 1);
})();
