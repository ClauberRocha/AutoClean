# AutoClean Estética Automotiva

Agenda para lava-jatos e equipes de lavagem delivery. O painel organiza pedidos por data e bairro, publica um catálogo compartilhável e permite administrar planos mensais.

## Desenvolvimento

1. Instale as dependências com `pnpm install --frozen-lockfile`.
2. Copie `.env.example` para `.env.local` e configure a URL e a chave **publicável** do projeto Supabase.
3. Execute `pnpm dev:local` para abrir o AutoClean em `http://localhost:5173/`. Esse comando mantém o Vite em execução e tenta recuperá-lo se ele encerrar ou deixar de responder. Use `pnpm build` para gerar o pacote estático e configure a hospedagem para servir `index.html` nas rotas do React Router.

## Supabase

Em um ambiente novo, aplique as migrações de `supabase/migrations` em ordem. Elas criam as tabelas, as políticas RLS, as operações de agendamento e o bucket de logotipos. No projeto conectado, o esquema inicial e a migração `recurring_bookings` já estão aplicados.

Configure o Site URL e permita `/onboarding` nos redirecionamentos de autenticação para cada origem usada. A confirmação por e-mail depende do serviço de envio do projeto. Para Login com Google, habilite o provedor com as credenciais OAuth do estabelecimento e autorize `https://<ref>.supabase.co/auth/v1/callback` no Google Cloud.

A função `ai-generate` usa o modelo `google/gemini-2.5-flash`. Vincule o gateway gerenciado ao ambiente da função por meio de `AI_GATEWAY_URL` (endpoint completo de chat completions) e `AI_GATEWAY_TOKEN` (identidade de serviço). Use o armazenamento de segredos do ambiente. O navegador usa somente a autenticação Supabase e a função valida o token de sessão. Para o roteiro, a função envia apenas bairros e horários; os dados de contato e endereços ficam no Supabase.

## Regras de operação

- A cobertura inicial é São Luís, com atendimento das 08h às 18h. O cliente solicita uma data e o estabelecimento confirma pelo painel antes de confirmar ao cliente pelo WhatsApp.
- Cada estabelecimento tem duas vagas simultâneas. Pedidos pendentes ocupam uma vaga, e o cancelamento a libera. Um atendimento confirmado bloqueia novas solicitações públicas que se sobreponham a ele. Se não houver vaga para uma das lavagens do plano, a confirmação do ciclo inteiro é recusada.
- A agenda pública desativa datas sem vagas e mostra os horários em intervalos de 15 minutos. Na agenda do estabelecimento, **Sugerir outro horário** prepara uma mensagem de WhatsApp com horários livres e um link para uma nova solicitação.
- Na modalidade **Retirada e devolução**, a agenda reserva 30 minutos antes do serviço para buscar o veículo e 30 minutos após o serviço para devolvê-lo. O retorno pode ser em outro endereço. O estabelecimento confirma a cobertura e eventual taxa diretamente com o cliente.
- Para até quatro lavagens, o plano reserva horários semanais. Para cadências maiores, distribui as lavagens em intervalos de dias dentro de 28 dias. A renovação é acionada pelo estabelecimento e usa o mesmo horário do ciclo anterior.
- As mensagens de cobrança abrem o WhatsApp com texto preenchido. O perfil exibe o plano e o fim do teste SaaS. Checkout, cobrança automática e controle de acesso por inadimplência ainda exigem integração de pagamentos.
- O catálogo público usa uma RPC por slug que retorna somente dados autorizados para publicação. Dados dos pedidos e assinaturas são acessíveis apenas à conta proprietária.

## Comprovante de agendamento no WhatsApp

O cliente pode baixar o PDF assim que a solicitação for registrada. O documento usa a data, o horário de São Luís e o valor gravado no banco. Ele indica que o horário aguarda confirmação.

