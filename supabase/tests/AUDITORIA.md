# Auditoria de segurança e concorrência de agendamentos

## Antes de implantar

- Faça backup e valide a migration em uma cópia de homologação com PostgreSQL 15 ou superior.
- Execute `auditoria_preflight.sql` em modo somente leitura antes da migration. Os contadores de vínculos, conflitos e duplicidades precisam ser zero. O contador de agendamentos cancelados com recebimento indica inconsistências antigas a investigar separadamente.
- A migration é transacional, não apaga nem corrige registros antigos e pode abortar se existirem conflitos ou se não conseguir obter os locks em dez segundos. Programe sua aplicação em janela de manutenção, pois a criação de índices e restrições bloqueia gravações.
- O frontend atual usa inserção direta para atendimento manual e atualização direta para atribuição de lavador. Confirmação, conclusão, cancelamento e pagamento passam pelas RPCs existentes. Integrações externas que gravavam diretamente outros campos com a chave pública precisarão utilizar as RPCs adequadas.
- O script de concorrência deve rodar **apenas** no banco local descartável (porta 54322). Não altere a URL para produção.

## Executar em um clone local

Com Docker, Supabase CLI e psql instalados, em um clone que não possua configuração do Supabase:

```sh
supabase init
supabase start
supabase db reset --local --no-seed
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -X -v ON_ERROR_STOP=1 -f supabase/tests/auditoria_seguranca_rollback.sql
python3 supabase/tests/auditoria_concorrencia.py
pnpm install --frozen-lockfile
pnpm build
```

A suíte SQL reverte todas as alterações ao final. O teste de concorrência usa duas sessões reais,
verifica que a segunda aguarda a primeira e remove a conta de teste ao terminar.
Os testes retornam erro quando a regra esperada falha. O workflow de pull request repete essa validação
sem credenciais de produção.

Não use `supabase db reset` em um banco com dados que deseja preservar.
