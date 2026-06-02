import { createTheme } from '@mui/material'

export type ThemeMode = 'light' | 'dark'

export function createAppTheme(mode: ThemeMode) {
  const isDark = mode === 'dark'

  return createTheme({
    palette: {
      mode,
      primary: { main: '#2E75B6' },
      secondary: { main: '#7C4DFF' },
      background: {
        default: isDark ? '#0b1220' : '#f6f8fc',
        paper: isDark ? '#0f1a2c' : '#ffffff',
      },
      text: isDark
        ? { primary: '#e8eefc', secondary: 'rgba(232, 238, 252, 0.72)' }
        : { primary: '#0b1b33', secondary: 'rgba(11, 27, 51, 0.72)' },
    },
    shape: { borderRadius: 14 },
    typography: {
      fontFamily: `system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`,
      h5: { fontWeight: 900, letterSpacing: -0.5 },
      h6: { fontWeight: 900, letterSpacing: -0.4 },
      subtitle1: { fontWeight: 800 },
      button: { fontWeight: 800, textTransform: 'none' },
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          root: isDark
            ? {
                border: '1px solid rgba(255,255,255,0.06)',
                backgroundImage:
                  'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.01))',
                boxShadow:
                  '0 10px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)',
              }
            : {
                border: '1px solid rgba(11,27,51,0.08)',
                backgroundImage:
                  'linear-gradient(180deg, rgba(46,117,182,0.06), rgba(255,255,255,0))',
                boxShadow: '0 10px 25px rgba(11,27,51,0.08)',
              },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: { borderRadius: 12 },
          contained: {
            boxShadow: isDark
              ? '0 10px 20px rgba(46,117,182,0.25)'
              : '0 10px 20px rgba(46,117,182,0.18)',
          },
        },
      },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiSelect: { defaultProps: { size: 'small' } },
    },
  })
}

