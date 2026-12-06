// GET /api/token-info?address=<solana mint> — holder + security data.
// CoinGecko Pro only (Analyst plan): /onchain token info. Requires the
// COINGECKO_API_KEY env var on the Vercel project. Without it, returns 503
// with pro_key_not_configured — the app then disables holder alerts honestly
// instead of guessing.
import { pro, send, handleError, isSolanaAddress, hasProKey } from './_lib.js';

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
  if (!hasProKey()) {
    return send(res, 503, { error: 'pro_key_not_configured', detail: 'Holder/security data needs the CoinGecko Pro key, which is not configured on this proxy.' });
  }
  try {
    const data = await pro(`/onchain/networks/solana/tokens/${address}/info`);
    const d = data.data || {};
    const a = d.attributes || {};
    // Verified live 2026-12-06 (USDC): holders live under attributes.holders
    // { count, distribution_percentage: { top_10: "38.9471", ... } }.
    const holders = a.holders || {};
    const dist = holders.distribution_percentage || {};
    return send(res, 200, {
      address,
      holders_count: typeof holders.count === 'number' ? holders.count : null,
      top_10_pct: dist.top_10 != null ? Number(dist.top_10) : null,
      mint_authority: a.mint_authority ?? null,
      freeze_authority: a.freeze_authority ?? null,
      honeypot: a.is_honeypot ?? null,
      gt_score: a.gt_score ?? null,
      fetched_at: new Date().toISOString(),
    });
  } catch (err) {
    if (err && err.status === 404) {
      return send(res, 404, { error: 'token_not_found', detail: 'No token info found for that address.' });
    }
    return handleError(res, err);
  }
}
