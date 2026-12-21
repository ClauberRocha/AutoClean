import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery } from '@tanstack/react-query'
import { db, result, type Business } from './data'

export const SessionContext = createContext<Session | null | undefined>(undefined)
export const useSession = () => useContext(SessionContext)
export const RecoveryContext = createContext<{recovery:boolean;finish:()=>void}>({recovery:false,finish:()=>{}})
export const useRecovery = () => useContext(RecoveryContext)

export function useBusiness() {
  const id=useSession()?.user.id
  return useQuery({queryKey:[id,'negocios'],enabled:!!id,queryFn:()=>result<Business|null>(db.from('negocios').select('*').eq('user_id',id!).maybeSingle())})
}

export function useAdmin(){
  const id=useSession()?.user.id
  return useQuery({
    queryKey:[id,'consulti-admin'],enabled:!!id,staleTime:0,refetchInterval:60000,
    queryFn:async()=>!!(await result<{role:string}|null>(
      db.from('user_roles').select('role').eq('user_id',id!).eq('role','admin').maybeSingle()))
  })
}

export function useCommercialProfile(){
  const id=useSession()?.user.id
  return useQuery({
    queryKey:[id,'perfil-comercial'],enabled:!!id,refetchInterval:60000,
    queryFn:()=>result<{plano_comercial:string|null;plano:string;trial_ends_at:string;assinatura_ate:string|null;mensalidade:number|null;suspensa:boolean}>(
      db.from('profiles').select('plano_comercial,plano,trial_ends_at,assinatura_ate,mensalidade,suspensa').eq('id',id!).single())
  })
}
export function useFeatures(){
  const {data}=useCommercialProfile()
  const tier=data ? data.plano_comercial??'Premium' : null
  return {pro:tier==='Profissional'||tier==='Premium',premium:tier==='Premium'}
}
