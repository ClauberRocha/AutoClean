import { lazy, Suspense } from 'react'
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
