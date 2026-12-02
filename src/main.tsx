import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { ThemeProvider, ToastProvider, initializeAppearance } from '@tatious/ui'
import '@fontsource-variable/public-sans'
import { APPEARANCE_STORAGE_KEY, GLAZE_THEME } from './theme/palette'
import App from './App.tsx'
import './index.css'

// Create a client with sensible defaults for a glaze library
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Data doesn't change often, so cache for longer
      staleTime: 1000 * 60 * 10, // 10 minutes
      gcTime: 1000 * 60 * 30, // 30 minutes (formerly cacheTime)
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
})

// Applies the saved mode and palette before React renders, so there's no flash.
initializeAppearance(APPEARANCE_STORAGE_KEY, { defaultTheme: GLAZE_THEME })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider storageKey={APPEARANCE_STORAGE_KEY} defaultTheme={GLAZE_THEME}>
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </QueryClientProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)

// Register the PWA service worker in production only. In dev it would fight
// Vite's HMR and serve stale modules, so it stays off there.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
