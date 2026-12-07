// Pure alert evaluation, shared by the foreground "Check now" button and
// the background task. One batch /api/check call covers every active alert;
// holder alerts need /api/token-info (Pro key) and are skipped honestly
// when that endpoint answers 503.
import type { AlertItem } from './alerts-store'
import { ProxyError, fetchCheckBatch, fetchTokenInfo } from './proxy-client'

export interface TriggeredAlert {
  alert: AlertItem
  value: number
}

export interface CheckResult {
  checked: number
  triggered: TriggeredAlert[]
  /** True when at least one holder alert could not be evaluated (no Pro key). */
  holdersUnavailable: boolean
  /** Mints that no longer resolve on GeckoTerminal (delisted / dead pools). */
  missing: string[]
}

function evaluate(
  alert: AlertItem,
  price: number | null,
  reserve: number | null,
  holders: number | null,
): number | null {
  switch (alert.type) {
    case 'price_above':
      return price !== null && price >= alert.threshold ? price : null
    case 'price_below':
      return price !== null && price <= alert.threshold ? price : null
    case 'liquidity_below':
      return reserve !== null && reserve <= alert.threshold ? reserve : null
    case 'holders_above':
      return holders !== null && holders >= alert.threshold ? holders : null
  }
}

export async function runAlertCheck(activeAlerts: AlertItem[]): Promise<CheckResult> {
  const result: CheckResult = { checked: 0, holdersUnavailable: false, missing: [], triggered: [] }
  if (activeAlerts.length === 0) {
    return result
  }

  const mints = [...new Set(activeAlerts.map((a) => a.mint))]
  const batch = await fetchCheckBatch(mints)
  const byMint = new Map(batch.tokens.map((t) => [t.address, t]))
  result.checked = batch.tokens.length

  const holderAlerts = activeAlerts.filter((a) => a.type === 'holders_above')
  const holderCounts = new Map<string, number | null>()
  if (holderAlerts.length > 0) {
    for (const mint of [...new Set(holderAlerts.map((a) => a.mint))]) {
      try {
        const info = await fetchTokenInfo(mint)
        holderCounts.set(mint, info.holders_count)
      } catch (error) {
        if (error instanceof ProxyError && error.code === 'pro_key_not_configured') {
          result.holdersUnavailable = true
          holderCounts.set(mint, null)
        } else {
          throw error
        }
      }
    }
  }

  for (const alert of activeAlerts) {
    const snapshot = byMint.get(alert.mint)
    if (!snapshot) {
      // Vanished token (delisted / dead pool): say so instead of silently
      // skipping it and reporting "0 triggered". One entry per mint.
      if (!result.missing.includes(alert.mint)) {
        result.missing.push(alert.mint)
      }
      continue
    }
    const value = evaluate(alert, snapshot.price_usd, snapshot.total_reserve_usd, holderCounts.get(alert.mint) ?? null)
    if (value !== null) {
      result.triggered.push({ alert, value })
    }
  }

  return result
}
