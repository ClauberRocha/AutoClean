#requires -Version 7.0
[CmdletBinding()]
param(
  [ValidateSet('menu','backup','restaurar','verificar')] [string]$Acao='menu',
  [string]$Bin=$env:AUTOCLEAN_PG_BIN,
  [string]$Pasta=(Join-Path $HOME 'AutoClean-Backups')
)
$ErrorActionPreference='Stop'
if (!$Bin) {
  $Bin=@((Join-Path $PSScriptRoot '../.local-pg17/pgsql/bin'),
    "$env:ProgramFiles/PostgreSQL/17/bin",
    (Get-Command pg_dump.exe -ErrorAction SilentlyContinue).Source) |
    Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($Bin -and (Test-Path -LiteralPath $Bin -PathType Leaf)) { $Bin=Split-Path $Bin }
}
if (!$Bin) { throw 'Informe -Bin com a pasta bin do PostgreSQL 17 ou mais recente.' }
$dump=Join-Path $Bin 'pg_dump.exe'
$restore=Join-Path $Bin 'pg_restore.exe'
foreach($tool in @($dump,$restore)){
  $version=& $tool --version
  if ($LASTEXITCODE -ne 0 -or $version -notmatch 'PostgreSQL\) (\d+)' -or [int]$Matches[1] -lt 17) {
    throw "Verifique a versão do utilitário $tool"
  }
  Write-Host $version
}
if ($Acao -eq 'verificar') { return }
function Read-Setting([string]$Label,[string]$Default){
  $value=(Read-Host "$Label [$Default]").Trim()
  if ($value) { return $value }
  return $Default
}
function Test-Archive([string]$Path){
  & $restore --list --file=NUL $Path
  if ($LASTEXITCODE) { throw 'Catálogo de backup inválido.' }
  & $restore --file=NUL $Path
  if ($LASTEXITCODE) { throw 'Falha ao ler os dados do backup.' }
}
function New-DatabaseBackup {
  if (!(Test-Path -LiteralPath $Pasta)) { New-Item -Type Directory -Path $Pasta | Out-Null }
  $path=Join-Path $Pasta ("AutoClean-{0:yyyyMMdd-HHmmss}-{1}.dump" -f (Get-Date),[guid]::NewGuid().ToString('N').Substring(0,8))
  Write-Host "Backup de $target. Informe a senha do banco quando solicitada."
  & $dump @connection --format=custom --file="$path.partial"
  if ($LASTEXITCODE) { throw 'Backup incompleto. Não use o arquivo .partial.' }
  Test-Archive "$path.partial"
  Move-Item -LiteralPath "$path.partial" -Destination $path
  (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash | Set-Content -LiteralPath "$path.sha256"
  Write-Host "Backup verificado: $path"
}
Write-Host 'AutoClean | Administração local do PostgreSQL'
Write-Host 'O arquivo inclui todos os estabelecimentos. Mantenha-o em armazenamento protegido.'
if ($Acao -eq 'menu'){
  $choice=Read-Host '[1] Backup completo   [2] Restaurar   [0] Sair'
  if ($choice -eq '1') { $Acao='backup' } elseif ($choice -eq '2') { $Acao='restaurar' } else { return }
}
$server=Read-Setting 'Servidor do banco ou pooler de sessão' '127.0.0.1'
$port=Read-Setting 'Porta' '5432'
$database=Read-Setting 'Banco' 'postgres'
$userName=Read-Setting 'Usuário' 'postgres'
if ($server -notmatch '^[a-zA-Z0-9][a-zA-Z0-9.-]*$' -or $port -notmatch '^\d{1,5}$' -or
    [int]$port -lt 1 -or [int]$port -gt 65535 -or $database -notmatch '^[\w-]+$' -or $userName -notmatch '^[\w.-]+$'){
  throw 'Dados de conexão inválidos. Não cole uma URL nem inclua a senha.'
}
$target="$userName@$server`:$port/$database"
$connection=@("--host=$server","--port=$port","--username=$userName","--dbname=$database")
$previousSSL=$env:PGSSLMODE
try {
  if ($server -notin 'localhost','127.0.0.1' -and $env:PGSSLMODE -notin 'verify-full','verify-ca') { $env:PGSSLMODE='require' }
  if ($Acao -eq 'backup') { New-DatabaseBackup; return }
  $path=(Get-Item -LiteralPath ((Read-Host 'Caminho completo do arquivo .dump confiável').Trim('"'))).FullName
  if ($path -notlike '*.dump' -or !(Test-Path -LiteralPath "$path.sha256") -or
      (Get-FileHash -LiteralPath $path).Hash -ne (Get-Content -LiteralPath "$path.sha256" -Raw).Trim()){
    throw 'Arquivo inválido ou SHA-256 divergente. Confira o par .dump e .dump.sha256.'
  }
  Test-Archive $path
  Write-Warning "A restauração substituirá os objetos do arquivo em $target. Interrompa o uso do destino antes de continuar."
  $confirm="RESTAURAR $target"
  if ((Read-Host "Digite exatamente $confirm") -cne $confirm) { Write-Host 'Cancelado.'; return }
  Write-Host 'Criando cópia de segurança do destino antes da restauração.'
  New-DatabaseBackup
  Write-Host "Restauração em $target. Informe novamente a senha do destino."
  & $restore @connection --single-transaction --exit-on-error --clean --if-exists $path
  if ($LASTEXITCODE) { throw 'Restauração não concluída. Verifique a conexão, os papéis e as extensões do destino.' }
  Write-Host 'Restauração concluída.'
} finally { $env:PGSSLMODE=$previousSSL }
