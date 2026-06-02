import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import {
  createRateScheme,
  deleteRateScheme,
  getRateScheme,
  listRateSchemes,
  updateRateScheme,
} from '../api/client'
import type { RateScheme, RateSchemePrice } from '../api/types'

export function RateSchemesPage() {
  const [items, setItems] = useState<RateScheme[]>([])
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<RateScheme | null>(null)
  const [name, setName] = useState('')
  const [prices, setPrices] = useState<RateSchemePrice[]>([{ productCode: '', price: 0 }])

  async function load() {
    setItems(await listRateSchemes())
  }

  useEffect(() => {
    void load()
  }, [])

  function resetDialog() {
    setEditing(null)
    setName('')
    setPrices([{ productCode: '', price: 0 }])
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h5">Rate Schemes</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            resetDialog()
            setOpen(true)
          }}
        >
          New Scheme
        </Button>
      </Stack>

      <Paper sx={{ p: 0, overflow: 'hidden' }}>
        <Box
          component="table"
          sx={{
            width: '100%',
            borderCollapse: 'collapse',
            '& th, & td': { borderBottom: '1px solid', borderColor: 'divider', p: 1.2 },
            '& th': { textAlign: 'left', backgroundColor: 'action.hover', fontWeight: 600 },
          }}
        >
          <thead>
            <tr>
              <th>Name</th>
              <th style={{ width: 200 }}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td>
                  <Button
                    variant="text"
                    onClick={async () => {
                      const full = await getRateScheme(s.id)
                      setEditing(full)
                      setName(full.name)
                      setPrices(full.prices?.length ? full.prices : [{ productCode: '', price: 0 }])
                      setOpen(true)
                    }}
                  >
                    {s.name}
                  </Button>
                </td>
                <td>
                  <IconButton
                    aria-label="delete"
                    onClick={async () => {
                      if (!confirm(`Delete scheme "${s.name}"?`)) return
                      await deleteRateScheme(s.id)
                      void load()
                    }}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </td>
              </tr>
            ))}
            {items.length === 0 ? (
              <tr>
                <td colSpan={2}>
                  <Typography sx={{ py: 2 }} color="text.secondary">
                    No rate schemes yet.
                  </Typography>
                </td>
              </tr>
            ) : null}
          </tbody>
        </Box>
      </Paper>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editing ? 'Edit Rate Scheme' : 'Create Rate Scheme'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Product-wise prices
            </Typography>
            <Stack spacing={1}>
              {prices.map((p, idx) => (
                <Stack key={idx} direction="row" spacing={1}>
                  <TextField
                    label="Product Code"
                    value={p.productCode}
                    onChange={(e) => {
                      const next = [...prices]
                      next[idx] = { ...p, productCode: e.target.value }
                      setPrices(next)
                    }}
                    fullWidth
                  />
                  <TextField
                    label="Price"
                    type="number"
                    value={p.price}
                    onChange={(e) => {
                      const next = [...prices]
                      next[idx] = { ...p, price: Number(e.target.value) }
                      setPrices(next)
                    }}
                    sx={{ width: 200 }}
                  />
                  <Button
                    variant="outlined"
                    onClick={() => {
                      setPrices(prices.filter((_, i) => i !== idx))
                    }}
                    disabled={prices.length <= 1}
                  >
                    Remove
                  </Button>
                </Stack>
              ))}
              <Button
                variant="text"
                onClick={() => setPrices([...prices, { productCode: '', price: 0 }])}
              >
                + Add price row
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={async () => {
              const clean = prices.filter((p) => p.productCode.trim() !== '')
              if (editing) {
                await updateRateScheme(editing.id, { name: name.trim(), prices: clean })
              } else {
                await createRateScheme({ name: name.trim(), prices: clean })
              }
              setOpen(false)
              resetDialog()
              void load()
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}

