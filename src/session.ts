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
