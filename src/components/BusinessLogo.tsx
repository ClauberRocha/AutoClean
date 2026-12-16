import { useRef, useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { toast } from 'sonner'
import { db, result, type Business } from '../data'
import { isLogoFile, logoFileError, logoFormats, uploadBusinessLogo } from '../businessLogo'
import { useSession } from '../session'

export function BusinessLogo({business}:{business:Business}) {
  const fileInput=useRef<HTMLInputElement>(null)
  const [uploading,setUploading]=useState(false)
  const [failedUrl,setFailedUrl]=useState<string>()
  const cache=useQueryClient()
  const id=useSession()!.user.id
  const logo=business.logo_url!==failedUrl ? business.logo_url : undefined
  const initials=business.nome.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR')
  const label=logo?'Alterar logotipo':'Adicionar logotipo'

  async function selectFile(event:ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0]
    event.currentTarget.value=''
    if(!file) return
    if(!isLogoFile(file)) { toast.error(logoFileError); return }
    setUploading(true)
    let uploaded:string|undefined
    try {
      const {path,url}=await uploadBusinessLogo(id,file)
      uploaded=path
      const business=await result<Business>(db.from('negocios').update({logo_url:url}).eq('user_id',id).select().single())
      uploaded=undefined
      cache.setQueryData([id,'negocios'],business)
      void cache.invalidateQueries({queryKey:['public',business.slug]})
      toast.success('Logotipo atualizado.')
    } catch {
      if(uploaded) await db.storage.from('logos').remove([uploaded]).catch(()=>{})
      toast.error('Não foi possível atualizar o logotipo. Tente novamente.')
    } finally { setUploading(false) }
  }

  return <div className="shrink-0">
    <input ref={fileInput} type="file" accept={logoFormats} hidden onChange={selectFile}/>
    <button type="button" aria-label={label} title={label} disabled={uploading} aria-busy={uploading}
      onClick={()=>fileInput.current?.click()}
      className="relative grid size-16 place-items-center rounded-2xl border border-border bg-accent text-xl font-bold text-accent-foreground transition hover:brightness-110 disabled:opacity-60">
      {logo ? <img src={logo} alt="" className="size-full rounded-2xl object-cover" onError={()=>setFailedUrl(logo)}/> : <span aria-hidden>{initials}</span>}
      <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground ring-2 ring-background"><Camera size={14} aria-hidden/></span>
    </button>
  </div>
}
