import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  checkPan,
  createCustomer,
  getCustomer,
  getCustomerAudit,
  getCustomerFieldRules,
  getFieldConfig,
  getNextCustomerCode,
  isPanDuplicateError,
  isValidationError,
  listRateSchemes,
  listUdfDefinitions,
  updateCustomer,
} from '../api/client'
import type {
  CreditAction,
  Customer,
  CustomerFieldRule,
  CustomerType,
  RateScheme,
  UdfDefinition,
} from '../api/types'

export function CustomerFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const { id } = useParams()
  const nav = useNavigate()
  const isMobile = useMediaQuery((t: any) => t.breakpoints.down('md'))

  const [loading, setLoading] = useState(mode === 'edit')
  const [error, setError] = useState<string | null>(null)
  const [udfs, setUdfs] = useState<UdfDefinition[]>([])
  const [schemes, setSchemes] = useState<RateScheme[]>([])
  const [fieldVisible, setFieldVisible] = useState<Record<string, boolean>>({})
  const [fieldRules, setFieldRules] = useState<CustomerFieldRule[]>([])
  const [missingSummary, setMissingSummary] = useState<string[]>([])
  const [saveSuccess, setSaveSuccess] = useState(false)

  const [panDialog, setPanDialog] = useState<{
    open: boolean
    duplicates: any[]
    elevated: boolean
    retryConfirm: boolean
  }>({ open: false, duplicates: [], elevated: false, retryConfirm: false })

  const [panLive, setPanLive] = useState<{ duplicates: any[]; elevated: boolean } | null>(null)
  const [audit, setAudit] = useState<{ creditPolicy: any[]; fieldChanges: any[] } | null>(null)

  const schema = useMemo(
    () =>
      z.object({
        code:
          mode === 'create'
            ? z
                .string()
                .min(1, 'Customer Code is required')
                .regex(/^CG[0-9]{5}$/i, 'Customer Code must be CG followed by 5 digits (e.g. CG00001)')
            : z.string().optional(),
        name: z.string().min(1, 'Customer Name is required'),
        country: z.string().min(1, 'Country is required'),
        customerType: z.enum(['OTHER', 'PROPRIETORSHIP', 'PVT_LTD']),
        isCashCustomer: z.boolean(),
        pan: z.string().optional(),

        contactPerson: z.string().min(1, 'Contact Person is required'),
        phone: z.string().min(1, 'Phone is required'),
        email: z.string().min(1, 'Email is required').email('Email must be a valid address'),

        billingAddress1: z.string().min(1, 'Billing address is required'),
        billingCity: z.string().min(1, 'Billing city is required'),
        shippingAddress1: z.string().optional(),
        shippingCity: z.string().optional(),

        creditDays: z.coerce.number().int().min(0, 'Credit Days cannot be negative'),
        creditDaysAction: z.enum(['IGNORE', 'WARN', 'BLOCK']),
        creditLimit: z.coerce.number().min(0, 'Credit Limit cannot be negative'),
        creditLimitAction: z.enum(['IGNORE', 'WARN', 'BLOCK']),

        rateSchemeId: z.string().nullable().optional(),

        notifSms: z.boolean(),
        notifWhatsapp: z.boolean(),
        notifEmail: z.boolean(),
        notifPhone: z.string().optional(),
        notifEmailTo: z.string().optional(),

        udfValues: z.record(z.string(), z.any()).optional(),
      })
      .superRefine((v, ctx) => {
        const isNepal = v.country.trim().toLowerCase() === 'nepal'
        const pan = (v.pan ?? '').trim()
        if (!v.isCashCustomer && isNepal) {
          if (!/^[0-9]{9}$/.test(pan)) {
            ctx.addIssue({ code: 'custom', path: ['pan'], message: 'PAN must be exactly 9 digits (numeric only)' })
          }
        }
        if (v.notifSms || v.notifWhatsapp) {
          if (!(v.notifPhone ?? '').trim()) {
            ctx.addIssue({
              code: 'custom',
              path: ['notifPhone'],
              message: 'Notification phone is required when SMS or WhatsApp is enabled',
            })
          }
        }
        if (v.notifEmail && !(v.notifEmailTo ?? '').trim()) {
          ctx.addIssue({
            code: 'custom',
            path: ['notifEmailTo'],
            message: 'Notification email is required when Email is enabled',
          })
        }
      }),
    [mode],
  )

  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      code: '',
      name: '',
      country: 'Nepal',
      customerType: 'OTHER' as CustomerType,
      isCashCustomer: false,
      pan: '',

      contactPerson: '',
      phone: '',
      email: '',

      billingAddress1: '',
      billingCity: '',
      shippingAddress1: '',
      shippingCity: '',

      creditDays: 30,
      creditDaysAction: 'IGNORE' as CreditAction,
      creditLimit: 0,
      creditLimitAction: 'IGNORE' as CreditAction,

      rateSchemeId: null as string | null,

      notifSms: true,
      notifWhatsapp: false,
      notifEmail: false,
      notifPhone: '',
      notifEmailTo: '',

      udfValues: {} as Record<string, unknown>,
    },
  })

  async function suggestNextCode() {
    try {
      const res = await getNextCustomerCode()
      form.setValue('code', res.code, { shouldValidate: true })
    } catch {
      // non-fatal
    }
  }

  const runPanCheck = useCallback(async () => {
    const pan = (form.getValues('pan') ?? '').trim()
    const country = form.getValues('country')
    const customerType = form.getValues('customerType')
    if (form.getValues('isCashCustomer') || !pan) {
      setPanLive(null)
      return
    }
    const isNepal = country.trim().toLowerCase() === 'nepal'
    if (isNepal && !/^[0-9]{9}$/.test(pan)) {
      setPanLive(null)
      return
    }
    try {
      const res = await checkPan({
        country,
        pan,
        customerType,
        customerId: mode === 'edit' && id ? id : undefined,
      })
      if (res.duplicate) setPanLive({ duplicates: res.duplicates, elevated: res.elevatedWarning })
      else setPanLive(null)
    } catch {
      setPanLive(null)
    }
  }, [form, mode, id])

  const panWatch = form.watch('pan')
  const countryWatch = form.watch('country')
  const typeWatch = form.watch('customerType')
  const cashWatch = form.watch('isCashCustomer')

  useEffect(() => {
    const t = setTimeout(() => void runPanCheck(), 450)
    return () => clearTimeout(t)
  }, [panWatch, countryWatch, typeWatch, cashWatch, runPanCheck])

  useEffect(() => {
    if (mode === 'create') void suggestNextCode()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  useEffect(() => {
    ;(async () => {
      try {
        const [defs, rs, fc, rules] = await Promise.all([
          listUdfDefinitions(),
          listRateSchemes(),
          getFieldConfig(),
          getCustomerFieldRules().catch(() => ({ items: [] })),
        ])
        setUdfs(defs)
        setSchemes(rs)
        setFieldRules(rules.items)
        const m: Record<string, boolean> = {}
        for (const it of fc) m[it.key] = it.visible
        setFieldVisible(m)
      } catch {
        // non-fatal
      }
    })()
  }, [])

  useEffect(() => {
    if (mode !== 'edit' || !id) return
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const c = await getCustomer(id)
        applyCustomerToForm(c)
        try {
          setAudit(await getCustomerAudit(id))
        } catch {
          setAudit(null)
        }
      } catch (e: any) {
        setError(e?.error ?? 'Failed to load customer')
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id])

  function applyCustomerToForm(c: Customer) {
    form.reset({
      code: c.code,
      name: c.name,
      country: c.country,
      customerType: c.customerType,
      isCashCustomer: c.isCashCustomer,
      pan: c.pan ?? '',

      contactPerson: c.contactPerson ?? '',
      phone: c.phone ?? '',
      email: c.email ?? '',

      billingAddress1: String((c.billingAddress as any)?.address1 ?? ''),
      billingCity: String((c.billingAddress as any)?.city ?? ''),
      shippingAddress1: String((c.shippingAddress as any)?.address1 ?? ''),
      shippingCity: String((c.shippingAddress as any)?.city ?? ''),

      creditDays: c.creditDays,
      creditDaysAction: c.creditDaysAction,
      creditLimit: c.creditLimit,
      creditLimitAction: c.creditLimitAction,

      rateSchemeId: c.rateSchemeId ?? null,

      notifSms: Boolean((c.notifications as any)?.smsEnabled ?? true),
      notifWhatsapp: Boolean((c.notifications as any)?.whatsappEnabled ?? false),
      notifEmail: Boolean((c.notifications as any)?.emailEnabled ?? false),
      notifPhone: String((c.notifications as any)?.phone ?? ''),
      notifEmailTo: String((c.notifications as any)?.email ?? ''),

      udfValues: c.udfValues ?? {},
    })
  }

  function applyServerValidation(details: Record<string, string>) {
    const labels: string[] = []
    for (const [key, message] of Object.entries(details)) {
      form.setError(key as any, { type: 'server', message })
      const rule = fieldRules.find((r) => r.fieldKey === key)
      labels.push(rule?.label ? `${rule.label}: ${message}` : `${key}: ${message}`)
    }
    setMissingSummary(labels)
  }

  async function onSubmit(confirmDuplicatePAN: boolean) {
    setMissingSummary([])
    setSaveSuccess(false)

    const v = form.getValues()

    const payload = {
      ...(mode === 'create' ? { code: v.code } : {}),
      name: v.name,
      country: v.country,
      customerType: v.customerType,
      isCashCustomer: v.isCashCustomer,
      pan: v.pan ?? '',
      contactPerson: v.contactPerson ?? '',
      phone: v.phone ?? '',
      email: v.email ?? '',
      billingAddress: { address1: v.billingAddress1 ?? '', city: v.billingCity ?? '' },
      shippingAddress: { address1: v.shippingAddress1 ?? '', city: v.shippingCity ?? '' },
      creditDays: v.creditDays,
      creditDaysAction: v.creditDaysAction,
      creditLimit: v.creditLimit,
      creditLimitAction: v.creditLimitAction,
      rateSchemeId: v.rateSchemeId,
      notifications: {
        smsEnabled: v.notifSms,
        whatsappEnabled: v.notifWhatsapp,
        emailEnabled: v.notifEmail,
        phone: v.notifPhone ?? '',
        email: v.notifEmailTo ?? '',
      },
      udfValues: v.udfValues ?? {},
      confirmDuplicatePAN,
    }

    try {
      setError(null)
      if (mode === 'create') {
        const res = await createCustomer(payload as any)
        setSaveSuccess(true)
        nav(`/customers/${res.id}`)
      } else {
        await updateCustomer(id!, payload as any)
        setSaveSuccess(true)
        nav(`/customers`)
      }
    } catch (e) {
      const valErr = isValidationError(e)
      if (valErr) {
        applyServerValidation(valErr.details)
        setError('Please fill in the required fields listed below.')
        return
      }
      const panDup = isPanDuplicateError(e)
      if (panDup) {
        setPanDialog({
          open: true,
          duplicates: panDup.duplicates,
          elevated: panDup.elevatedWarning,
          retryConfirm: true,
        })
        return
      }
      const anyE: any = e
      setError(anyE?.error ?? 'Save failed')
    }
  }

  const onInvalid = () => {
    const errs = form.formState.errors
    const labels: string[] = []
    const walk = (obj: Record<string, any>, prefix = '') => {
      for (const [k, v] of Object.entries(obj)) {
        const path = prefix ? `${prefix}.${k}` : k
        if (v?.message) {
          const rule = fieldRules.find((r) => r.fieldKey === path || r.fieldKey === k)
          labels.push(rule?.label ? `${rule.label}: ${v.message}` : `${path}: ${v.message}`)
        } else if (v && typeof v === 'object') walk(v, path)
      }
    }
    walk(errs as any)
    setMissingSummary(labels)
    setError(labels.length ? 'Please fix the highlighted fields before saving.' : 'Validation failed.')
  }

  const isNepal = form.watch('country').trim().toLowerCase() === 'nepal'
  const isCashCustomer = form.watch('isCashCustomer')

  return (
    <Stack spacing={2}>
      <Box
        sx={{
          p: 2,
          position: { xs: 'sticky', md: 'static' },
          top: { xs: 64, md: 'auto' },
          zIndex: 2,
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', gap: 1.5 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h5" sx={{ lineHeight: 1.2 }}>
              {mode === 'create'
                ? 'New Customer'
                : loading
                  ? 'Customer'
                  : `Customer: ${form.getValues().code}`}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Basic info • PAN rules • Credit policy • Notifications • UDF
            </Typography>
          </Box>

          <Stack direction="row" spacing={1} sx={{ justifyContent: { xs: 'stretch', md: 'flex-end' } }}>
            <Button variant="outlined" onClick={() => nav('/customers')} fullWidth={isMobile}>
              Back
            </Button>
            <Button
              variant="contained"
              disabled={loading}
              fullWidth={isMobile}
              onClick={form.handleSubmit(() => onSubmit(false), onInvalid)}
            >
              Save
            </Button>
          </Stack>
        </Stack>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {saveSuccess ? <Alert severity="success">Customer saved to the database.</Alert> : null}

      {missingSummary.length > 0 ? (
        <Alert severity="warning">
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            Required fields to complete
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2 }}>
            {missingSummary.map((line) => (
              <li key={line}>
                <Typography variant="body2">{line}</Typography>
              </li>
            ))}
          </Box>
        </Alert>
      ) : null}

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Basic Info
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        <Stack spacing={2} direction={{ xs: 'column', md: 'row' }}>
          <TextField
            label="Customer Code"
            fullWidth
            disabled={mode !== 'create'}
            slotProps={{
              input: {
                readOnly: mode === 'create',
                endAdornment:
                  mode === 'create' ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => void suggestNextCode()} title="Suggest next code">
                        <RefreshIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
              },
            }}
            {...form.register('code', { setValueAs: (v) => String(v).toUpperCase() })}
            error={!!form.formState.errors.code}
            helperText={
              (form.formState.errors.code?.message as any) ??
              (mode === 'create'
                ? 'Auto-generated (CG00001, CG00002, …). Immutable after first save.'
                : 'Read-only — cannot change after first save.')
            }
          />
          <TextField
            label="Customer Name"
            fullWidth
            {...form.register('name')}
            error={!!form.formState.errors.name}
            helperText={form.formState.errors.name?.message as any}
          />
        </Stack>

        <Stack spacing={2} direction={{ xs: 'column', md: 'row' }} sx={{ mt: 2 }}>
          <TextField
            label="Country"
            fullWidth
            {...form.register('country')}
            error={!!form.formState.errors.country}
            helperText={form.formState.errors.country?.message as any}
          />

          <FormControl fullWidth>
            <InputLabel>Customer Type</InputLabel>
            <Controller
              name="customerType"
              control={form.control}
              render={({ field }) => (
                <Select label="Customer Type" {...field}>
                  <MenuItem value="OTHER">Other</MenuItem>
                  <MenuItem value="PROPRIETORSHIP">Proprietorship</MenuItem>
                  <MenuItem value="PVT_LTD">Private Limited (Pvt. Ltd.)</MenuItem>
                </Select>
              )}
            />
          </FormControl>
        </Stack>

        <Stack direction="row" spacing={2} sx={{ mt: 2, alignItems: 'center' }}>
          <FormControlLabel
            control={
              <Controller
                name="isCashCustomer"
                control={form.control}
                render={({ field }) => (
                  <Switch checked={field.value} onChange={(_, checked) => field.onChange(checked)} />
                )}
              />
            }
            label="Generic Cash Customer (PAN optional)"
          />
          {isNepal ? <Chip label="Nepal PAN rules" color="primary" size="small" /> : <Chip label="Foreign customer" size="small" />}
        </Stack>
      </Box>

      {fieldVisible.pan !== false ? (
        <Box sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            Tax Info
          </Typography>
          <Divider sx={{ my: 1.5 }} />
          <TextField
            label={isNepal ? 'PAN (Nepal - 9 digits)' : 'PAN / Tax ID (optional)'}
            fullWidth
            disabled={isCashCustomer}
            {...form.register('pan')}
            onBlur={() => void runPanCheck()}
            error={!!form.formState.errors.pan}
            helperText={
              (form.formState.errors.pan?.message as any) ??
              (isCashCustomer
                ? 'Generic cash customer — PAN not required.'
                : isNepal
                  ? 'Nepal: exactly 9 numeric digits.'
                  : 'Foreign: any format allowed.')
            }
          />
          {panLive && panLive.duplicates.length > 0 ? (
            <Alert severity={panLive.elevated ? 'warning' : 'info'} sx={{ mt: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                {panLive.elevated
                  ? 'Elevated warning: Pvt. Ltd. with duplicate PAN'
                  : 'This PAN is already used by:'}
              </Typography>
              <Box component="ul" sx={{ m: 0.5, pl: 2 }}>
                {panLive.duplicates.map((d: any) => (
                  <li key={d.id}>
                    <Typography variant="body2">{d.name}</Typography>
                  </li>
                ))}
              </Box>
            </Alert>
          ) : null}
        </Box>
      ) : null}

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Credit Policy
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        <Stack spacing={2} direction={{ xs: 'column', md: 'row' }}>
          {fieldVisible.credit_days !== false ? (
            <Box sx={{ flex: 1 }}>
              <TextField
                label="Credit Days (0 = unlimited)"
                type="number"
                fullWidth
                {...form.register('creditDays')}
                error={!!form.formState.errors.creditDays}
                helperText={form.formState.errors.creditDays?.message as any}
              />
              <FormControl fullWidth sx={{ mt: 1 }}>
                <InputLabel>Action when exceeded</InputLabel>
                <Controller
                  name="creditDaysAction"
                  control={form.control}
                  render={({ field }) => (
                    <Select label="Action when exceeded" {...field}>
                      <MenuItem value="IGNORE">Ignore</MenuItem>
                      <MenuItem value="WARN">Warn</MenuItem>
                      <MenuItem value="BLOCK">Block</MenuItem>
                    </Select>
                  )}
                />
              </FormControl>
            </Box>
          ) : null}

          {fieldVisible.credit_limit !== false ? (
            <Box sx={{ flex: 1 }}>
              <TextField
                label="Credit Limit (NPR)"
                type="number"
                fullWidth
                {...form.register('creditLimit')}
                error={!!form.formState.errors.creditLimit}
                helperText={form.formState.errors.creditLimit?.message as any}
              />
              <FormControl fullWidth sx={{ mt: 1 }}>
                <InputLabel>Action when exceeded</InputLabel>
                <Controller
                  name="creditLimitAction"
                  control={form.control}
                  render={({ field }) => (
                    <Select label="Action when exceeded" {...field}>
                      <MenuItem value="IGNORE">Ignore</MenuItem>
                      <MenuItem value="WARN">Warn</MenuItem>
                      <MenuItem value="BLOCK">Block</MenuItem>
                    </Select>
                  )}
                />
              </FormControl>
            </Box>
          ) : null}
        </Stack>
      </Box>

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Contact & Address
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        <Stack spacing={2} direction={{ xs: 'column', md: 'row' }}>
          <TextField
            label="Contact Person"
            fullWidth
            {...form.register('contactPerson')}
            error={!!form.formState.errors.contactPerson}
            helperText={form.formState.errors.contactPerson?.message as any}
          />
          <TextField
            label="Phone"
            fullWidth
            {...form.register('phone')}
            error={!!form.formState.errors.phone}
            helperText={form.formState.errors.phone?.message as any}
          />
          <TextField
            label="Email"
            fullWidth
            {...form.register('email')}
            error={!!form.formState.errors.email}
            helperText={form.formState.errors.email?.message as any}
          />
        </Stack>

        <Stack spacing={2} direction={{ xs: 'column', md: 'row' }} sx={{ mt: 2 }}>
          <Box sx={{ flex: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Billing Address (fixed per bill)
            </Typography>
            <TextField
              label="Address"
              fullWidth
              sx={{ mb: 1 }}
              {...form.register('billingAddress1')}
              error={!!form.formState.errors.billingAddress1}
              helperText={form.formState.errors.billingAddress1?.message as any}
            />
            <TextField
              label="City"
              fullWidth
              {...form.register('billingCity')}
              error={!!form.formState.errors.billingCity}
              helperText={form.formState.errors.billingCity?.message as any}
            />
          </Box>
          <Box sx={{ flex: 1 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Shipping Address (can be overridden at billing)
            </Typography>
            <TextField label="Address" fullWidth sx={{ mb: 1 }} {...form.register('shippingAddress1')} />
            <TextField label="City" fullWidth {...form.register('shippingCity')} />
          </Box>
        </Stack>
      </Box>

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Rate Scheme
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        <FormControl fullWidth>
          <InputLabel>Rate Scheme</InputLabel>
          <Controller
            name="rateSchemeId"
            control={form.control}
            render={({ field }) => (
              <Select label="Rate Scheme" {...field} value={field.value ?? ''}>
                <MenuItem value="">(None)</MenuItem>
                {schemes.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name}
                  </MenuItem>
                ))}
              </Select>
            )}
          />
        </FormControl>
      </Box>

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          Notifications
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: 'center' }}>
          <FormControlLabel control={<Switch {...form.register('notifSms')} />} label="SMS" />
          <FormControlLabel control={<Switch {...form.register('notifWhatsapp')} />} label="WhatsApp" />
          <FormControlLabel control={<Switch {...form.register('notifEmail')} />} label="Email" />
        </Stack>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mt: 2 }}>
          <TextField
            label="Notification Phone"
            fullWidth
            disabled={!form.watch('notifSms') && !form.watch('notifWhatsapp')}
            {...form.register('notifPhone')}
            error={!!form.formState.errors.notifPhone}
            helperText={form.formState.errors.notifPhone?.message as any}
          />
          <TextField
            label="Notification Email"
            fullWidth
            disabled={!form.watch('notifEmail')}
            {...form.register('notifEmailTo')}
            error={!!form.formState.errors.notifEmailTo}
            helperText={form.formState.errors.notifEmailTo?.message as any}
          />
        </Stack>
      </Box>

      <Box sx={{ p: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          UDFs
        </Typography>
        <Divider sx={{ my: 1.5 }} />

        {udfs.length === 0 ? (
          <Typography color="text.secondary">No UDF definitions yet. Create them in Admin → UDF.</Typography>
        ) : (
          <Stack spacing={2}>
            {udfs
              .filter((d) => d.isActive)
              .map((d) => (
                <Controller
                  key={d.id}
                  name={`udfValues.${d.id}` as any}
                  control={form.control}
                  render={({ field }) => (
                    <TextField
                      label={`${d.name} (${d.type})`}
                      fullWidth
                      value={field.value ?? ''}
                      onChange={field.onChange}
                    />
                  )}
                />
              ))}
          </Stack>
        )}
      </Box>

      {mode === 'edit' && audit ? (
        <Box sx={{ p: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            Audit trail
          </Typography>
          <Divider sx={{ my: 1 }} />
          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            Credit policy changes
          </Typography>
          {audit.creditPolicy.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No credit policy changes logged.
            </Typography>
          ) : (
            audit.creditPolicy.slice(0, 5).map((row: any, i: number) => (
              <Typography key={i} variant="body2" sx={{ py: 0.25 }}>
                {row.userName}: credit days {row.oldCreditDays}→{row.newCreditDays}, limit {row.oldCreditLimit}→
                {row.newCreditLimit}
              </Typography>
            ))
          )}
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mt: 1 }}>
            Field changes
          </Typography>
          {audit.fieldChanges.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No field history yet.
            </Typography>
          ) : (
            audit.fieldChanges.slice(0, 8).map((row: any, i: number) => (
              <Typography key={i} variant="body2" sx={{ py: 0.25 }}>
                {row.fieldName}: {row.oldValue} → {row.newValue} ({row.userName})
              </Typography>
            ))
          )}
        </Box>
      ) : null}

      <Dialog open={panDialog.open} onClose={() => {}}>
        <DialogTitle>Duplicate PAN</DialogTitle>
        <DialogContent>
          {panDialog.elevated ? (
            <Alert severity="warning" sx={{ mb: 2 }}>
              Special warning: This Private Limited (Pvt. Ltd.) company uses a PAN that already exists. Please
              investigate before continuing.
            </Alert>
          ) : null}
          <Typography sx={{ mb: 1 }}>This PAN is already used by:</Typography>
          <Box component="ul" sx={{ m: 0, pl: 2, mb: 2 }}>
            {panDialog.duplicates.map((d: any) => (
              <li key={d.id}>
                <Typography sx={{ fontWeight: 700 }}>{d.name}</Typography>
              </li>
            ))}
          </Box>
          <Typography>Continue?</Typography>
        </DialogContent>
        <DialogActions>
          <Button
            variant="outlined"
            onClick={() => {
              setPanDialog({ open: false, duplicates: [], elevated: false, retryConfirm: false })
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              setPanDialog({ open: false, duplicates: [], elevated: false, retryConfirm: false })
              void form.handleSubmit(() => onSubmit(true))()
            }}
          >
            Continue
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  )
}

