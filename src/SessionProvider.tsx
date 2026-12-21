import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { db, recoveryLink } from './data'
import { RecoveryContext, SessionContext } from './session'

export default function SessionProvider({children}:{children:ReactNode}) {
  const [session,setSession]=useState<Session|null>()
  const [recovery,setRecovery]=useState(recoveryLink)
  const query=useQueryClient()
  useEffect(()=>{
    let current:string|undefined
    const {data:{subscription}}=db.auth.onAuthStateChange((event,next)=>{
      if(event==='PASSWORD_RECOVERY') setRecovery(true)
      if(event==='SIGNED_OUT') setRecovery(false)
      if(current && current!==next?.user.id) query.removeQueries({predicate:entry=>entry.queryKey[0]===current})
      current=next?.user.id
      setSession(next)
    })
    return ()=>subscription.unsubscribe()
  },[query])
  const finish=useCallback(()=>setRecovery(false),[])
  const recoveryState=useMemo(()=>({recovery,finish}),[recovery,finish])
  return <SessionContext.Provider value={session}><RecoveryContext.Provider value={recoveryState}>{children}</RecoveryContext.Provider></SessionContext.Provider>
}
