// Background alert checker: a 15-minute (Android minimum) task that polls
// the proxy and fires a local notification when an alert triggers.
// The task is defined at module scope so the OS can wake the app for it;
// import this module from the app entry point (index.js).
import * as BackgroundFetch from 'expo-background-fetch'
import * as TaskManager from 'expo-task-manager'

import { readAlertsFromStorage, writeAlertsToStorage } from './alerts-store'
import { runAlertCheck } from './alert-check'
import { sendAlertNotification } from './notifications'

export const ALERT_CHECK_TASK = 'longtail-alert-check'

TaskManager.defineTask(ALERT_CHECK_TASK, async () => {
  try {
    const active = readAlertsFromStorage().filter((a) => a.active)
    if (active.length === 0) {
      return BackgroundFetch.BackgroundFetchResult.NoData
    }
    const result = await runAlertCheck(active)
    if (result.triggered.length > 0) {
      const now = new Date().toISOString()
      const current = readAlertsFromStorage()
      for (const { alert, value } of result.triggered) {
        await sendAlertNotification(alert, value)
        const item = current.find((a) => a.id === alert.id)
        if (item) {
          item.active = false
          item.triggeredAt = now
          item.triggeredValue = value
        }
      }
      writeAlertsToStorage(current)
      return BackgroundFetch.BackgroundFetchResult.NewData
    }
    return BackgroundFetch.BackgroundFetchResult.NoData
  } catch {
    return BackgroundFetch.BackgroundFetchResult.Failed
  }
})

export type BackgroundTaskState = 'registered' | 'restricted' | 'denied' | 'unavailable' | 'error'

/** Register the periodic checker (no-op if already registered). */
export async function ensureBackgroundTask(): Promise<BackgroundTaskState> {
  try {
    const status = await BackgroundFetch.getStatusAsync()
    if (status === BackgroundFetch.BackgroundFetchStatus.Restricted) {
      return 'restricted'
    }
    if (status === BackgroundFetch.BackgroundFetchStatus.Denied) {
      return 'denied'
    }
    const registered = await TaskManager.isTaskRegisteredAsync(ALERT_CHECK_TASK)
    if (!registered) {
      await BackgroundFetch.registerTaskAsync(ALERT_CHECK_TASK, {
        minimumInterval: 900, // 15 min — the Android minimum, OS-enforced
        startOnBoot: true,
        stopOnTerminate: false,
      })
    }
    return 'registered'
  } catch {
    return 'error'
  }
}

export async function unregisterBackgroundTask(): Promise<void> {
  try {
    await BackgroundFetch.unregisterTaskAsync(ALERT_CHECK_TASK)
  } catch {
    // Already unregistered or unavailable — nothing to do.
  }
}
