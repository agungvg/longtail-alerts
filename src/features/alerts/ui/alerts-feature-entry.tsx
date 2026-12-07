// Alerts tab home: activation card, Check now / Test notification actions,
// the alert list (active + triggered history), and honest notes about the
// ~15 min background cadence and the data source.
import Ionicons from '@expo/vector-icons/Ionicons'
import { useStore } from '@nanostores/react'
import { useMutation } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Link } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { useToast } from 'heroui-native/toast'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import { ensureBackgroundTask, type BackgroundTaskState } from '@/features/alerts/data-access/background-task'
import { runAlertCheck } from '@/features/alerts/data-access/alert-check'
import {
  activationAtom,
  alertsAtom,
  deleteAlert,
  describeAlert,
  markAlertTriggered,
  proAvailableAtom,
  setAlertActive,
  updateAlertLastValues,
  type AlertItem,
} from '@/features/alerts/data-access/alerts-store'
import {
  requestNotificationPermission,
  sendAlertNotification,
  sendTestNotification,
} from '@/features/alerts/data-access/notifications'
import { fetchCheckBatch } from '@/features/alerts/data-access/proxy-client'
import { ActivationCard } from '@/features/alerts/ui/activation-card'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { ShellUiPageHeader } from '@/features/shell/ui/shell-ui-page-header'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { formatCompact, formatCount, formatUsd, timeAgo } from '@/features/alerts/util/format'

const BACKGROUND_TASK_LABELS: Record<BackgroundTaskState, string> = {
  denied: 'Background checks are denied by the OS — enable them in system settings.',
  error: 'Background checks could not be registered on this device.',
  registered: 'Background checks run about every 15 min (Android minimum).',
  restricted: 'Background checks are restricted on this device.',
  unavailable: 'Background checks are unavailable on this device.',
}

