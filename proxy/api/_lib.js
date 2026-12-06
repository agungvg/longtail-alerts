// Shared helpers for the LongTail Alerts proxy.
// Public market data only. The CoinGecko Analyst key is NEVER in this repo:
// it is read from the COINGECKO_API_KEY env var (Vercel dashboard) when set,
// and only then are Pro endpoints used. Without it, everything below falls
// back to the public GeckoTerminal API (no key needed).

const GT = 'https://api.geckoterminal.com/api/v2';
const PRO = 'https://pro-api.coingecko.com/api/v3';

const cache = new Map(); // url -> { at, body } — 30s TTL, per warm instance
const TTL_MS = 30_000;

export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function send(res, status, obj) {
  cors(res);
  res.status(status).json({ source: 'CoinGecko / GeckoTerminal', ...obj });
}

function cachedGet(url, headers = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.body);
  return fetch(url, { headers }).then(async (r) => {
    if (!r.ok) {
      const text = await r.text().catch(() => '');
      const err = new Error(`upstream ${r.status}`);
      err.status = r.status;
      err.body = text.slice(0, 500);
      throw err;
    }
    const body = await r.json();
    cache.set(url, { at: Date.now(), body });
    return body;
  });
}

export function gt(path) {
  return cachedGet(`${GT}${path}`);
}

export function pro(path) {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    const err = new Error('pro_key_not_configured');
    err.status = 503;
    throw err;
  }
  return cachedGet(`${PRO}${path}`, { 'x-cg-pro-api-key': key });
}

export function hasProKey() {
  return Boolean(process.env.COINGECKO_API_KEY);
}

export function handleError(res, err) {
  if (err && err.status === 503 && err.message === 'pro_key_not_configured') {
    return send(res, 503, { error: 'pro_key_not_configured', detail: 'Holder/security data needs the CoinGecko Pro key, which is not configured on this proxy.' });
  }
  if (err && err.status === 429) {
    return send(res, 429, { error: 'rate_limited', detail: 'CoinGecko rate limit hit — retry in a minute.' });
  }
  const status = (err && err.status) || 502;
  return send(res, status, { error: 'upstream_error', detail: (err && err.message) || 'upstream request failed' });
}

export function isSolanaAddress(addr) {
  return typeof addr === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim());
}
