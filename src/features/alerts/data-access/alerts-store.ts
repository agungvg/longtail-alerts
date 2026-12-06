// Alerts + wallet-activation store, persisted in MMKV (same storage id as
// the cluster cache) and exposed as nanostores atoms so the UI updates.
// The background task reads/writes the same MMKV keys directly, so the
// store functions below are the single source of truth for both contexts.
import { atom } from 'nanostores'
import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'

export type AlertType = 'price_above' | 'price_below' | 'liquidity_below' | 'holders_above'

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  price_above: 'Price above',
  price_below: 'Price below',
  liquidity_below: 'Liquidity below',
  holders_above: 'Holders above',
}

export interface AlertItem {
  id: string
  mint: string
  name: string | null
  symbol: string | null
  type: AlertType
  threshold: number
  createdAt: string
  active: boolean
  triggeredAt: string | null
  triggeredValue: number | null
  lastPrice: number | null
  lastReserve: number | null
  lastHolders: number | null
}

export interface Activation {
  walletAddress: string
  signature: string
  signedAt: string
}

const ALERTS_KEY = 'longtail:alerts'
const ACTIVATION_KEY = 'longtail:activation'
const PRO_AVAILABLE_KEY = 'longtail:pro-available'

const storage = createMMKV({ id: APP_STORAGE_ID })

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getString(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  storage.set(key, JSON.stringify(value))
}

export function readAlertsFromStorage(): AlertItem[] {
  return readJson<AlertItem[]>(ALERTS_KEY, [])
}

export function writeAlertsToStorage(alerts: AlertItem[]) {
  writeJson(ALERTS_KEY, alerts)
}

export function readActivationFromStorage(): Activation | null {
  return readJson<Activation | null>(ACTIVATION_KEY, null)
}

export const alertsAtom = atom<AlertItem[]>(readAlertsFromStorage())
export const activationAtom = atom<Activation | null>(readActivationFromStorage())
// null = unknown yet (no search done); true = Pro search worked; false = keyless fallback.
export const proAvailableAtom = atom<boolean | null>(readJson<boolean | null>(PRO_AVAILABLE_KEY, null))

export function setProAvailable(value: boolean) {
  proAvailableAtom.set(value)
  writeJson(PRO_AVAILABLE_KEY, value)
}

function saveAlerts(alerts: AlertItem[]) {
  writeAlertsToStorage(alerts)
  alertsAtom.set(alerts)
}

export function addAlert(
  alert: Omit<
    AlertItem,
    'id' | 'createdAt' | 'active' | 'triggeredAt' | 'triggeredValue' | 'lastPrice' | 'lastReserve' | 'lastHolders'
  >,
) {
  const item: AlertItem = {
    ...alert,
    active: true,
    createdAt: new Date().toISOString(),
    id: `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`,
    lastHolders: null,
    lastPrice: null,
    lastReserve: null,
    triggeredAt: null,
    triggeredValue: null,
  }
  saveAlerts([item, ...alertsAtom.get()])
  return item
}

export function deleteAlert(id: string) {
  saveAlerts(alertsAtom.get().filter((a) => a.id !== id))
}

export function setAlertActive(id: string, active: boolean) {
  saveAlerts(alertsAtom.get().map((a) => (a.id === id ? { ...a, active } : a)))
}

export function markAlertTriggered(id: string, value: number) {
  saveAlerts(
    alertsAtom
      .get()
      .map((a) =>
        a.id === id ? { ...a, active: false, triggeredAt: new Date().toISOString(), triggeredValue: value } : a,
      ),
  )
}

export function updateAlertLastValues(
  id: string,
  patch: Partial<Pick<AlertItem, 'lastPrice' | 'lastReserve' | 'lastHolders'>>,
) {
  saveAlerts(alertsAtom.get().map((a) => (a.id === id ? { ...a, ...patch } : a)))
}

export function setActivation(activation: Activation | null) {
  if (activation) {
    writeJson(ACTIVATION_KEY, activation)
  } else {
    storage.remove(ACTIVATION_KEY)
  }
  activationAtom.set(activation)
}

export function describeAlert(alert: AlertItem): string {
  const target = alert.symbol ?? alert.name ?? 'token'
  switch (alert.type) {
    case 'price_above':
      return `${target} price rises to $${alert.threshold}`
    case 'price_below':
      return `${target} price falls to $${alert.threshold}`
    case 'liquidity_below':
      return `${target} liquidity drops below $${alert.threshold}`
    case 'holders_above':
      return `${target} holders reach ${alert.threshold}`
  }
}
