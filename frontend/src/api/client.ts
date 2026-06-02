import type {
  Customer,
  CustomerFieldRule,
  CustomerListItem,
  FieldConfig,
  MissingField,
  RateScheme,
  SqlStatement,
  UdfDefinition,
} from './types'

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8080'

type ApiError = { error: string; details?: Record<string, unknown> }

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'demo-user',
      'X-User-Name': 'Demo User',
      ...(init?.headers ?? {}),
    },
  })

  if (!res.ok) {
    let body: any = null
    try {
      body = await res.json()
    } catch {
      // ignore
    }
    const err: ApiError & { status?: number; raw?: unknown } = body?.error
      ? { ...body, status: res.status, raw: body }
      : { error: `http_${res.status}`, status: res.status, raw: body }
    throw err
  }

  return (await res.json()) as T
}

export async function listCustomers(query = ''): Promise<CustomerListItem[]> {
  const data = await apiFetch<{ items: CustomerListItem[] }>(
    `/api/customers?query=${encodeURIComponent(query)}`,
  )
  return data.items
}

export async function getCustomer(id: string): Promise<Customer> {
  return await apiFetch<Customer>(`/api/customers/${encodeURIComponent(id)}`)
}

export type SaveCustomerInput = Omit<Customer, 'id' | 'notifications'> & {
  notifications: Record<string, unknown>
  confirmDuplicatePAN?: boolean
}

