param(
    [string]$PgHost = "localhost",
    [int]$Port = 5433,
    [string]$DbUser = "cms",
    [string]$DbPassword = "P12ab#",
    [string]$DbName = "cms",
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
$env:PGPASSWORD = $DbPassword

$migrationFiles = Get-ChildItem -Path $migrationsDir -Filter "*.sql" | Sort-Object Name
foreach ($file in $migrationFiles) {
    Write-Host "Running $($file.Name)..." -ForegroundColor Cyan
    & $PsqlPath -h $PgHost -p $Port -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -f $file.FullName
    if ($LASTEXITCODE -ne 0) {
        throw "Migration failed: $($file.Name)"
    }
}

Write-Host "Migrations complete." -ForegroundColor Green
