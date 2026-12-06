// Typed client for the LongTail Alerts proxy (Vercel).
// The proxy fronts CoinGecko / GeckoTerminal so the CoinGecko API key never
// ships in the APK. Without the Pro key configured on the proxy, search is
// keyless (established coins only) and /api/token-info answers 503 — the app
// must handle that honestly instead of guessing holder data.
export const PROXY_BASE_URL = 'https://longtail-alerts-proxy.vercel.app'

export interface ProxyTokenSummary {
  address: string
  name: string | null
  symbol: string | null
  price_usd: number | null
  change_24h_pct?: number | null
  fdv_usd?: number | null
  reserve_usd?: number | null
  pool_address?: string | null
  pair_name?: string | null
  coingecko_coin_id?: string | null
}

export interface ProxyPool {
  address: string
  name: string
  dex: string | null
  reserve_usd: number | null
  price_usd: number | null
  volume_24h_usd: number | null
  txns_24h: { buys: number; sells: number } | null
  pool_created_at: string | null
  change_24h_pct: number | null
}

export interface TokenSnapshot {
  address: string
  name: string | null
  symbol: string | null
  decimals: number | null
  price_usd: number | null
  price_change_24h_pct: number | null
  fdv_usd: number | null
  market_cap_usd: number | null
  total_reserve_usd: number | null
  volume_24h_usd: number | null
  top_pool: ProxyPool | null
  pool_count: number
  pools: ProxyPool[]
  fetched_at: string
}

export interface CheckToken {
  address: string
  name: string | null
  symbol: string | null
  price_usd: number | null
  total_reserve_usd: number | null
  volume_24h_usd: number | null
}

export interface TokenInfo {
  address: string
  holders_count: number | null
  top_10_pct: number | null
  mint_authority: string | null
  freeze_authority: string | null
  honeypot: string | null
  gt_score: number | null
  fetched_at: string
}

export class ProxyError extends Error {
  code: string
  status: number

  constructor(code: string, status: number, message: string) {
    super(message)
    this.code = code
    this.status = status
  }
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${PROXY_BASE_URL}${path}`)
  const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string }
  if (!res.ok) {
    throw new ProxyError(
      body.error ?? 'upstream_error',
      res.status,
      body.detail ?? `Proxy request failed (${res.status})`,
    )
  }
  return body as T
}

export interface SearchResult {
  query: string
  mode: 'pro' | 'keyless' | 'address'
  tokens: ProxyTokenSummary[]
}

export function searchTokens(query: string): Promise<SearchResult> {
  return getJson<SearchResult>(`/api/search?q=${encodeURIComponent(query.trim())}`)
}

export function fetchToken(address: string): Promise<TokenSnapshot> {
  return getJson<TokenSnapshot>(`/api/token?address=${encodeURIComponent(address.trim())}`)
}

export function fetchCheckBatch(addresses: string[]): Promise<{ tokens: CheckToken[]; fetched_at: string }> {
  return getJson<{ tokens: CheckToken[]; fetched_at: string }>(
    `/api/check?addresses=${addresses.map((a) => encodeURIComponent(a)).join(',')}`,
  )
}

export function fetchTokenInfo(address: string): Promise<TokenInfo> {
  return getJson<TokenInfo>(`/api/token-info?address=${encodeURIComponent(address.trim())}`)
}

export function isSolanaAddress(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim())
}
