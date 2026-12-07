// New-alert flow: search (name/symbol or pasted mint) → token detail →
// threshold form → save. Holder alerts are only offered when the proxy
// reports Pro holder data; otherwise the option is disabled honestly.
import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useToast } from 'heroui-native/toast'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'

import {
  activationAtom,
  addAlert,
  ALERT_TYPE_LABELS,
  setProAvailable,
  type AlertType,
} from '@/features/alerts/data-access/alerts-store'
import {
  fetchToken,
  fetchTokenInfo,
  isSolanaAddress,
  ProxyError,
  searchTokens,
  type ProxyTokenSummary,
  type TokenInfo,
  type TokenSnapshot,
} from '@/features/alerts/data-access/proxy-client'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { ShellUiPageHeader } from '@/features/shell/ui/shell-ui-page-header'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { formatCompact, formatCount, formatPct, formatUsd } from '@/features/alerts/util/format'

const ALERT_TYPES: AlertType[] = ['price_above', 'price_below', 'liquidity_below', 'holders_above']

// Real label for the threshold input (DESIGN-REVIEW.md §4 item 7) — the
// placeholder alone is not a label: it disappears the moment the user types.
const THRESHOLD_LABELS: Record<AlertType, string> = {
  holders_above: 'Alert when holder count goes above',
  liquidity_below: 'Alert when liquidity falls below (USD)',
  price_above: 'Alert when price goes above (USD)',
  price_below: 'Alert when price goes below (USD)',
}

function defaultThreshold(type: AlertType, snapshot: TokenSnapshot | null, info: TokenInfo | null): string {
  if (!snapshot) {
    return ''
  }
  switch (type) {
    case 'price_above':
      return snapshot.price_usd !== null ? String(roundForInput(snapshot.price_usd * 1.1)) : ''
    case 'price_below':
      return snapshot.price_usd !== null ? String(roundForInput(snapshot.price_usd * 0.9)) : ''
    case 'liquidity_below':
      return snapshot.total_reserve_usd !== null ? String(Math.round(snapshot.total_reserve_usd * 0.5)) : ''
    case 'holders_above':
      return info?.holders_count !== null && info?.holders_count !== undefined
        ? String(Math.round(info.holders_count * 1.1))
        : ''
  }
}

function roundForInput(value: number): number {
  if (value >= 1) {
    return Math.round(value * 100) / 100
  }
  if (value >= 0.01) {
    return Math.round(value * 10000) / 10000
  }
  return Number(value.toPrecision(3))
}