function AlertRow({ alert }: { alert: AlertItem }) {
  const status = alert.triggeredAt ? 'Triggered' : alert.active ? 'Active' : 'Paused'
  // Status as a soft pill (DESIGN-REVIEW.md §4 item 4): darker semantic tones
  // in light mode so the status passes AA and stops competing with the symbol
  // (emerald-700 5.48:1, amber-700 5.02:1 on white; dark tones unchanged).
  const statusPill = alert.triggeredAt
    ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300'
    : alert.active
      ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
      : 'bg-neutral-500/15 text-neutral-600 dark:bg-neutral-400/15 dark:text-neutral-300'

  return (
    <Card className="w-full p-4">
      <Card.Body className="gap-2">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 gap-1">
            <Text className="text-lg font-bold text-neutral-900 dark:text-white">
              {alert.symbol ?? alert.name ?? 'Token'}
            </Text>
            <Text className="text-sm text-neutral-600 dark:text-neutral-300">{describeAlert(alert)}</Text>
          </View>
          <Text className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusPill}`}>{status}</Text>
        </View>
        {alert.triggeredAt ? (
          <Text className="text-sm tabular-nums text-neutral-600 dark:text-neutral-300">
            Triggered {timeAgo(alert.triggeredAt)} at{' '}
            {alert.type === 'holders_above' ? formatCount(alert.triggeredValue) : formatUsd(alert.triggeredValue)}
          </Text>
        ) : (
          <Text className="text-sm tabular-nums text-neutral-600 dark:text-neutral-300">
            Created {timeAgo(alert.createdAt)}
            {alert.lastPrice !== null && alert.lastPrice !== undefined
              ? ` · last price ${formatUsd(alert.lastPrice)}`
              : ''}
            {alert.lastReserve !== null && alert.lastReserve !== undefined
              ? ` · last liquidity ${formatCompact(alert.lastReserve)}`
              : ''}
          </Text>
        )}
        <View className="flex-row gap-2">
          {!alert.triggeredAt ? (
            <Button size="sm" variant="outline" onPress={() => setAlertActive(alert.id, !alert.active)}>
              {alert.active ? 'Pause' : 'Resume'}
            </Button>
          ) : null}
          <Button size="sm" variant="danger" onPress={() => deleteAlert(alert.id)}>
            Delete
          </Button>
        </View>
      </Card.Body>
    </Card>
  )
}

export function AlertsFeatureEntry() {
  const wallet = useMobileWallet()
  const { account } = wallet
  const { accentText, mutedColor } = useTheme()
  const alerts = useStore(alertsAtom)
  const activation = useStore(activationAtom)
  const proAvailable = useStore(proAvailableAtom)
  const { toast } = useToast()
  const [taskState, setTaskState] = useState<BackgroundTaskState | null>(null)
  const [checkStatus, setCheckStatus] = useState<string | null>(null)

  const address = account ? String(account.address) : null
  const isActivated = Boolean(activation && address && activation.walletAddress === address)
  const activeAlerts = alerts.filter((a) => a.active)

  useEffect(() => {
    if (activeAlerts.length === 0) {
      return
    }
    let cancelled = false
    void ensureBackgroundTask().then((state) => {
      if (!cancelled) {
        setTaskState(state)
      }
    })
    return () => {
      cancelled = true
    }
    // Register once per active-alert set change; the task itself is idempotent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAlerts.length > 0])

  const checkNow = useMutation({
    mutationFn: async () => {
      const granted = await requestNotificationPermission()
      if (!granted) {
        throw new Error('Notifications are not allowed — enable them in system settings to get alerted.')
      }
      const active = alerts.filter((a) => a.active)
      if (active.length === 0) {
        return { checked: 0, missing: [], triggered: 0, holdersUnavailable: false }
      }
      const result = await runAlertCheck(active)
      for (const { alert, value } of result.triggered) {
        await sendAlertNotification(alert, value)
        markAlertTriggered(alert.id, value)
      }
      const batch = await fetchCheckBatch([...new Set(active.map((a) => a.mint))])
      for (const token of batch.tokens) {
        for (const alert of active.filter((a) => a.mint === token.address)) {
          updateAlertLastValues(alert.id, { lastPrice: token.price_usd, lastReserve: token.total_reserve_usd })
        }
      }
      return {
        checked: result.checked,
        holdersUnavailable: result.holdersUnavailable,
        missing: result.missing,
        triggered: result.triggered.length,
      }
    },
    onSuccess: (result) => {
      // When every active alert sits on a vanished token, checked is 0 —
      // still say so instead of the misleading "No active alerts to check."
      const missingNote =
        result.missing.length > 0
          ? ` ${result.missing.length} token${result.missing.length === 1 ? '' : 's'} no longer listed.`
          : ''
      setCheckStatus(
        result.checked === 0 && result.missing.length === 0
          ? 'No active alerts to check.'
          : `Checked ${result.checked} token${result.checked === 1 ? '' : 's'} — ${result.triggered} triggered.` +
              missingNote +
              (result.holdersUnavailable ? ' Holder alerts were skipped: holder data is unavailable right now.' : ''),
      )
    },
    onError: (error) => {
      setCheckStatus(error instanceof Error ? error.message : 'Check failed — try again.')
    },
  })

  const testNotification = useMutation({
    mutationFn: async () => {
      const granted = await requestNotificationPermission()
      if (!granted) {
        throw new Error('Notifications are not allowed — enable them in system settings first.')
      }
      await sendTestNotification()
    },
    onSuccess: () => {
      toast.show({
        description: 'A test notification was sent — check your notification shade.',
        label: 'Test sent',
        placement: 'bottom',
      })
    },
    onError: (error) => {
      toast.show({
        description: error instanceof Error ? error.message : 'Could not send a test notification.',
        duration: 'persistent',
        label: 'Test failed',
        placement: 'bottom',
        variant: 'danger',
      })
    },
  })

  const triggered = alerts.filter((a) => a.triggeredAt)

  return (
    <ShellUiPage>
      <ShellUiPageHeader
        description="Price, liquidity and holder alerts for any Solana token — on your phone, where alerts belong."
        icon={<Ionicons color={accentText} name="notifications-outline" size={30} />}
        title="Alerts"
      />
      <ActivationCard />
      <View className="flex-row gap-2">
        <Button isDisabled={checkNow.isPending || !isActivated} variant="outline" onPress={() => checkNow.mutate()}>
          {checkNow.isPending ? 'Checking…' : 'Check now'}
        </Button>
        <Button isDisabled={testNotification.isPending} variant="outline" onPress={() => testNotification.mutate()}>
          Test notification
        </Button>
      </View>
      {checkStatus ? <Text className="text-sm text-neutral-600 dark:text-neutral-300">{checkStatus}</Text> : null}
      <Link asChild href="./new">
        <Button isDisabled={!isActivated} size="lg">
          + New alert
        </Button>
      </Link>
      {!isActivated ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-300">
          Connect your wallet and sign once to create alerts.
        </Text>
      ) : null}
      {taskState ? (
        <Text className="text-sm text-neutral-600 dark:text-neutral-300">{BACKGROUND_TASK_LABELS[taskState]}</Text>
      ) : null}
      {activeAlerts.length === 0 && triggered.length === 0 ? (
        <View className="items-center gap-2 py-4">
          <Ionicons color={mutedColor} name="notifications-outline" size={28} />
          <Text className="text-center text-base text-neutral-600 dark:text-neutral-300">
            No alerts yet. Create one from any of CoinGecko&apos;s 51M+ tokens — for example, set a price alert just
            above the live price and it will fire on the next check.
          </Text>
        </View>
      ) : null}
      {activeAlerts.map((alert) => (
        <AlertRow key={alert.id} alert={alert} />
      ))}
      {triggered.length > 0 ? (
        <View className="gap-3">
          <Text className="text-lg font-semibold text-neutral-900 dark:text-white">Triggered</Text>
          {triggered.map((alert) => (
            <AlertRow key={alert.id} alert={alert} />
          ))}
        </View>
      ) : null}
      <Text className="text-xs leading-5 text-neutral-500 dark:text-neutral-400">
        Market data: CoinGecko / GeckoTerminal, via the LongTail proxy. Background checks run about every 15 minutes —
        the Android minimum — so a fast pump can pass before a check fires; use “Check now” for an instant check.
        {proAvailable === false
          ? ' Name search is in keyless mode (established coins only) because the CoinGecko Pro key is not configured on the proxy yet — paste a mint address to check any token.'
          : ''}
      </Text>
    </ShellUiPage>
  )
}
