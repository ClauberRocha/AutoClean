import { Link, useLocation } from 'react-router-dom'
import { Brand, Page } from '../ui'

export default function Info() {
  const path = useLocation().pathname
  const privacy = path === '/privacidade'
  const terms = path === '/termos'
  const title = privacy ? 'Política de privacidade' : terms ? 'Termos de uso' : 'Página não encontrada'
  return <Page title={title}><main className="shell max-w-3xl space-y-5 py-10"><Brand/><article className="card space-y-4"><h1 className="heading">{title}</h1>
    {privacy ? <><p>O formulário de agendamento coleta nome, CPF/CNPJ, telefone, endereço, placa, marca e modelo do veículo e horário solicitado para que o lava-jato responda ao pedido, confira a entrada do veículo e realize a lavagem. Os dados do atendimento ficam disponíveis ao responsável pelo estabelecimento.</p><p>Para confirmar, corrigir ou solicitar a exclusão dos dados de um agendamento, fale com o estabelecimento responsável usando o canal pelo qual recebeu a confirmação. O acesso aos dados segue as permissões da conta no sistema.</p></> : terms ? <><p>O AutoClean oferece ferramentas de agenda e gestão para lava-jatos. Pedidos enviados pelo link público dependem da confirmação do estabelecimento, que responde pelo serviço, preço e condições do plano mensal.</p><p>O operador deve manter o catálogo atualizado, usar os dados dos clientes para administrar os atendimentos e proteger o acesso à sua conta.</p></> : <p>Confira o endereço ou volte para o início.</p>}
    <Link to="/" className="btn">Ir para o início</Link>
  </article></main></Page>
}
