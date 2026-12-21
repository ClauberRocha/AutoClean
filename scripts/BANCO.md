# Backup e restauração do AutoClean

No PowerShell 7, abra a raiz do clone e execute **pnpm run banco**. Escolha 1 para backup ou 2 para restauração. O painel também funciona com **pwsh -File scripts/banco.ps1**.

Use os utilitários PostgreSQL 17 ou mais recentes. O painel procura em .local-pg17/pgsql/bin, na instalação padrão do PostgreSQL 17 e no PATH. Para outro caminho, informe -Bin com o diretório dos executáveis.

## Backup

No Supabase, consulte Connect e informe o host direto ou o pooler em modo de sessão, porta, banco e usuário. Para o pooler, informe o usuário completo com o identificador do projeto. Digite a senha apenas quando o PostgreSQL pedir. Para verificar o certificado do servidor remoto, configure PGSSLMODE=verify-full e PGSSLROOTCERT com a CA do projeto.

O pg_dump exporta o banco inteiro em formato custom, incluindo todos os estabelecimentos. A conta precisa ter acesso de leitura aos objetos e dados. A pasta padrão é AutoClean-Backups no perfil do usuário. Guarde o arquivo .dump e o .dump.sha256 juntos em local criptografado. O arquivo contém dados pessoais e não é criptografado pelo painel.

O dump lógico não inclui arquivos do Storage, configurações do projeto, Edge Functions ou papéis globais do cluster. Para recuperar o projeto inteiro, mantenha cópias separadas desses recursos.

## Restauração

Use somente backups de origem confiável. Prefira restaurar em ambiente isolado com os mesmos papéis e extensões disponíveis. Em serviços gerenciados, permissões sobre objetos internos podem impedir a restauração. Valide o destino antes de substituir dados em uso.

O painel verifica o SHA-256, lê o arquivo, pede a confirmação exata do destino e cria uma cópia de segurança dele. Se qualquer etapa falhar, a restauração não começa. O pg_restore substitui os objetos presentes no dump em uma transação única. Objetos exclusivos do destino não são removidos automaticamente. Confira o resultado antes de liberar o acesso.
