import { Paper, Stack, Switch, Typography } from '@mui/material'
import { useThemeMode } from '../theme/ThemeModeProvider'

export function SettingsPage() {
  const { mode, toggle } = useThemeMode()

  return (
    <Stack spacing={2}>
      <Stack>
        <Typography variant="h5">Settings</Typography>
        <Typography variant="body2" color="text.secondary">
          Preferences for this device/browser.
        </Typography>
      </Stack>

      <Paper sx={{ p: 2 }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Stack>
            <Typography sx={{ fontWeight: 800 }}>Theme</Typography>
            <Typography variant="body2" color="text.secondary">
              Switch between Light and Dark mode.
            </Typography>
          </Stack>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {mode === 'dark' ? 'Dark' : 'Light'}
            </Typography>
            <Switch checked={mode === 'dark'} onChange={toggle} />
          </Stack>
        </Stack>
      </Paper>
    </Stack>
  )
}

