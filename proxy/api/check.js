// GET /api/check?addresses=a,b,c — batch live prices for the background
// checker (one call per check cycle, up to 30 addresses). Public
// GeckoTerminal multi-token endpoint, no key needed.
import { gt, send, handleError, isSolanaAddress } from './_lib.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return res.status(204).end();
  }
  const raw = (req.query.addresses || '').toString();
  const addresses = raw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30);
  if (!addresses.length) {
    return send(res, 400, { error: 'bad_query', detail: 'Pass ?addresses=<mint>,<mint>,... (max 30).' });
  }
  const bad = addresses.filter((a) => !isSolanaAddress(a));
  if (bad.length) {
    return send(res, 400, { error: 'bad_address', detail: `Invalid Solana address: ${bad[0]}` });
  }
  try {
    const data = await gt(`/networks/solana/tokens/multi/${addresses.join(',')}`);
    const tokens = (data.data || []).map((t) => {
      const a = t.attributes || {};
      return {
        address: a.address,
        name: a.name,
        symbol: a.symbol,
        price_usd: a.price_usd ? Number(a.price_usd) : null,
        total_reserve_usd: a.total_reserve_in_usd ? Number(a.total_reserve_in_usd) : null,
        volume_24h_usd: a.volume_usd && a.volume_usd.h24 ? Number(a.volume_usd.h24) : null,
      };
    });
    return send(res, 200, { tokens, fetched_at: new Date().toISOString() });
  } catch (err) {
    return handleError(res, err);
  }
}
