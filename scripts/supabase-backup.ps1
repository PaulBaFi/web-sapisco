[CmdletBinding()]
param(
    [string]$OutputRoot = (Join-Path (Get-Location) 'backups\supabase')
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    throw 'npx no está disponible. Instale Node.js antes de usar Supabase CLI.'
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'Docker no está disponible; supabase db dump lo necesita.'
}

if (-not (Test-Path (Join-Path (Get-Location) 'supabase\config.toml'))) {
    throw 'Falta supabase/config.toml. Ejecute supabase init desde la raíz del proyecto.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDirectory = Join-Path $OutputRoot $timestamp
New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null

$schemaDump = Join-Path $backupDirectory 'business-schema.sql'
$dataDump = Join-Path $backupDirectory 'business-data.sql'

Write-Output 'Exportando esquema de public y app desde el proyecto enlazado...'
& npx supabase db dump --linked --schema 'public,app' --file $schemaDump
if ($LASTEXITCODE -ne 0) {
    throw 'No se pudo exportar el esquema.'
}

Write-Output 'Exportando datos de public y app desde el proyecto enlazado...'
& npx supabase db dump --linked --data-only --schema 'public,app' --use-copy --file $dataDump
if ($LASTEXITCODE -ne 0) {
    throw 'No se pudieron exportar los datos.'
}

$manifest = @(
    "created_at=$((Get-Date).ToUniversalTime().ToString('o'))"
    'schemas=public,app'
    "schema_sha256=$((Get-FileHash -Algorithm SHA256 -LiteralPath $schemaDump).Hash)"
    "data_sha256=$((Get-FileHash -Algorithm SHA256 -LiteralPath $dataDump).Hash)"
    "schema_file=$([IO.Path]::GetFileName($schemaDump))"
    "data_file=$([IO.Path]::GetFileName($dataDump))"
)
$manifest | Set-Content -LiteralPath (Join-Path $backupDirectory 'manifest.txt') -Encoding utf8

Write-Output "Respaldo local creado en: $backupDirectory"
