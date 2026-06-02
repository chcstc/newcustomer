import { useEffect, useState } from 'react'
import { Button, Paper, Stack, Switch, Typography } from '@mui/material'
import { getFieldConfig, updateFieldConfig } from '../api/client'
import type { FieldConfig } from '../api/types'

const FIELD_LABELS: Record<string, string> = {
  pan: 'PAN',
  credit_days: 'Credit Days',
  credit_limit: 'Credit Limit',
  contact_person: 'Contact Person',
  phone: 'Phone',
  email: 'Email',
  shipping_address: 'Shipping Address',
  notifications: 'Notifications section',
  rate_scheme: 'Rate Scheme',
}

export function FieldConfigAdminPage() {
  const [items, setItems] = useState<FieldConfig[]>([])
  const [saving, setSaving] = useState(false)

  async function load() {
    setItems(await getFieldConfig())
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h5">Field Visibility</Typography>
        <Button
          variant="contained"
          disabled={saving}
          onClick={async () => {
            setSaving(true)
            try {
              await updateFieldConfig(items)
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
          Show or hide optional fields on the customer form (PAN, credit, contact, etc.).
        </Typography>

        <Stack spacing={1}>
          {items.map((it, idx) => (
            <Stack key={it.key} direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography sx={{ fontWeight: 700 }}>{FIELD_LABELS[it.key] ?? it.key}</Typography>
              <Switch
                checked={it.visible}
                onChange={(e) => {
                  const next = [...items]
                  next[idx] = { ...it, visible: e.target.checked }
                  setItems(next)
                }}
              />
            </Stack>
          ))}
        </Stack>
      </Paper>
    </Stack>
  )
}
