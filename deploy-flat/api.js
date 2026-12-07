// TailScope — API client (single abstraction layer for all network calls).
// Every number shown in the UI comes from a live API response through here.
// No mock data anywhere. On HTTP 429 the caller gets a RateLimitError with
// a retry-after hint so the UI can show an honest backoff message instead
// of fake numbers.

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

class RateLimitError extends ApiError {
  constructor(retryAfterMs) {
    super("Rate limited (429). Please wait before retrying.", 429);
    this.name = "RateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

async function fetchJson(url, target) {
  let lastError = null;
  for (let attempt = 0; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    let res;
    try {
      res = await fetch(url, { headers: apiHeaders(target) });
    } catch (err) {
      lastError = new ApiError("Network error: " + err.message, 0);
      break;
    }
    if (res.ok) return await res.json();
    if (res.status === 429) {
      const retryAfter =
        parseInt(res.headers.get("Retry-After") || "", 10) * 1000 ||
        CONFIG.RETRY_AFTER_DEFAULT_MS;
      lastError = new RateLimitError(retryAfter);
      if (attempt < CONFIG.MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, retryAfter));
        continue;
      }
      break;
    }
    let detail = "";
    try {
      const body = await res.json();
      detail = body?.errors?.[0]?.detail || body?.status?.error_message || "";
    } catch {
      /* ignore parse errors */
    }
    lastError = new ApiError(
      `HTTP ${res.status}${detail ? " — " + detail : ""} for ${url}`,
      res.status,
    );
    break;
  }
  throw lastError;
}

const GT = CONFIG.GT_BASE;
const CG = CONFIG.CG_BASE;
const NET = CONFIG.NETWORK;

// --- CoinGecko public -------------------------------------------------------
async function getMarketOverview() {
  // Top Solana-ecosystem majors. Keyless, verified live 2 Dec 2026.
  const ids = [
    "solana",
    "jupiter-exchange-solana",
    "raydium",
    "pyth-network",
    "bonk",
    "helium",
    "wormhole",
    "jito-governance-token",
  ].join(",");
  const url =
    `${CG}/coins/markets?vs_currency=usd&ids=${ids}` +
    `&order=market_cap_desc&per_page=8&page=1&sparkline=false` +
    `&price_change_percentage=24h`;
  return fetchJson(url, "cg");
}

// --- GeckoTerminal public ---------------------------------------------------
async function getTrendingPools(page = 1) {
  return fetchJson(`${GT}/networks/${NET}/trending_pools?page=${page}`, "gt");
}

async function getNewPools(page = 1) {
  return fetchJson(`${GT}/networks/${NET}/new_pools?page=${page}`, "gt");
}

async function searchPools(query) {
  const url =
    `${GT}/search/pools?query=${encodeURIComponent(query)}` +
    `&network=${NET}&page=1`;
  return fetchJson(url, "gt");
}

async function getTokenInfo(tokenAddress) {
  return fetchJson(`${GT}/networks/${NET}/tokens/${tokenAddress}/info`, "gt");
}

async function getTokenPools(tokenAddress) {
  return fetchJson(`${GT}/networks/${NET}/tokens/${tokenAddress}/pools`, "gt");
}

async function getPoolDetail(poolAddress) {
  const url =
    `${GT}/networks/${NET}/pools/${poolAddress}` +
    `?include=base_token,quote_token,dex`;
  return fetchJson(url, "gt");
}

async function getPoolOhlcv(poolAddress, timeframe = "day", limit = 60) {
  const url =
    `${GT}/networks/${NET}/pools/${poolAddress}/ohlcv/${timeframe}` +
    `?aggregate=1&limit=${limit}`;
  return fetchJson(url, "gt");
}

async function getPoolTrades(poolAddress, page = 1) {
  return fetchJson(
    `${GT}/networks/${NET}/pools/${poolAddress}/trades?page=${page}`,
    "gt",
  );
}

async function getTokenPrices(tokenAddresses) {
  // tokenAddresses: array of mint addresses (comma-joined by the API).
  const joined = tokenAddresses.join(",");
  const url =
    `${GT}/simple/networks/${NET}/token_price/${joined}` +
    `?include_24hr_price_change=true`;
  return fetchJson(url, "gt");
}

if (typeof module !== "undefined") {
  module.exports = {
    ApiError,
    RateLimitError,
    fetchJson,
    getMarketOverview,
    getTrendingPools,
    getNewPools,
    searchPools,
    getTokenInfo,
    getTokenPools,
    getPoolDetail,
    getPoolOhlcv,
    getPoolTrades,
    getTokenPrices,
  };
}
