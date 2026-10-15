[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupDirectory
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    throw 'npx no está disponible. Instale Node.js antes de usar Supabase CLI.'
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'Docker no está disponible.'
}
if (-not (Test-Path (Join-Path (Get-Location) 'supabase-recovery\supabase\config.toml'))) {
    throw 'Falta supabase-recovery/supabase/config.toml.'
}
if (-not (Test-Path -LiteralPath $BackupDirectory)) {
    throw "No existe el directorio de respaldo: $BackupDirectory"
}

$schemaDump = Join-Path $BackupDirectory 'business-schema.sql'
$dataDump = Join-Path $BackupDirectory 'business-data.sql'
if (-not (Test-Path -LiteralPath $schemaDump) -or -not (Test-Path -LiteralPath $dataDump)) {
    throw 'El respaldo debe contener business-schema.sql y business-data.sql.'
}

$localHost = '127.0.0.1'
$localPort = '55422'
$localDatabase = 'postgres'
$localUser = 'postgres'

function Get-RecoveryStatusLines {
    $workDirectory = (Join-Path (Get-Location) 'supabase-recovery')
    $stdoutPath = [IO.Path]::GetTempFileName()
    $stderrPath = [IO.Path]::GetTempFileName()
    try {
        $arguments = "supabase --workdir `"$workDirectory`" status -o env"
        Start-Process -FilePath 'npx.cmd' -ArgumentList $arguments -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -NoNewWindow -Wait | Out-Null
        return @(Get-Content -LiteralPath $stdoutPath)
    } finally {
        Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
    }
}

$recoveryPorts = 55420, 55421, 55422, 55423, 55424
$occupiedPorts = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $recoveryPorts -contains $_.LocalPort }
$stackAlreadyRunning = $false
if ($occupiedPorts) {
    $statusLines = @(Get-RecoveryStatusLines)
    $dbLine = $statusLines | Where-Object { $_ -match '^DB_URL=' } | Select-Object -First 1
    if (-not $dbLine) {
        throw 'Hay puertos de recuperación ocupados, pero no corresponden a un stack Supabase verificable.'
    }
    $dbUri = [Uri]$dbLine.Substring(7).Trim().Trim('"').Trim("'")
    if ($dbUri.Host -notin @('127.0.0.1', 'localhost') -or $dbUri.Port -ne 55422) {
        throw 'El stack activo no corresponde a 127.0.0.1:55422.'
    }
    $stackAlreadyRunning = $true
}
if (-not $env:SUPABASE_LOCAL_DB_PASSWORD) {
    throw 'Defina SUPABASE_LOCAL_DB_PASSWORD solo en esta sesión local.'
}

$env:PGPASSWORD = $env:SUPABASE_LOCAL_DB_PASSWORD

function Invoke-LocalPsql {
    param(
        [string[]]$PsqlArguments,
        [string]$InputText
    )

    $dockerArguments = @(
        'run', '--rm',
        '--env', 'PGPASSWORD',
        '--env', "PGHOST=host.docker.internal",
        '--env', "PGPORT=$localPort",
        '--env', "PGDATABASE=$localDatabase",
        '--env', "PGUSER=$localUser",
        '--volume', "$(Resolve-Path -LiteralPath $BackupDirectory):/backup:ro",
        'postgres:17-alpine',
        'psql', '-X', '--set', 'ON_ERROR_STOP=on'
    ) + $PsqlArguments

    if ($null -eq $InputText) {
        & docker @dockerArguments
        if ($LASTEXITCODE -ne 0) {
            throw 'Falló una operación PostgreSQL contra la instancia local.'
        }
        return
    }

    $inputName = ".restore-input-$([guid]::NewGuid().ToString('N')).sql"
    $inputPath = Join-Path $BackupDirectory $inputName
    try {
        $InputText | Set-Content -LiteralPath $inputPath -Encoding utf8
        & docker @($dockerArguments + @('--file', "/backup/$inputName"))
        if ($LASTEXITCODE -ne 0) {
            throw 'Falló una operación PostgreSQL contra la instancia local.'
        }
    } finally {
        Remove-Item -LiteralPath $inputPath -Force -ErrorAction SilentlyContinue
    }
}

function Get-CopyBlock {
    param(
        [string[]]$Lines,
        [string]$TableName
    )

    $start = -1
    for ($index = 0; $index -lt $Lines.Count; $index++) {
        $copyPattern = '^COPY\s+"?public"?\."?' + [regex]::Escape($TableName) + '"?\s*\('
        if ($Lines[$index] -match $copyPattern) {
            $start = $index
            break
        }
    }
    if ($start -lt 0) {
        throw "El dump no contiene un bloque COPY para $TableName."
    }

    $end = $start + 1
    while ($end -lt $Lines.Count -and $Lines[$end] -ne '\.') {
        $end++
    }
    if ($end -ge $Lines.Count) {
        throw "El bloque COPY de $TableName está incompleto."
    }

    return @{
        Start = $start
        End = $end
        Lines = @($Lines[$start..$end])
    }
}

function Get-CopyIds {
    param([string[]]$CopyLines)

    if ($CopyLines.Count -le 2) {
        return @()
    }

    $ids = foreach ($line in $CopyLines[1..($CopyLines.Count - 2)]) {
        $id = ($line -split "`t", 2)[0]
        if ($id -notmatch '^[0-9a-fA-F-]{36}$') {
            throw 'El bloque COPY contiene un UUID inválido.'
        }
        $id.ToLowerInvariant()
    }
    return @($ids | Sort-Object -Unique)
}

