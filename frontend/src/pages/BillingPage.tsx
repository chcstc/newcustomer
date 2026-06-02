import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import {
  checkInvoiceCredit,
  createInvoice,
  isCreditBlockedError,
  isCreditWarningError,
  listCustomers,
} from '../api/client'
import type { CustomerListItem } from '../api/types'

export function BillingPage() {
  const [customers, setCustomers] = useState<CustomerListItem[]>([])
  const [customerId, setCustomerId] = useState('')
  const [amount, setAmount] = useState('1000')
  const [productCode, setProductCode] = useState('')
  const [shipAddress, setShipAddress] = useState('')
  const [shipCity, setShipCity] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [creditWarnOpen, setCreditWarnOpen] = useState(false)
  const [creditWarnMsg, setCreditWarnMsg] = useState('')

  useEffect(() => {
    void listCustomers().then(setCustomers)
  }, [])

  async function submit(confirmCreditWarning = false) {
    setError(null)
    setSuccess(null)
    if (!customerId) {
      setError('Select a customer')
      return
    }
    const amt = Number(amount)
    try {
      const res = await createInvoice({
        customerId,
        amount: amt,
        productCode: productCode || undefined,
        shippingAddress: shipAddress ? { address1: shipAddress, city: shipCity } : undefined,
        confirmCreditWarning,
      })
      setSuccess(`Invoice ${res.invoiceNo} created for NPR ${res.amount}`)
      setCreditWarnOpen(false)
    } catch (e) {
      const blocked = isCreditBlockedError(e)
      if (blocked) {
        setError(blocked.message ?? 'Billing blocked by credit policy (BLOCK action).')
        return
      }
      const warn = isCreditWarningError(e)
      if (warn) {
        const msgs = (warn.credit.messages as string[]) ?? []
        setCreditWarnMsg(msgs.join('\n') || 'Credit policy warning')
        setCreditWarnOpen(true)
        return
      }
      setError((e as any)?.error ?? 'Invoice failed')
    }
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h5">Billing</Typography>
      <Typography variant="body2" color="text.secondary">
        Credit days/limit checks run before invoice creation. BLOCK stops billing; WARN shows a popup.
      </Typography>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {success ? <Alert severity="success">{success}</Alert> : null}

      <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <Stack spacing={2} sx={{ maxWidth: 480 }}>
          <TextField
            select
            label="Customer"
            fullWidth
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
          >
            {customers.map((c) => (
              <MenuItem key={c.id} value={c.id}>
                {c.code} — {c.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField label="Amount (NPR)" fullWidth value={amount} onChange={(e) => setAmount(e.target.value)} />
          <TextField
            label="Product code (rate scheme)"
            fullWidth
            value={productCode}
            onChange={(e) => setProductCode(e.target.value)}
            helperText="Optional — applies rate scheme price automatically"
          />
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            Shipping override (this invoice only)
          </Typography>
          <TextField label="Delivery address" fullWidth value={shipAddress} onChange={(e) => setShipAddress(e.target.value)} />
          <TextField label="City" fullWidth value={shipCity} onChange={(e) => setShipCity(e.target.value)} />
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              onClick={async () => {
                if (!customerId) return
                const c = await checkInvoiceCredit({ customerId, invoiceAmount: Number(amount) || 0 })
                const msgs = (c.messages as string[]) ?? []
                alert(msgs.length ? msgs.join('\n') : JSON.stringify(c, null, 2))
              }}
            >
              Preview credit check
            </Button>
            <Button variant="contained" onClick={() => void submit(false)}>
              Create invoice
            </Button>
          </Stack>
        </Stack>
      </Box>

      <Dialog open={creditWarnOpen} onClose={() => setCreditWarnOpen(false)}>
        <DialogTitle>Credit warning</DialogTitle>
        <DialogContent>
          <Typography sx={{ whiteSpace: 'pre-wrap' }}>{creditWarnMsg}</Typography>
          <Typography sx={{ mt: 2 }}>Continue and create this invoice?</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreditWarnOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => void submit(true)}>
            Continue
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}
