// Local notifications: permission, the foreground handler, and the senders
// used by the background checker and the "Test notification" button.
import * as Notifications from 'expo-notifications'

import type { AlertItem } from './alerts-store'
import { describeAlert } from './alerts-store'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export async function requestNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.requestPermissionsAsync()
  return status === 'granted'
}

export async function sendAlertNotification(alert: AlertItem, value: number): Promise<void> {
  const valueText =
    alert.type === 'holders_above'
      ? `${value.toLocaleString('en-US')} holders`
      : `$${value.toLocaleString('en-US', { maximumFractionDigits: 8 })}`
  await Notifications.scheduleNotificationAsync({
    content: {
      body: `${describeAlert(alert)} — now ${valueText}.`,
      data: { alertId: alert.id, mint: alert.mint },
      title: 'LongTail Alert triggered',
    },
    trigger: null,
  })
}

export async function sendTestNotification(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      body: 'If you can read this, LongTail Alerts can notify you when a price, liquidity or holder threshold is crossed.',
      title: 'LongTail Alerts — test notification',
    },
    trigger: null,
  })
}
