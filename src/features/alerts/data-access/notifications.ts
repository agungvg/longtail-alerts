// Local notifications: permission, the foreground handler, and the senders
// used by the background checker and the "Test notification" button.
//
// Android channel (v1.0.1): alerts used to fall on the default channel
// (DEFAULT importance), which never pops a heads-up banner — three phone
// videos proved the banner never appears. The HIGH-importance channel
// below makes the banner pop over the app, foreground and background.
// The channel is created at app startup (root layout) and re-ensured
// inside both senders, so a background-task wakeup is covered too.
// channelId goes on the TRIGGER (ChannelAwareTriggerInput) — the content
// type has no channelId field in this expo-notifications version.
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

import type { AlertItem } from './alerts-store'
import { describeAlert } from './alerts-store'

export const ALERT_CHANNEL_ID = 'longtail-alerts'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

/** Create (or keep) the HIGH-importance alert channel. No-op on iOS; never throws. */
export async function ensureAlertChannel(): Promise<void> {
  if (Platform.OS !== 'android') {
    return
  }
  try {
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
      // eslint-disable-next-line import/namespace -- AndroidImportance is a real runtime export; tsc passes.
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#8DC63F',
      name: 'LongTail Alerts',
      showBadge: false,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    })
  } catch {
    // Channel setup failing must never block the notification itself.
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.requestPermissionsAsync()
  return status === 'granted'
}

export async function sendAlertNotification(alert: AlertItem, value: number): Promise<void> {
  const valueText =
    alert.type === 'holders_above'
      ? `${value.toLocaleString('en-US')} holders`
      : `$${value.toLocaleString('en-US', { maximumFractionDigits: 8 })}`
  await ensureAlertChannel()
  await Notifications.scheduleNotificationAsync({
    content: {
      body: `${describeAlert(alert)} — now ${valueText}.`,
      data: { alertId: alert.id, mint: alert.mint },
      title: 'LongTail Alert triggered',
    },
    trigger: { channelId: ALERT_CHANNEL_ID },
  })
}

export async function sendTestNotification(): Promise<void> {
  await ensureAlertChannel()
  await Notifications.scheduleNotificationAsync({
    content: {
      body: 'If you can read this, LongTail Alerts can notify you when a price, liquidity or holder threshold is crossed.',
      title: 'LongTail Alerts — test notification',
    },
    trigger: { channelId: ALERT_CHANNEL_ID },
  })
}
