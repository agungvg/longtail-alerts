// GET /api/token?address=<solana mint> — live token snapshot for one token:
// price, 24h change, FDV/market cap, total reserve (liquidity), 24h volume,
// top pool + pool count. Public GeckoTerminal, no key needed.
import { gt, send, handleError, isSolanaAddress } from './_lib.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return res.status(204).end();
  }
  const address = (req.query.address || '').toString().trim();
  if (!isSolanaAddress(address)) {
    return send(res, 400, { error: 'bad_address', detail: 'Pass a valid Solana mint address as ?address=.' });
  }
  try {
    const [token, pools] = await Promise.all([
      gt(`/networks/solana/tokens/${address}`),
      gt(`/networks/solana/tokens/${address}/pools?page=1`),
    ]);
    const a = (token.data && token.data.attributes) || {};
    const poolList = (pools.data || []).map((p) => {
      const pa = p.attributes || {};
      return {
        address: pa.address,
        name: pa.name,
        dex: (p.relationships && p.relationships.dex && p.relationships.dex.data && p.relationships.dex.data.id) || null,
        reserve_usd: pa.reserve_in_usd ? Number(pa.reserve_in_usd) : null,
        price_usd: pa.base_token_price_usd ? Number(pa.base_token_price_usd) : null,
        volume_24h_usd: pa.volume_usd && pa.volume_usd.h24 ? Number(pa.volume_usd.h24) : null,
        txns_24h: pa.transactions && pa.transactions.h24 ? pa.transactions.h24 : null,
        pool_created_at: pa.pool_created_at || null,
        change_24h_pct:
          pa.price_change_percentage && pa.price_change_percentage.h24 != null
            ? Number(pa.price_change_percentage.h24) : null,
      };
    });
    const topPool = poolList[0] || null;
    // NOTE (verified live): the token object has NO price_change_percentage —
    // the 24h change lives on the pool (attributes.price_change_percentage.h24).
    const change24h =
      topPool && topPool.change_24h_pct != null ? topPool.change_24h_pct : null;
    return send(res, 200, {
      address,
      name: a.name,
      symbol: a.symbol,
      decimals: a.decimals,
      price_usd: a.price_usd ? Number(a.price_usd) : null,
      price_change_24h_pct: change24h,
      fdv_usd: a.fdv_usd ? Number(a.fdv_usd) : null,
      market_cap_usd: a.market_cap_usd ? Number(a.market_cap_usd) : null,
      total_reserve_usd: a.total_reserve_in_usd ? Number(a.total_reserve_in_usd) : null,
      volume_24h_usd: a.volume_usd && a.volume_usd.h24 ? Number(a.volume_usd.h24) : null,
      top_pool: topPool,
      pool_count: poolList.length,
      pools: poolList.slice(0, 5),
      fetched_at: new Date().toISOString(),
    });
  } catch (err) {
    if (err && err.status === 404) {
      return send(res, 404, { error: 'token_not_found', detail: 'No Solana token found for that address on GeckoTerminal.' });
    }
    return handleError(res, err);
  }
}
