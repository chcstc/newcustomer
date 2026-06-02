import { useEffect, useState } from 'react'
import { Button, Paper, Stack, Switch, Typography } from '@mui/material'
import { listFeatureToggles, updateFeatureToggles, type FeatureToggle } from '../api/client'

export function FeatureTogglesAdminPage() {
  const [items, setItems] = useState<FeatureToggle[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void listFeatureToggles().then(setItems)
  }, [])

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h5">Feature toggles</Typography>
        <Button
          variant="contained"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            try {
              await updateFeatureToggles(items)
            } finally {
              setSaving(false)
            }
          }}
        >
          Save
        </Button>
      </Stack>
      <Paper sx={{ p: 2 }}>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Enable or disable modules without code changes.
        </Typography>
        {items.map((it, idx) => (
          <Stack key={it.key} direction="row" sx={{ justifyContent: 'space-between', py: 0.5 }}>
            <Typography sx={{ fontWeight: 600 }}>{it.label}</Typography>
            <Switch
              checked={it.enabled}
              onChange={(e) => {
                const next = [...items]
                next[idx] = { ...it, enabled: e.target.checked }
                setItems(next)
              }}
            />
          </Stack>
        ))}
      </Paper>
    </Stack>
  )
}
