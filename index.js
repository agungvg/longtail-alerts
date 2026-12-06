// index.js
import './polyfill'
// Background alert checker + notification handler must load at entry so the
// OS can wake the app for the 15-minute check task.
import './src/features/alerts/data-access/background-task'
import './src/features/alerts/data-access/notifications'
import 'expo-router/entry'
