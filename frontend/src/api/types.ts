export type CreditAction = 'IGNORE' | 'WARN' | 'BLOCK'
export type CustomerType = 'OTHER' | 'PROPRIETORSHIP' | 'PVT_LTD'

export type CustomerListItem = {
  id: string
  code: string
  name: string
  country: string
  customerType: CustomerType
  pan?: string
  isCashCustomer: boolean
}

export type Customer = {
  id: string
  code: string
  name: string
  country: string
  customerType: CustomerType
  pan?: string
  isCashCustomer: boolean
  contactPerson?: string
  phone?: string
  email?: string
  billingAddress?: Record<string, unknown>
  shippingAddress?: Record<string, unknown>
  creditDays: number
  creditDaysAction: CreditAction
  creditLimit: number
  creditLimitAction: CreditAction
  rateSchemeId?: string | null
  notifications: Record<string, unknown>
  udfValues?: Record<string, unknown>
}

export type UdfDefinition = {
  id: string
  name: string
  type: 'text' | 'number' | 'date' | 'dropdown'
  options?: Record<string, unknown>
  isActive: boolean
}

export type FieldConfig = { key: string; visible: boolean }

export type CustomerFieldRule = {
  fieldKey: string
  label: string
  required: boolean
  section: string
  sortOrder: number
  helpText?: string
}

export type SqlStatement = { purpose: string; sql: string }

export type MissingField = { key: string; label: string; message: string }

export type RateSchemePrice = { productCode: string; price: number }
export type RateScheme = { id: string; name: string; prices?: RateSchemePrice[] }

