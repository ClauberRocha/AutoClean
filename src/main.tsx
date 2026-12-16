import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { Toaster } from './components/ui/sonner'
import App from './App'
import SessionProvider from './SessionProvider'
import './index.css'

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
