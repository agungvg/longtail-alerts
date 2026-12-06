// GET /api/search?q=<query> — find Solana tokens by name/symbol, or resolve a
// pasted mint address directly.
//  - Mint address query: resolved via public GeckoTerminal (no key needed).
//  - Name/symbol query WITH the Pro key: CoinGecko /onchain/search/pools
//    (Analyst plan), which covers the long tail.
//  - Name/symbol query WITHOUT the key: keyless CoinGecko /search + per-coin
//    platform lookup (established coins only — fresh long-tail tokens need a
//    pasted mint address until the Pro key is configured).
import { gt, pro, send, handleError, isSolanaAddress, hasProKey } from './_lib.js';

const CG_PUBLIC = 'https://api.coingecko.com/api/v3';

async function searchPro(q) {
  const data = await pro(`/onchain/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`);
  const seen = new Set();
  const tokens = [];
  for (const p of data.data || []) {
    const a = p.attributes || {};
    const rel = (p.relationships && p.relationships.base_token && p.relationships.base_token.data) || {};
    const mint = (rel.id || '').replace(/^solana_/, '');
    if (!mint || seen.has(mint)) continue;
    seen.add(mint);
    const pairName = a.name || '';
    tokens.push({
      address: mint,
      name: pairName.split(' / ')[0] || null,
      symbol: pairName.split(' / ')[0] || null,
      pair_name: pairName,
      pool_address: a.address,
      price_usd: a.base_token_price_usd ? Number(a.base_token_price_usd) : null,
      change_24h_pct: a.price_change_percentage && a.price_change_percentage.h24 != null
        ? Number(a.price_change_percentage.h24) : null,
      fdv_usd: a.fdv_usd ? Number(a.fdv_usd) : null,
      reserve_usd: a.reserve_in_usd ? Number(a.reserve_in_usd) : null,
    });
    if (tokens.length >= 10) break;
  }
  return tokens;
}

async function searchKeyless(q) {
  const res = await fetch(`${CG_PUBLIC}/search?query=${encodeURIComponent(q)}`);
  if (!res.ok) {
    const err = new Error(`upstream ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const coins = (data.coins || []).slice(0, 5);
  const tokens = [];
  await Promise.all(coins.map(async (c) => {
    try {
      const r = await fetch(`${CG_PUBLIC}/coins/${encodeURIComponent(c.id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`);
      if (!r.ok) return;
      const d = await r.json();
      const mint = d.platforms && d.platforms.solana;
      if (mint && isSolanaAddress(mint)) {
        tokens.push({ address: mint, name: d.name, symbol: (d.symbol || '').toUpperCase(), coingecko_coin_id: d.id });
      }
    } catch (_) { /* one coin failing must not fail the search */ }
  }));
  return tokens;
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return res.status(204).end();
  }
  const q = (req.query.q || '').toString().trim();
  if (!q || q.length < 2) {
    return send(res, 400, { error: 'bad_query', detail: 'Pass ?q= with at least 2 characters.' });
  }
  try {
    // A pasted mint address resolves directly, no key needed.
    if (isSolanaAddress(q)) {
      const data = await gt(`/networks/solana/tokens/${q}`);
      const a = (data.data && data.data.attributes) || {};
      return send(res, 200, {
        query: q, mode: 'address',
        tokens: [{ address: q, name: a.name, symbol: a.symbol, price_usd: a.price_usd ? Number(a.price_usd) : null }],
      });
    }
    const mode = hasProKey() ? 'pro' : 'keyless';
    const tokens = hasProKey() ? await searchPro(q) : await searchKeyless(q);
    return send(res, 200, { query: q, mode, tokens });
  } catch (err) {
    return handleError(res, err);
  }
}
