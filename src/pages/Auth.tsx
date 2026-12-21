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
import { useRecovery, useSession } from '../session'
import { Brand, Page } from '../ui'

const schema = z.object({email:z.string().email('Informe um e-mail válido.'),password:z.string().optional()})
type Values = z.infer<typeof schema>
export default function Auth() {
  const signup = useLocation().pathname === '/signup'
  const session = useSession()
  const [showPassword,setShowPassword] = useState(false)
  const [forgot,setForgot] = useState(false)
  const {recovery} = useRecovery()
  const {register,handleSubmit,reset,formState:{errors,isSubmitting}} = useForm<Values>({resolver:zodResolver(schema)})
  if (session && recovery) return <NewPassword/>
  if (session) return <Navigate to="/app" replace/>
  const title = forgot ? 'Recupere sua senha' : signup ? 'Comece seu teste grátis' : 'Entre na sua conta'
  async function submit(values:Values) {
    try {
      if(forgot) { const {error}=await db.auth.resetPasswordForEmail(values.email,{redirectTo:location.origin+'/login'}); if(error) throw error; toast.success('Enviamos as instruções para seu e-mail.'); return }
      if(!values.password || values.password.length<8) { toast.error('A senha precisa ter pelo menos 8 caracteres.'); return }
      const password=values.password
      const {error} = signup ? await db.auth.signUp({email:values.email,password, options:{emailRedirectTo:location.origin+'/onboarding'}}) : await db.auth.signInWithPassword({email:values.email,password})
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
      {!forgot && <div className="label">
        <label htmlFor="auth-password">Senha</label>
        <div className="relative">
          <Input id="auth-password" className="field pr-12" type={showPassword?'text':'password'} autoComplete={signup?'new-password':'current-password'} {...register('password')}/>
          <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-xl text-muted-foreground hover:text-foreground"
            aria-label={showPassword?'Ocultar senha':'Mostrar senha'} aria-controls="auth-password" onClick={()=>setShowPassword(value=>!value)}>
            {showPassword?<EyeOff size={18} aria-hidden/>:<Eye size={18} aria-hidden/>}
          </button>
        </div>
        <span className="text-destructive">{errors.password?.message}</span>
      </div>}
      <Button className="btn" disabled={isSubmitting}>{forgot?'Enviar link de recuperação':signup?'Criar conta':'Entrar'}</Button>
    </form>
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-sm">
      {!signup && !forgot && <button type="button" className="font-semibold text-primary underline" onClick={()=>setForgot(true)}>Esqueci minha senha</button>}
      {forgot ? <button type="button" className="font-semibold text-primary underline" onClick={()=>setForgot(false)}>Voltar para o login</button> : <Link className="font-semibold text-primary underline" to={signup?'/login':'/signup'}>{signup?'Já tenho conta':'Criar uma conta'}</Link>}
      <a className="underline" href="https://consultisoftware.vercel.app/">Voltar para o site</a>
    </div>
  </section></main></Page>
}

const passwordSchema = z.object({
  password:z.string().min(8,'A senha precisa ter pelo menos 8 caracteres.').max(72,'Use no máximo 72 caracteres.'),
  confirm:z.string(),
}).refine(values=>values.password===values.confirm,{path:['confirm'],message:'As senhas não conferem.'})
type PasswordValues = z.infer<typeof passwordSchema>

function NewPassword() {
  const {finish} = useRecovery()
  const [done,setDone] = useState(false)
  const {register,handleSubmit,formState:{errors,isSubmitting}} = useForm<PasswordValues>({resolver:zodResolver(passwordSchema)})
  if (done) return <Navigate to="/app" replace/>
  async function submit(values:PasswordValues) {
    const {error} = await db.auth.updateUser({password:values.password})
    if (error) { toast.error('Não foi possível salvar a nova senha. Solicite um novo link de recuperação.'); return }
    toast.success('Senha alterada com sucesso.')
    finish()
    setDone(true)
  }
  return <Page title="Defina sua nova senha"><main className="shell grid min-h-dvh place-items-center py-10"><section className="card w-full max-w-md space-y-5">
    <Brand/><h1 className="heading">Defina sua nova senha</h1>
    <form className="grid gap-3" onSubmit={handleSubmit(submit)} noValidate>
      <label className="label">Nova senha<Input className="field" type="password" autoComplete="new-password" {...register('password')}/><span className="text-destructive">{errors.password?.message}</span></label>
      <label className="label">Confirme a nova senha<Input className="field" type="password" autoComplete="new-password" {...register('confirm')}/><span className="text-destructive">{errors.confirm?.message}</span></label>
      <Button className="btn" disabled={isSubmitting}>Salvar nova senha</Button>
    </form>
  </section></main></Page>
}
