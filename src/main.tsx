import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import Guest from './guest/Guest'
import RunBg from './guest/RunBg'
import './styles/base.css'

const Admin = lazy(() => import('./admin/Admin'))
const Qr = lazy(() => import('./qr/Qr'))
const Receipt = lazy(() => import('./guest/Receipt'))

const path = window.location.pathname
const isAdmin = path === '/admin' || path.startsWith('/admin/')
const isQr = path === '/qr' || path === '/qr/'
const isReceipt = path === '/struk' || path === '/struk/'
// Only the guest menu follows the phone's light/dark setting; the dashboard and QR page stay as they are.
if (!isAdmin && !isQr) document.documentElement.classList.add('auto-theme')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      {isAdmin ? (
        <Admin />
      ) : isQr ? (
        <Qr />
      ) : isReceipt ? (
        <Receipt />
      ) : (
        <>
          <RunBg />
          <Guest />
        </>
      )}
    </Suspense>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}
