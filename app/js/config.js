// TailScope — API layer config
// KEYLESS by design. All data comes from the free public endpoints of
// GeckoTerminal (api.geckoterminal.com/api/v2) and CoinGecko
// (api.coingecko.com/api/v3). No API key is required anywhere.
//
// Optional Analyst key support: a user MAY paste a CoinGecko API key in the
// in-browser settings field. It is stored ONLY in localStorage
// (key: "tailscope_api_key") and is NEVER written to any file, NEVER
// committed, and NEVER sent anywhere except as a request header to the
// CoinGecko / GeckoTerminal APIs. Leave it empty and everything works.

const CONFIG = {
  GT_BASE: "https://api.geckoterminal.com/api/v2",
  CG_BASE: "https://api.coingecko.com/api/v3",
  NETWORK: "solana",
  // GeckoTerminal public rate limit is generous, but we still back off on 429.
  RETRY_AFTER_DEFAULT_MS: 10000,
  MAX_RETRIES: 1,
  REFRESH_INTERVAL_MS: 60000,
  ATTRIBUTION: "Data by CoinGecko API",
};

function getStoredApiKey() {
  try {
    return localStorage.getItem("tailscope_api_key") || "";
  } catch {
    return "";
  }
}

function setStoredApiKey(key) {
  try {
    if (key) localStorage.setItem("tailscope_api_key", key);
    else localStorage.removeItem("tailscope_api_key");
  } catch {
    // storage unavailable (private mode) — key simply won't persist
  }
}

// Headers for a request. Key (if the user supplied one in-browser) is sent
// as x-cg-pro-api-key to GeckoTerminal and x-cg-demo-api-key to CoinGecko
// public. Without a key these headers are omitted entirely.
function apiHeaders(target) {
  const headers = { Accept: "application/json" };
  const key = getStoredApiKey();
  if (key) {
    if (target === "gt") headers["x-cg-pro-api-key"] = key;
    else headers["x-cg-demo-api-key"] = key;
  }
  return headers;
}

if (typeof module !== "undefined") {
  module.exports = { CONFIG, getStoredApiKey, setStoredApiKey, apiHeaders };
}
