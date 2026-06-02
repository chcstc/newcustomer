import { useEffect, useState } from 'react'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import {
  createUdfDefinition,
  deleteUdfDefinition,
  listUdfDefinitions,
  updateUdfDefinition,
} from '../api/client'
import type { UdfDefinition } from '../api/types'

export function UdfAdminPage() {
  const [items, setItems] = useState<UdfDefinition[]>([])
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<'text' | 'number' | 'date' | 'dropdown'>('text')

  async function load() {
    setItems(await listUdfDefinitions())
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <Stack spacing={2}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography variant="h5">UDF Admin</Typography>
          <Typography variant="body2" color="text.secondary">
            Up to 20 UDFs — rendered dynamically on the customer form ({items.length}/20).
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} disabled={items.length >= 20} onClick={() => setOpen(true)}>
          New UDF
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
              <th>Type</th>
              <th>Active</th>
              <th style={{ width: 60 }}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{d.type}</td>
                <td>
                  <Switch
                    checked={d.isActive}
                    onChange={async (e) => {
                      await updateUdfDefinition(d.id, {
                        name: d.name,
                        type: d.type,
                        isActive: e.target.checked,
                        options: d.options ?? {},
                      })
                      void load()
                    }}
                  />
                </td>
                <td>
                  <IconButton
                    aria-label="delete"
                    onClick={async () => {
                      if (!confirm(`Delete UDF "${d.name}"?`)) return
                      await deleteUdfDefinition(d.id)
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
                <td colSpan={4}>
                  <Typography sx={{ py: 2 }} color="text.secondary">
                    No UDF definitions yet.
                  </Typography>
                </td>
              </tr>
            ) : null}
          </tbody>
        </Box>
      </Paper>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create UDF</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Select value={type} onChange={(e) => setType(e.target.value as any)}>
              <MenuItem value="text">text</MenuItem>
              <MenuItem value="number">number</MenuItem>
              <MenuItem value="date">date</MenuItem>
              <MenuItem value="dropdown">dropdown</MenuItem>
            </Select>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={async () => {
              await createUdfDefinition({ name: name.trim(), type, options: {} })
              setName('')
              setType('text')
              setOpen(false)
              void load()
            }}
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}

