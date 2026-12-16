import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { db } from '../data'
import { useSession } from '../session'
import { Brand, Page } from '../ui'

const schema = z.object({email:z.string().email('Informe um e-mail válido.'),password:z.string().min(8,'A senha precisa ter pelo menos 8 caracteres.')})
type Values = z.infer<typeof schema>
export default function Auth() {
  const signup = useLocation().pathname === '/signup'
  const session = useSession()
  const [showPassword,setShowPassword] = useState(false)
  const {register,handleSubmit,reset,formState:{errors,isSubmitting}} = useForm<Values>({resolver:zodResolver(schema)})
  if (session) return <Navigate to="/app" replace/>
  const title = signup ? 'Comece seu teste grátis' : 'Entre na sua conta'
  async function submit(values:Values) {
    try {
      const {error} = signup ? await db.auth.signUp({...values, options:{emailRedirectTo:location.origin+'/onboarding'}}) : await db.auth.signInWithPassword(values)
      if (error) throw error
      if(signup) reset()
      toast.success(signup ? 'Confira seu e-mail para confirmar a conta.' : 'Acesso realizado.')
    } catch {
      toast.error(signup ? 'Não foi possível criar sua conta. Confira os dados e tente novamente.' : 'Não foi possível entrar. Confira o e-mail, a senha e a confirmação do cadastro.')
    }
  }
  return <Page title={title}><main className="shell grid min-h-dvh place-items-center py-10"><section className="card w-full max-w-md space-y-5">
    <Brand/><h1 className="heading">{title}</h1>
    <form className="grid gap-3" onSubmit={handleSubmit(submit)} noValidate>
      <label className="label">E-mail<Input className="field" type="email" autoComplete="email" {...register('email')}/><span className="text-destructive">{errors.email?.message}</span></label>
      <div className="label">
        <label htmlFor="auth-password">Senha</label>
        <div className="relative">
          <Input id="auth-password" className="field pr-12" type={showPassword?'text':'password'} autoComplete={signup?'new-password':'current-password'} {...register('password')}/>
          <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xl text-muted-foreground hover:text-foreground"
            aria-label={showPassword?'Ocultar senha':'Mostrar senha'} aria-controls="auth-password" onClick={()=>setShowPassword(value=>!value)}>
            {showPassword?<EyeOff size={18} aria-hidden/>:<Eye size={18} aria-hidden/>}
          </button>
        </div>
        <span className="text-destructive">{errors.password?.message}</span>
      </div>
      <Button className="btn" disabled={isSubmitting}>{signup?'Criar conta':'Entrar'}</Button>
    </form>
    <Link className="font-semibold text-primary" to={signup?'/login':'/signup'}>{signup?'Já tenho conta':'Criar uma conta'}</Link>
  </section></main></Page>
}
