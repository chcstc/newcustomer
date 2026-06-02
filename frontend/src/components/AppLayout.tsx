import {
  AppBar,
  Box,
  Container,
  CssBaseline,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
  useMediaQuery,
} from '@mui/material'
import PeopleIcon from '@mui/icons-material/People'
import TuneIcon from '@mui/icons-material/Tune'
import PriceChangeIcon from '@mui/icons-material/PriceChange'
import ExtensionIcon from '@mui/icons-material/Extension'
import MenuIcon from '@mui/icons-material/Menu'
import SettingsIcon from '@mui/icons-material/Settings'
import ReceiptIcon from '@mui/icons-material/Receipt'
import ToggleOnIcon from '@mui/icons-material/ToggleOn'
import NotificationsIcon from '@mui/icons-material/Notifications'
import DarkModeIcon from '@mui/icons-material/DarkMode'
import LightModeIcon from '@mui/icons-material/LightMode'
import { Link as RouterLink, useLocation } from 'react-router-dom'
import React from 'react'
import { useThemeMode } from '../theme/ThemeModeProvider'

const drawerWidth = 260

type Props = { children: React.ReactNode }

export function AppLayout({ children }: Props) {
  const loc = useLocation()
  const isMobile = useMediaQuery((t: any) => t.breakpoints.down('md'))
  const [open, setOpen] = React.useState(false)
  const { mode, toggle } = useThemeMode()

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Box
        sx={{
          px: 2,
          py: 2,
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          background:
            mode === 'dark'
              ? 'radial-gradient(800px 240px at 10% 0%, rgba(46,117,182,0.35), transparent 60%)'
              : 'radial-gradient(800px 240px at 10% 0%, rgba(46,117,182,0.18), transparent 60%)',
        }}
      >
        <Typography variant="h6" sx={{ fontWeight: 900, lineHeight: 1.1 }}>
          Customer Master
        </Typography>
        <Typography variant="body2" color="text.secondary">
          PAN • Credit • Rate schemes • UDF
        </Typography>
      </Box>

      <Box sx={{ overflow: 'auto', p: 1 }}>
        <List sx={{ py: 0 }}>
          <NavItem
            to="/customers"
            label="Customers"
            icon={<PeopleIcon />}
            selected={loc.pathname.startsWith('/customers')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/rate-schemes"
            label="Rate Schemes"
            icon={<PriceChangeIcon />}
            selected={loc.pathname.startsWith('/rate-schemes')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/billing"
            label="Billing"
            icon={<ReceiptIcon />}
            selected={loc.pathname.startsWith('/billing')}
            onClick={() => setOpen(false)}
          />
        </List>
        <Divider sx={{ my: 1, borderColor: 'rgba(255,255,255,0.08)' }} />
        <List sx={{ py: 0 }}>
          <NavItem
            to="/settings"
            label="Settings"
            icon={<SettingsIcon />}
            selected={loc.pathname.startsWith('/settings')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/admin/udf"
            label="UDF Admin"
            icon={<ExtensionIcon />}
            selected={loc.pathname.startsWith('/admin/udf')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/admin/field-config"
            label="Field Visibility"
            icon={<TuneIcon />}
            selected={loc.pathname.startsWith('/admin/field-config')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/admin/features"
            label="Feature Toggles"
            icon={<ToggleOnIcon />}
            selected={loc.pathname.startsWith('/admin/features')}
            onClick={() => setOpen(false)}
          />
          <NavItem
            to="/admin/notification-templates"
            label="Notification Templates"
            icon={<NotificationsIcon />}
            selected={loc.pathname.startsWith('/admin/notification-templates')}
            onClick={() => setOpen(false)}
          />
        </List>
      </Box>
    </Box>
  )

  return (
    <Box
      sx={{
        display: 'flex',
        minHeight: '100%',
        background:
          'radial-gradient(1200px 600px at 20% 0%, rgba(46,117,182,0.22), transparent 55%), radial-gradient(1000px 500px at 90% 10%, rgba(30,58,95,0.35), transparent 55%), #0b1220',
      }}
    >
      <CssBaseline />
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar sx={{ backdropFilter: 'blur(10px)' }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 1, width: '100%' }}>
            {isMobile ? (
              <IconButton color="inherit" onClick={() => setOpen(true)} edge="start">
                <MenuIcon />
              </IconButton>
            ) : null}
            <Typography variant="h6" noWrap component="div">
              Customer Master
            </Typography>
            <Box sx={{ flex: 1 }} />
            <IconButton color="inherit" onClick={toggle} aria-label="toggle theme">
              {mode === 'dark' ? <DarkModeIcon /> : <LightModeIcon />}
            </IconButton>
            <Typography variant="body2" color="text.secondary" sx={{ display: { xs: 'none', sm: 'block' } }}>
              ERP / Billing
            </Typography>
          </Stack>
        </Toolbar>
      </AppBar>

      {isMobile ? (
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          variant="temporary"
          ModalProps={{ keepMounted: true }}
          sx={{
            [`& .MuiDrawer-paper`]: { width: drawerWidth, boxSizing: 'border-box' },
          }}
        >
          {drawer}
        </Drawer>
      ) : (
        <Drawer
          variant="permanent"
          sx={{
            width: drawerWidth,
            flexShrink: 0,
            [`& .MuiDrawer-paper`]: { width: drawerWidth, boxSizing: 'border-box' },
          }}
        >
          <Toolbar />
          {drawer}
        </Drawer>
      )}

      <Box component="main" sx={{ flexGrow: 1 }}>
        <Toolbar />
        <Container sx={{ py: { xs: 2, md: 3 }, maxWidth: 'lg' }}>
          {children}
        </Container>
      </Box>
    </Box>
  )
}

function NavItem({
  to,
  label,
  icon,
  selected,
  onClick,
}: {
  to: string
  label: string
  icon: React.ReactNode
  selected: boolean
  onClick?: () => void
}) {
  return (
    <ListItemButton
      component={RouterLink}
      to={to}
      selected={selected}
      onClick={onClick}
      sx={{
        borderRadius: 2,
        mb: 0.5,
        '&.Mui-selected': {
          backgroundColor: 'rgba(46,117,182,0.18)',
          border: '1px solid rgba(46,117,182,0.22)',
        },
      }}
    >
      <ListItemIcon>{icon}</ListItemIcon>
      <ListItemText primary={label} />
    </ListItemButton>
  )
}