function Get-UserIds {
    param([string[]]$CopyLines)
    return @(Get-CopyIds -CopyLines $CopyLines)
}
if ($stackAlreadyRunning) {
    Write-Output 'Usando el stack Supabase de recuperación ya iniciado en 127.0.0.1:55422...'
} else {
    Write-Output 'Iniciando el stack Supabase de recuperación; no se contacta producción...'
    & npx supabase --workdir (Join-Path (Get-Location) 'supabase-recovery') start *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'No se pudo iniciar Supabase local.'
    }
}

Write-Output 'Limpiando únicamente los esquemas public y app locales...'
Invoke-LocalPsql -PsqlArguments @('-c', 'drop schema if exists app cascade; drop schema if exists public cascade;')

Write-Output 'Restaurando tablas, funciones, triggers, políticas, secuencias y relaciones...'
Invoke-LocalPsql -PsqlArguments @('-f', '/backup/business-schema.sql')

$dataLines = @(Get-Content -LiteralPath (Join-Path $BackupDirectory 'business-data.sql'))
$usersBlock = Get-CopyBlock -Lines $dataLines -TableName 'usuarios'
$historyBlock = Get-CopyBlock -Lines $dataLines -TableName 'historial_ticket'
$userIds = Get-UserIds -CopyLines $usersBlock.Lines

Write-Output "Creando $($userIds.Count) identidades Auth locales ficticias con UUID conservados..."
$identityValues = $userIds | ForEach-Object {
    "('$($_)'::uuid, 'authenticated', 'authenticated', 'restore-$_.local.invalid', '', now(), now())"
}
$identitySql = @"
insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
    $($identityValues -join ",`n    ")
on conflict (id) do nothing;
"@
if ($userIds.Count -gt 0) {
    Invoke-LocalPsql -PsqlArguments @('--single-transaction') -InputText $identitySql
}

Write-Output 'Restaurando datos con restricciones y triggers activos...'
Invoke-LocalPsql -PsqlArguments @('--single-transaction') -InputText ($dataLines -join "`r`n")

Write-Output 'Eliminando únicamente filas de historial generadas localmente y conservando todo el historial respaldado...'
$historyIds = @(Get-CopyIds -CopyLines $historyBlock.Lines)
$historyRowCount = [Math]::Max(0, $historyBlock.Lines.Count - 2)
$historyDeletePredicate = if ($historyIds.Count -gt 0) {
    "id not in (" + (($historyIds | ForEach-Object { "'$_'::uuid" }) -join ', ') + ")"
} else {
    'true'
}
$reconcileSql = @'
delete from public.historial_ticket h
where $historyDeletePredicate;

do $$
begin
  if (select count(*) from public.historial_ticket) <> __HISTORY_ROW_COUNT__ then
    raise exception 'El historial restaurado no coincide con el dump: esperado %, actual %',
      __HISTORY_ROW_COUNT__, (select count(*) from public.historial_ticket);
  end if;
end $$;
'@
$reconcileSql = $reconcileSql.Replace('$historyDeletePredicate', $historyDeletePredicate)
$reconcileSql = $reconcileSql.Replace('__HISTORY_ROW_COUNT__', [string]$historyRowCount)
Invoke-LocalPsql -PsqlArguments @('--single-transaction') -InputText $reconcileSql

$validationSql = @'
select 'roles', count(*) from public.roles
union all select 'areas', count(*) from public.areas
union all select 'usuarios', count(*) from public.usuarios
union all select 'categorias', count(*) from public.categorias
union all select 'tickets', count(*) from public.tickets
union all select 'historial_ticket', count(*) from public.historial_ticket
order by 1;

do $$
declare
    orphan_count bigint;
    sequence_value bigint;
    max_ticket_number bigint;
begin
    select count(*) into orphan_count
    from public.tickets t
    left join public.categorias c on c.id = t.categoria_id
    left join public.areas a on a.id = t.area_id
    left join public.usuarios u on u.id = t.solicitante_id
    where c.id is null or a.id is null or u.id is null;
    if orphan_count > 0 then
        raise exception 'Relaciones de tickets inválidas: %', orphan_count;
    end if;

    select count(*) into orphan_count
    from public.historial_ticket h
    left join public.tickets t on t.id = h.ticket_id
    where t.id is null;
    if orphan_count > 0 then
        raise exception 'Relaciones de historial inválidas: %', orphan_count;
    end if;

    select last_value into sequence_value from public.ticket_codigo_seq;
    select coalesce(max(nullif(regexp_replace(codigo, '\D', '', 'g'), '')::bigint), 0)
      into max_ticket_number
      from public.tickets;
    if sequence_value < max_ticket_number then
        raise exception 'La secuencia ticket_codigo_seq quedó atrasada: % < %', sequence_value, max_ticket_number;
    end if;

    select count(*) into orphan_count
    from public.usuarios u
    left join auth.users a on a.id = u.id
    where a.id is null;
    if orphan_count > 0 then
        raise exception 'Perfiles sin identidad Auth local: %', orphan_count;
    end if;
end $$;

select 'usuarios_sin_auth_local', count(*)
from public.usuarios u
left join auth.users a on a.id = u.id
where a.id is null;
select last_value as ticket_codigo_seq from public.ticket_codigo_seq;
'@

Write-Output 'Validando conteos, relaciones y secuencia...'
Invoke-LocalPsql -PsqlArguments @('--tuples-only', '--no-align') -InputText $validationSql
Write-Output 'Restauración local y validación completadas.'