Para o envio automático, configure a função `whatsapp-receipt` com os segredos `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_RECEIPT_TEMPLATE`, `WHATSAPP_BOOKING_SLUG` e `WHATSAPP_GRAPH_VERSION`. Use o identificador do número comercial, o slug do estabelecimento autorizado e uma versão suportada da Graph API, incluindo o prefixo `v`. A função só tenta enviar para o número registrado no pedido quando o cliente seleciona a opção de receber o comprovante.

No WhatsApp Manager, solicite aprovação de um modelo de utilidade em português do Brasil com cabeçalho do tipo **Documento** e corpo fixo, sem parâmetros. Texto sugerido para o corpo: “Recebemos sua solicitação de agendamento. Confira a data, o horário e o valor no comprovante em anexo. O estabelecimento ainda vai confirmar o horário.” Use o nome aprovado em `WHATSAPP_RECEIPT_TEMPLATE`.

### Aviso de horário confirmado

A função `whatsapp-confirmation` usa a mesma conta comercial e o segredo `WHATSAPP_CONFIRMATION_TEMPLATE`. No WhatsApp Manager, aprove um modelo de utilidade em português do Brasil com três parâmetros posicionais no corpo, na ordem estabelecimento, data e horário. Sugestão de texto.

> Olá! Tudo bem? Seu agendamento com {{1}} foi confirmado para o dia {{2}}, às {{3}}, no horário de São Luís. Ficamos felizes em atender você! Se precisar ajustar o horário, é só responder por aqui.

O aviso automático exige a opção de confirmação marcada pelo cliente ao solicitar o pedido. Na Agenda, **Enviar confirmação** abre o WhatsApp com a mensagem preenchida. **Cancelar lavagem** cancela o pedido e libera o horário.

### Aviso de serviço concluído

Na Agenda, clique em **Registrar entrada** quando o veículo entrar para a lavagem. Ao conclui-la, confirme em **Concluir**. Se a entrada ainda não foi registrada, informe a data e a hora reais na janela de confirmação. O sistema grava o horário de término e calcula a duração.

Para envio automático, configure a função `whatsapp-completion` com as mesmas credenciais comerciais e com `WHATSAPP_COMPLETION_PICKUP_TEMPLATE` e `WHATSAPP_COMPLETION_RETURN_TEMPLATE`. Use dois modelos de utilidade aprovados em português do Brasil, com corpo fixo e sem parâmetros.

- **Cliente leva e busca o veículo.** “Olá! O serviço do seu veículo foi concluído. Seu veículo está pronto e aguardando você no estabelecimento. Obrigado pela preferência!”
- **Estabelecimento retira e devolve.** “Olá! O serviço do seu veículo foi concluído. Obrigado pela preferência!”

O envio automático exige a autorização do cliente ao agendar. Quando a mensagem automática ainda não foi encaminhada, a Agenda oferece a opção **Avisar cliente no WhatsApp** para o envio manual.

## Recebimentos

Uma cobrança é criada quando um agendamento com valor é confirmado. Nos detalhes da Agenda, use **Registrar pagamento** para receber antecipadamente ou depois de concluir o serviço. **Receber depois** mantém o saldo pendente. Informe a taxa de retirada e devolução, se houver, e o desconto antes de registrar o recebimento. Cada lançamento gera um comprovante em PDF e atualiza o saldo.

Em **Assinaturas mensais**, **Receber mensalidade** abre a cobrança do ciclo atual. As demais lavagens do ciclo aparecem como incluídas no plano. A aba **Financeiro** reúne as cobranças por data de atendimento ou início do ciclo e permite filtrar por status.

O AutoClean registra os valores já recebidos em Pix, cartão de crédito, débito, dinheiro ou outra forma. Cada valor pago no crédito pode ser dividido em até 3 parcelas até R$ 600,00, ou em até 6 acima desse valor. O comprovante indica a quantidade e os valores das parcelas. **Solicitar pagamento pelo WhatsApp** abre uma mensagem com o saldo registrado para a equipe enviar ao cliente.