export function NewAlertFeature() {
  const router = useRouter()
  const { toast } = useToast()
  const wallet = useMobileWallet()
  const { account } = wallet
  const { mutedColor } = useTheme()
  const activation = useStore(activationAtom)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ProxyTokenSummary[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [selected, setSelected] = useState<ProxyTokenSummary | null>(null)
  const [snapshot, setSnapshot] = useState<TokenSnapshot | null>(null)
  const [info, setInfo] = useState<TokenInfo | null>(null)
  const [holdersUnavailable, setHoldersUnavailable] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [type, setType] = useState<AlertType>('price_above')
  const [threshold, setThreshold] = useState('')
  const [saving, setSaving] = useState(false)

  const address = account ? String(account.address) : null
  const isActivated = Boolean(activation && address && activation.walletAddress === address)
  const thresholdValue = useMemo(() => Number(threshold), [threshold])
  const thresholdValid = threshold.trim() !== '' && Number.isFinite(thresholdValue) && thresholdValue > 0
  const holdersDisabled = holdersUnavailable || info === null

  // Sequence guard (v1.0.1): the debounced effect fires one search per
  // query, but in-flight promises are never cancelled — a later empty
  // result (keyless path returns an empty 200 when rate-limited) used to
  // overwrite good results and flip the list to "not found". Only the
  // latest query's response may update results / error / spinner.
  const searchSeq = useRef(0)

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      return
    }
    const timer = setTimeout(() => {
      const seq = ++searchSeq.current
      void searchTokens(q)
        .then((result) => {
          if (seq !== searchSeq.current) {
            return
          }
          if (result.mode === 'pro') {
            setProAvailable(true)
          } else if (result.mode === 'keyless') {
            setProAvailable(false)
          }
          setResults(result.tokens)
          setSearchError(result.tokens.length === 0 ? 'No Solana token found for that search.' : null)
        })
        .catch((error: unknown) => {
          if (seq !== searchSeq.current) {
            return
          }
          setResults([])
          setSearchError(error instanceof Error ? error.message : 'Search failed — try again.')
        })
        .finally(() => {
          if (seq === searchSeq.current) {
            setSearching(false)
          }
        })
    }, 500)
    return () => clearTimeout(timer)
  }, [query])

  async function selectToken(token: ProxyTokenSummary) {
    setSelected(token)
    setSnapshot(null)
    setInfo(null)
    setHoldersUnavailable(false)
    setLoadingDetail(true)
    try {
      const snap = await fetchToken(token.address)
      setSnapshot(snap)
      setThreshold(defaultThreshold(type, snap, null))
      try {
        const tokenInfo = await fetchTokenInfo(token.address)
        setInfo(tokenInfo)
      } catch (error) {
        if (error instanceof ProxyError && error.code === 'pro_key_not_configured') {
          setHoldersUnavailable(true)
        }
      }
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Could not load that token.')
    } finally {
      setLoadingDetail(false)
    }
  }

  function changeType(next: AlertType) {
    setType(next)
    setThreshold(defaultThreshold(next, snapshot, info))
  }

  function save() {
    if (!selected || !snapshot || !thresholdValid || !isActivated || saving) {
      return
    }
    setSaving(true)
    try {
      addAlert({
        mint: selected.address,
        name: snapshot.name,
        symbol: snapshot.symbol,
        threshold: thresholdValue,
        type,
      })
      toast.show({
        description:
          'It will be checked about every 15 minutes in the background — or tap Check now for an instant check.',
        label: 'Alert created',
        placement: 'bottom',
        variant: 'success',
      })
      router.back()
    } finally {
      setSaving(false)
    }
  }

  return (
    <ShellUiPage>
      <ShellUiPageHeader
        description="Search any Solana token, then set the threshold that should wake your phone."
        title="New alert"
      />
      <Input
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={(value) => {
          setQuery(value)
          if (value.trim().length < 2) {
            setResults([])
            setSearchError(null)
            setSearching(false)
          } else {
            setSearching(true)
          }
          setSelected(null)
          setSnapshot(null)
        }}
        placeholder="Search name, symbol, or paste a mint address"
        value={query}
      />
      {searching ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator color={mutedColor} size="small" />
          <Text className="text-sm text-neutral-600 dark:text-neutral-300">Searching…</Text>
        </View>
      ) : null}
      {searchError ? <Text className="text-sm text-red-600 dark:text-red-400">{searchError}</Text> : null}
      {results.map((token) => (
        <Pressable key={token.address} onPress={() => void selectToken(token)}>
          <Card
            className={`w-full p-4 ${selected?.address === token.address ? 'border-[#4D7C0F] bg-[#8DC63F]/10 dark:border-[#8DC63F] dark:bg-[#8DC63F]/10' : ''}`}
          >
            <Card.Body className="gap-1">
              <Text className="text-base font-bold text-neutral-900 dark:text-white">
                {token.symbol ?? token.name ?? 'Token'}
              </Text>
              <Text className="text-sm tabular-nums text-neutral-600 dark:text-neutral-300">
                {token.name ?? ''} · {token.price_usd !== null ? formatUsd(token.price_usd) : 'price —'}
                {token.change_24h_pct !== null && token.change_24h_pct !== undefined
                  ? ` (${formatPct(token.change_24h_pct)})`
                  : ''}
              </Text>
              <Text className="text-xs text-neutral-500 dark:text-neutral-400">{ellipsify(token.address)}</Text>
            </Card.Body>
          </Card>
        </Pressable>
      ))}
      {selected && loadingDetail ? (
        <View className="flex-row items-center gap-2">
          <ActivityIndicator color={mutedColor} size="small" />
          <Text className="text-sm text-neutral-600 dark:text-neutral-300">Loading token data…</Text>
        </View>
      ) : null}
      {selected && snapshot ? (
        <Card className="w-full p-4">
          <Card.Body className="gap-2">
            <Card.Title className="text-xl font-bold">{snapshot.symbol ?? snapshot.name ?? 'Token'}</Card.Title>
            <View className="flex-row gap-3">
              <View className="flex-1 gap-0.5">
                <Text className="text-xs text-neutral-500 dark:text-neutral-400">Price</Text>
                <Text className="text-base font-semibold tabular-nums text-neutral-900 dark:text-white">
                  {formatUsd(snapshot.price_usd)}
                </Text>
                <Text className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  {formatPct(snapshot.price_change_24h_pct)} (24h)
                </Text>
              </View>
              <View className="flex-1 gap-0.5">
                <Text className="text-xs text-neutral-500 dark:text-neutral-400">Liquidity</Text>
                <Text className="text-base font-semibold tabular-nums text-neutral-900 dark:text-white">
                  {formatCompact(snapshot.total_reserve_usd)}
                </Text>
                <Text className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  24h volume {formatCompact(snapshot.volume_24h_usd)}
                </Text>
              </View>
            </View>
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">
              Top pool:{' '}
              {snapshot.top_pool
                ? `${snapshot.top_pool.dex ?? 'DEX'} — ${formatCompact(snapshot.top_pool.reserve_usd)}`
                : '—'}{' '}
              · {snapshot.pool_count} pool{snapshot.pool_count === 1 ? '' : 's'}
            </Text>
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">
              Holders:{' '}
              {info?.holders_count !== null && info?.holders_count !== undefined
                ? `${formatCount(info.holders_count)}${info.top_10_pct !== null ? ` (top 10 hold ${info.top_10_pct.toFixed(1)}%)` : ''}`
                : holdersUnavailable
                  ? 'unavailable — holder data needs the CoinGecko Pro key on the proxy'
                  : 'loading…'}
            </Text>
            <Text className="text-xs text-neutral-500 dark:text-neutral-400">Fetched {snapshot.fetched_at}</Text>
            <View className="mt-2 gap-2">
              <Text className="text-base font-semibold text-neutral-900 dark:text-white">Alert when…</Text>
              <View className="flex-row flex-wrap gap-2">
                {ALERT_TYPES.map((t) => {
                  const disabled = t === 'holders_above' && holdersDisabled
                  const active = type === t
                  return (
                    <Pressable
                      key={t}
                      disabled={disabled}
                      onPress={() => changeType(t)}
                      style={{ opacity: disabled ? 0.4 : 1 }}
                    >
                      <View
                        className={`rounded-full px-3 py-2 ${active ? 'bg-[#8DC63F]' : 'bg-neutral-200 dark:bg-neutral-800'}`}
                      >
                        <Text className={active ? 'font-semibold text-[#1A2E05]' : 'text-neutral-900 dark:text-white'}>
                          {ALERT_TYPE_LABELS[t]}
                        </Text>
                      </View>
                    </Pressable>
                  )
                })}
              </View>
              {type === 'holders_above' && holdersDisabled ? (
                <Text className="text-sm text-amber-600 dark:text-amber-400">
                  Holder alerts need holder data from the CoinGecko Pro key, which is not configured on the proxy yet.
                </Text>
              ) : null}
              <View className="gap-1">
                <Text className="text-sm font-semibold text-neutral-900 dark:text-white">{THRESHOLD_LABELS[type]}</Text>
                <Input
                  keyboardType="decimal-pad"
                  onChangeText={setThreshold}
                  placeholder={type === 'holders_above' ? 'Holder count' : 'Threshold in USD'}
                  value={threshold}
                />
              </View>
              {!isActivated ? (
                <Text className="text-sm text-amber-600 dark:text-amber-400">
                  Connect your wallet and sign once on the Alerts tab before saving.
                </Text>
              ) : null}
              <Button isDisabled={!thresholdValid || !isActivated || saving} onPress={save}>
                {saving ? 'Saving…' : 'Create alert'}
              </Button>
              <Button variant="outline" onPress={() => router.back()}>
                Cancel
              </Button>
            </View>
          </Card.Body>
        </Card>
      ) : null}
      <Text className="text-xs leading-5 text-neutral-500 dark:text-neutral-400">
        Market data: CoinGecko / GeckoTerminal, via the LongTail proxy. Tip: for a fast demo, set a price alert just
        above the live price — it fires on the next check.
      </Text>
      {isSolanaAddress(query.trim()) && !selected ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-300">
          That looks like a mint address — tap the result above to load it.
        </Text>
      ) : null}
    </ShellUiPage>
  )
}
