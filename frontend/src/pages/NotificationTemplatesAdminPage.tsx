import { useEffect, useState } from 'react'
import { Button, Paper, Stack, Switch, TextField, Typography } from '@mui/material'
import { listNotificationTemplates, updateNotificationTemplate, type NotificationTemplate } from '../api/client'

export function NotificationTemplatesAdminPage() {
  const [items, setItems] = useState<NotificationTemplate[]>([])

  useEffect(() => {
    void listNotificationTemplates().then(setItems)
  }, [])

  return (
    <Stack spacing={2}>
      <Typography variant="h5">Notification templates</Typography>
      <Typography variant="body2" color="text.secondary">
        SMS, WhatsApp, and Email templates for bill creation and payment receipt. Use placeholders:{' '}
        {'{{invoice_no}}'}, {'{{amount}}'}, {'{{customer_name}}'}.
      </Typography>
      {items.map((t) => (
        <Paper key={t.id} sx={{ p: 2 }}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 1 }}>
            <Typography sx={{ fontWeight: 700 }}>
              {t.channel.toUpperCase()} — {t.eventType}
            </Typography>
            <Switch
              checked={t.isActive}
              onChange={(e) => {
                setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, isActive: e.target.checked } : x)))
              }}
            />
          </Stack>
          {t.channel === 'email' ? (
            <TextField
              label="Subject"
              fullWidth
              sx={{ mb: 1 }}
              value={t.subject ?? ''}
              onChange={(e) =>
                setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, subject: e.target.value } : x)))
              }
            />
          ) : null}
          <TextField
            label="Body template"
            fullWidth
            multiline
            minRows={2}
            value={t.bodyTemplate}
            onChange={(e) =>
              setItems((prev) => prev.map((x) => (x.id === t.id ? { ...x, bodyTemplate: e.target.value } : x)))
            }
          />
          <Button
            size="small"
            sx={{ mt: 1 }}
            variant="outlined"
            onClick={async () => {
              const cur = items.find((x) => x.id === t.id)!
              await updateNotificationTemplate(t.id, {
                subject: cur.subject ?? '',
                bodyTemplate: cur.bodyTemplate,
                isActive: cur.isActive,
              })
            }}
          >
            Save template
          </Button>
        </Paper>
      ))}
    </Stack>
  )
}
