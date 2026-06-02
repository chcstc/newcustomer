import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
import { CustomersListPage } from './pages/CustomersListPage'
import { CustomerFormPage } from './pages/CustomerFormPage'
import { UdfAdminPage } from './pages/UdfAdminPage'
import { FieldConfigAdminPage } from './pages/FieldConfigAdminPage'
import { RateSchemesPage } from './pages/RateSchemesPage'
import { SettingsPage } from './pages/SettingsPage'
import { BillingPage } from './pages/BillingPage'
import { FeatureTogglesAdminPage } from './pages/FeatureTogglesAdminPage'
import { NotificationTemplatesAdminPage } from './pages/NotificationTemplatesAdminPage'

export default function App() {
  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<Navigate to="/customers" replace />} />
        <Route path="/customers" element={<CustomersListPage />} />
        <Route path="/customers/new" element={<CustomerFormPage mode="create" />} />
        <Route path="/customers/:id" element={<CustomerFormPage mode="edit" />} />
        <Route path="/rate-schemes" element={<RateSchemesPage />} />
        <Route path="/billing" element={<BillingPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin/udf" element={<UdfAdminPage />} />
        <Route path="/admin/field-config" element={<FieldConfigAdminPage />} />
        <Route path="/admin/features" element={<FeatureTogglesAdminPage />} />
        <Route path="/admin/notification-templates" element={<NotificationTemplatesAdminPage />} />
        <Route path="*" element={<Navigate to="/customers" replace />} />
      </Routes>
    </AppLayout>
  )
}
