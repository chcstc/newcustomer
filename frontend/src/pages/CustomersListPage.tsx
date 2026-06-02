import { useEffect, useMemo, useState } from 'react'
import {
  Box,
  Button,
  Chip,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import { Link as RouterLink } from 'react-router-dom'
import { deleteCustomer, formatCustomerDeleteError, listCustomers } from '../api/client'
import type { CustomerListItem } from '../api/types'

export function CustomersListPage() {
  const isMobile = useMediaQuery((t: any) => t.breakpoints.down('md'))
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<CustomerListItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filteredQuery = useMemo(() => query.trim(), [query])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const data = await listCustomers(filteredQuery)
      setItems(data)
    } catch (e: any) {
      setError(e?.error ?? 'Failed to load customers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h5">Customers</Typography>
          <Typography variant="body2" color="text.secondary">
            Create and manage customer master data.
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to="/customers/new"
          variant="contained"
          startIcon={<AddIcon />}
        >
          New Customer
        </Button>
      </Stack>

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: 'center' }}>
          <TextField
            fullWidth
            label="Search (code / name / PAN)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load()
            }}
          />
          <Button variant="outlined" onClick={() => void load()} disabled={loading}>
            Search
          </Button>
        </Stack>
        {error ? (
          <Typography color="error" sx={{ mt: 2 }}>
            {error}
          </Typography>
        ) : null}
      </Paper>

      {isMobile ? (
        <Stack spacing={1.5}>
          {items.map((c) => (
            <Paper key={c.id} sx={{ p: 2 }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                    <RouterLink to={`/customers/${c.id}`}>{c.code}</RouterLink>
                  </Typography>
                  <Typography sx={{ mt: 0.5 }} color="text.secondary" noWrap>
                    {c.name}
                  </Typography>
                </Box>
                <IconButton
                  aria-label="delete"
                  onClick={async () => {
                    if (!confirm(`Delete customer ${c.code}?`)) return
                    try {
                      await deleteCustomer(c.id)
                      void load()
                    } catch (e: any) {
                      alert(formatCustomerDeleteError(e))
                    }
                  }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Stack>

              <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap' }}>
                <Chip label={c.country} size="small" />
                {c.isCashCustomer ? <Chip label="Cash customer" size="small" color="secondary" /> : null}
                {c.pan ? <Chip label={`PAN: ${c.pan}`} size="small" variant="outlined" /> : null}
              </Stack>
            </Paper>
          ))}
          {items.length === 0 ? (
            <Paper sx={{ p: 2 }}>
              <Typography color="text.secondary">
                {loading ? 'Loading…' : 'No customers found.'}
              </Typography>
            </Paper>
          ) : null}
        </Stack>
      ) : (
        <Paper sx={{ p: 0, overflow: 'hidden' }}>
          <Box
            component="table"
            sx={{
              width: '100%',
              borderCollapse: 'collapse',
              '& th, & td': { borderBottom: '1px solid', borderColor: 'rgba(255,255,255,0.08)', p: 1.4 },
              '& th': {
                textAlign: 'left',
                backgroundColor: 'rgba(255,255,255,0.04)',
                fontWeight: 700,
              },
              '& tr:hover td': { backgroundColor: 'rgba(46,117,182,0.06)' },
            }}
          >
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Country</th>
                <th>PAN</th>
                <th style={{ width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <RouterLink to={`/customers/${c.id}`}>{c.code}</RouterLink>
                  </td>
                  <td>{c.name}</td>
                  <td>{c.country}</td>
                  <td>{c.pan ?? ''}</td>
                  <td>
                    <IconButton
                      aria-label="delete"
                      onClick={async () => {
                        if (!confirm(`Delete customer ${c.code}?`)) return
                        try {
                          await deleteCustomer(c.id)
                          void load()
                        } catch (e: any) {
                          alert(formatCustomerDeleteError(e))
                        }
                      }}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <Typography sx={{ py: 2 }} color="text.secondary">
                      {loading ? 'Loading…' : 'No customers found.'}
                    </Typography>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </Box>
        </Paper>
      )}
    </Stack>
  )
}

