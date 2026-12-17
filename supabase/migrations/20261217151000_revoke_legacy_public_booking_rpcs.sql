-- Mantém somente a assinatura atual do pedido público (com veículo e documento).
revoke execute on function public.solicitar_lavagem(text,uuid,uuid,uuid,text,text,text,timestamptz) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text) from public, anon, authenticated;
revoke execute on function public.solicitar_lavagem_com_comprovante(text,uuid,uuid,uuid,text,text,text,timestamptz,boolean,boolean,boolean,text,text,text,boolean) from public, anon, authenticated;