export async function createCustomer(
  input: SaveCustomerInput,
): Promise<{ id: string; sql?: SqlStatement[] }> {
  return await apiFetch<{ id: string; sql?: SqlStatement[] }>(`/api/customers`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function updateCustomer(
  id: string,
  input: SaveCustomerInput,
): Promise<{ ok: boolean; sql?: SqlStatement[] }> {
  return await apiFetch<{ ok: boolean; sql?: SqlStatement[] }>(`/api/customers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export async function getCustomerFieldRules(): Promise<{
  items: CustomerFieldRule[]
  validationSql: string
}> {
  return await apiFetch(`/api/customers/field-rules`)
}

export async function getNextCustomerCode(): Promise<{
  code: string
  prefix: string
  format: string
  description: string
}> {
  return await apiFetch(`/api/customers/next-code`)
}

export function formatCustomerDeleteError(e: unknown): string {
  const anyE: any = e
  const raw = anyE?.raw ?? anyE
  if (raw?.error === 'customer_in_use') {
    return raw.message ?? 'Cannot delete: customer is used in billing, sales, or financial transactions.'
  }
  return anyE?.error ?? 'Delete failed'
}

export async function deleteCustomer(id: string): Promise<{ ok: boolean }> {
  return await apiFetch<{ ok: boolean }>(`/api/customers/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function checkPan(input: {
  country: string
  pan: string
  customerType: string
  customerId?: string
}): Promise<{ duplicate: boolean; duplicates: any[]; elevatedWarning: boolean }> {
  return await apiFetch(`/api/customers/pan-check`, {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function listUdfDefinitions(): Promise<UdfDefinition[]> {
  const data = await apiFetch<{ items: UdfDefinition[] }>(`/api/udf/definitions`)
  return data.items
}

export async function createUdfDefinition(input: {
  name: string
  type: string
  options?: Record<string, unknown>
}): Promise<{ id: string }> {
  return await apiFetch(`/api/udf/definitions`, { method: 'POST', body: JSON.stringify(input) })
}

export async function updateUdfDefinition(
  id: string,
  input: { name: string; type: string; isActive: boolean; options?: Record<string, unknown> },
): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/udf/definitions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export async function deleteUdfDefinition(id: string): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/udf/definitions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function getFieldConfig(): Promise<FieldConfig[]> {
  const data = await apiFetch<{ items: FieldConfig[] }>(`/api/field-config`)
  return data.items
}

export async function updateFieldConfig(items: FieldConfig[]): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/field-config`, { method: 'PUT', body: JSON.stringify({ items }) })
}

export async function listRateSchemes(): Promise<RateScheme[]> {
  const data = await apiFetch<{ items: RateScheme[] }>(`/api/rate-schemes`)
  return data.items
}

export async function getRateScheme(id: string): Promise<RateScheme> {
  return await apiFetch(`/api/rate-schemes/${encodeURIComponent(id)}`)
}

export async function createRateScheme(input: { name: string; prices: any[] }): Promise<{ id: string }> {
  return await apiFetch(`/api/rate-schemes`, { method: 'POST', body: JSON.stringify(input) })
}

export async function updateRateScheme(id: string, input: { name: string; prices: any[] }): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/rate-schemes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export async function deleteRateScheme(id: string): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/rate-schemes/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function isValidationError(e: unknown): {
  details: Record<string, string>
  missingFields: MissingField[]
  sql: SqlStatement[]
} | null {
  const anyE: any = e
  const raw = anyE?.raw ?? anyE
  if (raw?.error === 'validation_failed' && raw?.details) {
    return {
      details: raw.details as Record<string, string>,
      missingFields: (raw.missingFields ?? []) as MissingField[],
      sql: (raw.sql ?? []) as SqlStatement[],
    }
  }
  return null
}

export async function getCustomerAudit(id: string): Promise<{
  creditPolicy: any[]
  fieldChanges: any[]
}> {
  return await apiFetch(`/api/customers/${encodeURIComponent(id)}/audit`)
}

export async function checkCustomerCredit(
  customerId: string,
  amount: number,
): Promise<Record<string, unknown>> {
  return await apiFetch(
    `/api/customers/${encodeURIComponent(customerId)}/credit-check?amount=${encodeURIComponent(String(amount))}`,
  )
}

export async function checkInvoiceCredit(input: {
  customerId: string
  invoiceAmount: number
}): Promise<Record<string, unknown>> {
  return await apiFetch(`/api/billing/invoices/check-credit`, {
    method: 'POST',
    body: JSON.stringify({ customerId: input.customerId, invoiceAmount: input.invoiceAmount }),
  })
}

export async function createInvoice(input: {
  customerId: string
  amount: number
  shippingAddress?: Record<string, unknown>
  confirmCreditWarning?: boolean
  productCode?: string
}): Promise<any> {
  return await apiFetch(`/api/billing/invoices`, { method: 'POST', body: JSON.stringify(input) })
}

export type FeatureToggle = { key: string; label: string; enabled: boolean }

export async function listFeatureToggles(): Promise<FeatureToggle[]> {
  const data = await apiFetch<{ items: FeatureToggle[] }>(`/api/admin/feature-toggles`)
  return data.items
}

export async function updateFeatureToggles(items: FeatureToggle[]): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/admin/feature-toggles`, { method: 'PUT', body: JSON.stringify({ items }) })
}

export type NotificationTemplate = {
  id: string
  channel: string
  eventType: string
  subject?: string
  bodyTemplate: string
  isActive: boolean
}

export async function listNotificationTemplates(): Promise<NotificationTemplate[]> {
  const data = await apiFetch<{ items: NotificationTemplate[] }>(`/api/admin/notification-templates`)
  return data.items
}

export async function updateNotificationTemplate(
  id: string,
  input: { subject: string; bodyTemplate: string; isActive: boolean },
): Promise<{ ok: boolean }> {
  return await apiFetch(`/api/admin/notification-templates/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function isCreditWarningError(e: unknown): { credit: Record<string, unknown> } | null {
  const raw: any = (e as any)?.raw ?? e
  if (raw?.error === 'credit_warning') return { credit: raw.credit ?? {} }
  return null
}

export function isCreditBlockedError(e: unknown): { credit: Record<string, unknown>; message?: string } | null {
  const raw: any = (e as any)?.raw ?? e
  if (raw?.error === 'credit_blocked') return { credit: raw.credit ?? {}, message: raw.message }
  return null
}

export function isPanDuplicateError(e: unknown): { duplicates: any[]; elevatedWarning: boolean } | null {
  const anyE: any = e
  if (anyE?.error === 'pan_duplicate' && anyE?.raw?.duplicates) {
    return { duplicates: anyE.raw.duplicates, elevatedWarning: !!anyE.raw.elevatedWarning }
  }
  if (anyE?.raw?.error === 'pan_duplicate' && anyE.raw.duplicates) {
    return { duplicates: anyE.raw.duplicates, elevatedWarning: !!anyE.raw.elevatedWarning }
  }
  return null
}

