import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function AlertsLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack
      screenOptions={{
        gestureEnabled: true,
        ...navigationHeaderOptions,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="notifications-outline"
              tintColor={tintColor}
              title="Alerts"
            />
          ),
          title: 'Alerts',
        }}
      />
      <Stack.Screen
        name="new"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="add-circle-outline"
              tintColor={tintColor}
              title="New alert"
            />
          ),
          title: 'New alert',
        }}
      />
    </Stack>
  )
}
