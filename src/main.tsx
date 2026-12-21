import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { Toaster } from './components/ui/sonner'
import App from './App'
import SessionProvider from './SessionProvider'
import './index.css'

// Após um novo deploy, abas abertas podem pedir arquivos que não existem mais.
// Recarrega uma vez para buscar a versão atual em vez de exibir erro.
window.addEventListener('vite:preloadError', event => {
  const key = 'autoclean-reload-at'
  try {
    const last = Number(sessionStorage.getItem(key) ?? 0)
    if (Date.now() - last < 30000) return
    sessionStorage.setItem(key, String(Date.now()))
  } catch { /* armazenamento indisponível: recarrega mesmo assim */ }
  event.preventDefault()
  location.reload()
})

const client = new QueryClient({defaultOptions:{queries:{staleTime:20000,retry:1}}})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} storageKey="autoclean-theme">
      <QueryClientProvider client={client}>
        <BrowserRouter><SessionProvider><App/><Toaster richColors position="top-center"/></SessionProvider></BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>
)
