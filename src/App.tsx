import { db } from './data'
import { useSession } from './session'
import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Boundary, Skeleton } from './ui'

const Home = lazy(() => import('./pages/Home'))
const Auth = lazy(() => import('./pages/Auth'))
const Admin = lazy(() => import('./pages/Admin'))
const Studio = lazy(() => import('./pages/Studio'))
const Public = lazy(() => import('./pages/Public'))
const Info = lazy(() => import('./pages/Info'))

export default function App() {
  const {pathname} = useLocation()
  const id=useSession()?.user.id
  const internal=pathname==='/app'||pathname.startsWith('/app/')||pathname==='/configuracoes'||pathname==='/onboarding'
  useEffect(()=>{
    if(!id||!internal) return
    function signal(){
      if(document.visibilityState!=='visible'||!navigator.onLine) return
      void db.rpc('registrar_presenca').abortSignal(AbortSignal.timeout(10000)).then(()=>{},()=>{})
    }
    signal()
    const interval=window.setInterval(signal,30000)
    document.addEventListener('visibilitychange',signal)
    window.addEventListener('online',signal)
    return ()=>{
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange',signal)
      window.removeEventListener('online',signal)
    }
  },[id,internal])
  return <Boundary key={pathname}><Suspense fallback={<Skeleton/>}><Routes>
    <Route path="/" element={<Home/>}/>
    <Route path="/login" element={<Auth/>}/>
    <Route path="/signup" element={<Auth/>}/>
    <Route path="/onboarding" element={<Studio/>}/>
    <Route path="/app/admin" element={<Admin/>}/>
    <Route path="/app/*" element={<Studio/>}/>
    <Route path="/configuracoes" element={<Studio/>}/>
    <Route path="/privacidade" element={<Info/>}/>
    <Route path="/termos" element={<Info/>}/>
    <Route path="/:slug/agendar" element={<Public/>}/>
    <Route path="/:slug" element={<Public/>}/>
    <Route path="*" element={<Info/>}/>
  </Routes></Suspense></Boundary>
}
