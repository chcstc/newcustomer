param(
    [Parameter(Mandatory = $true)]
    [string]$PostgresPassword,

    [string]$PgHost = "localhost",
    [int]$Port = 5433,
    [string]$DbUser = "cms",
    [string]$DbPassword = "P12ab#",
    [string]$DbName = "cms",
    [string]$PostgresUser = "postgres",
    [string]$PsqlPath = ""
)

$ErrorActionPreference = "Stop"

if (-not $PsqlPath) {
    $candidates = @(
        "D:\postgresql\bin\psql.exe",
        "C:\Program Files\PostgreSQL\18\bin\psql.exe",
        "C:\Program Files\PostgreSQL\16\bin\psql.exe"
    )
    foreach ($candidate in $candidates) {
        if (Test-Path $candidate) {
            $PsqlPath = $candidate
            break
        }
    }
}

if (-not $PsqlPath -or -not (Test-Path $PsqlPath)) {
    throw "psql.exe not found. Install PostgreSQL or pass -PsqlPath."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$migrationsDir = Join-Path $repoRoot "backend\migrations"

function Invoke-Psql {
    param(
        [string]$Database,
        [string]$Sql
    )

    $env:PGPASSWORD = $PostgresPassword
    & $PsqlPath -h $PgHost -p $Port -U $PostgresUser -d $Database -v ON_ERROR_STOP=1 -c $Sql
    if ($LASTEXITCODE -ne 0) {
        throw "psql failed."
    }
}

Write-Host "Creating role and database on ${PgHost}:${Port}..." -ForegroundColor Cyan

Invoke-Psql -Database "postgres" -Sql @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DbUser') THEN
    CREATE ROLE $DbUser LOGIN PASSWORD '$DbPassword';
  ELSE
    ALTER ROLE $DbUser WITH LOGIN PASSWORD '$DbPassword';
  END IF;
END
`$`$;
"@

$dbExists = & $PsqlPath -h $PgHost -p $Port -U $PostgresUser -d "postgres" -tAc "SELECT 1 FROM pg_database WHERE datname = '$DbName'"
if ($LASTEXITCODE -ne 0) {
    throw "psql failed checking database."
}
if (-not ($dbExists -match "1")) {
    Invoke-Psql -Database "postgres" -Sql "CREATE DATABASE $DbName OWNER $DbUser;"
}

Invoke-Psql -Database "postgres" -Sql "GRANT ALL PRIVILEGES ON DATABASE $DbName TO $DbUser;"

$env:PGPASSWORD = $DbPassword
$migrationFiles = Get-ChildItem -Path $migrationsDir -Filter "*.sql" | Sort-Object Name
foreach ($file in $migrationFiles) {
    Write-Host "Running $($file.Name)..." -ForegroundColor Cyan
    & $PsqlPath -h $PgHost -p $Port -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -f $file.FullName
    if ($LASTEXITCODE -ne 0) {
        throw "Migration failed: $($file.Name)"
    }
}

Write-Host ""
Write-Host "Local PostgreSQL is ready." -ForegroundColor Green
Write-Host "DATABASE_URL=postgres://${DbUser}:${DbPassword}@${PgHost}:${Port}/${DbName}?sslmode=disable"
