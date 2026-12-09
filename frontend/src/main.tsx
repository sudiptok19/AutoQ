import { StrictMode, lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { AuthProvider, useAuth } from './auth/auth'
import { AppShell } from './layout/AppShell'
import { Spinner } from './components/ui'
import Login from './pages/Login'
import Landing from './pages/Landing'

try { document.documentElement.dataset.theme = localStorage.getItem('autoq-theme') || 'light' } catch { document.documentElement.dataset.theme = 'light' }

const Overview = lazy(() => import('./pages/Overview'))
const Lots = lazy(() => import('./pages/Lots'))
const Parts = lazy(() => import('./pages/Parts'))
const Inspect = lazy(() => import('./pages/Inspect'))
const Containment = lazy(() => import('./pages/Containment'))
const Packing = lazy(() => import('./pages/Packing'))
const Dispatch = lazy(() => import('./pages/Dispatch'))
const Trace = lazy(() => import('./pages/Trace'))
const Spc = lazy(() => import('./pages/Spc'))
const Audit = lazy(() => import('./pages/Audit'))
const Recalls = lazy(() => import('./pages/Recalls'))
const Reports = lazy(() => import('./pages/Reports'))
const UnitPage = lazy(() => import('./pages/UnitPage'))
const Scanner = lazy(() => import('./pages/Scanner'))

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 3000, retry: (n, e: any) => n < 1 && !(e?.status >= 400 && e?.status < 500), refetchOnWindowFocus: false } } })

function Gate() {
  const { user, loading } = useAuth()
  if (loading) return <Spinner label="Restoring session…" />
  if (!user) return <Login />
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/scanner" element={<Scanner />} />
        <Route element={<AppShell />}>
          <Route index element={<Overview />} />
          <Route path="parts" element={<Parts />} />
          <Route path="parts/:id" element={<Parts />} />
          <Route path="lots" element={<Lots />} />
          <Route path="lots/:id" element={<Lots />} />
          <Route path="units/:id" element={<UnitPage />} />
          <Route path="inspect" element={<Inspect />} />
          <Route path="containment" element={<Containment />} />
          <Route path="packing" element={<Packing />} />
          <Route path="dispatch" element={<Dispatch />} />
          <Route path="trace" element={<Trace />} />
          <Route path="spc" element={<Spc />} />
          <Route path="recalls" element={<Recalls />} />
          <Route path="recalls/:id" element={<Recalls />} />
          <Route path="reports" element={<Reports />} />
          <Route path="reports/:id" element={<Reports />} />
          <Route path="audit" element={<Audit />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

/* The opening screen plays once per browser session. Never on the dock phone scanner, nor in automated browser
   tests (navigator.webdriver), so it can't sit in front of a worker or a test. ?landing=1 shows it on demand. */
const LANDING_SEEN = 'autoq-landing-seen'
function wantsLanding(): boolean {
  const asked = new URLSearchParams(window.location.search).get('landing')
  if (asked === '1') return true
  if (asked === '0' || window.location.pathname.startsWith('/scanner') || navigator.webdriver) return false
  try { return sessionStorage.getItem(LANDING_SEEN) !== '1' } catch { return true }
}
function Entry() {
  const [landing, setLanding] = useState(wantsLanding)
  if (landing) return <Landing onEnter={() => { try { sessionStorage.setItem(LANDING_SEEN, '1') } catch { /* shows again next load */ } setLanding(false) }} />
  return <Gate />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider><BrowserRouter><Entry /></BrowserRouter></AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
