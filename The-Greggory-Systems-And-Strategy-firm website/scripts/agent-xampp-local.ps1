<#
.SYNOPSIS
Use the local XAMPP/phpMyAdmin database for an agent's local website session.

.DESCRIPTION
phpMyAdmin is the browser UI; its database is XAMPP MariaDB/MySQL. This helper
reads only DB_HOST_2, DB_PORT_2, DB_USER_2, DB_PASSWORD_2 and DB_NAME_2 from the
app .env. It does not print passwords, edit .env, repair
tables, or expose MySQL to the public internet.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/agent-xampp-local.ps1 -Action Check

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/agent-xampp-local.ps1 -Action OpenPhpMyAdmin

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/agent-xampp-local.ps1 -Action RunWebsite
#>
[CmdletBinding()]
param(
    [ValidateSet('Check', 'OpenPhpMyAdmin', 'RunWebsite')]
    [string]$Action = 'Check',
    [string]$XamppRoot = 'C:\xampp',
    [string]$FrontendTunnelUrl = ''
)

$ErrorActionPreference = 'Stop'
$appRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envFile = Join-Path $appRoot '.env'
$mysqlExe = Join-Path $XamppRoot 'mysql\bin\mysql.exe'
$controlPanel = Join-Path $XamppRoot 'xampp-control.exe'

function Read-EnvValue([string]$Name, [string]$Default = '') {
    if (-not (Test-Path $envFile)) { return $Default }
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match "^\s*$([regex]::Escape($Name))=" } | Select-Object -Last 1
    if (-not $line) { return $Default }
    $value = ($line -replace '^\s*[^=]+=', '').Trim()
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
        $value = $value.Substring(1, $value.Length - 2)
    }
    return $value
}

$hostName = Read-EnvValue 'DB_HOST_2' '127.0.0.1'
if ([string]::IsNullOrWhiteSpace($hostName)) { $hostName = '127.0.0.1' }
$portText = Read-EnvValue 'DB_PORT_2' '3306'
$port = 3306
if (-not [int]::TryParse($portText, [ref]$port)) { throw "DB_PORT_2 must be a port number; got '$portText'." }
$user = Read-EnvValue 'DB_USER_2' 'root'
$password = Read-EnvValue 'DB_PASSWORD_2' ''
$database = Read-EnvValue 'DB_NAME_2' ''
if ([string]::IsNullOrWhiteSpace($database)) { throw 'DB_NAME_2 is empty in the app .env; refusing to guess which database to use.' }

function Test-XamppDatabase {
    if (-not (Test-Path $mysqlExe)) { throw "XAMPP mysql client not found at $mysqlExe. Use -XamppRoot if installed elsewhere." }

    $listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    if (-not $listener) {
        $mysqld = Get-Process mysqld -ErrorAction SilentlyContinue
        $processNote = if ($mysqld) { ' A mysqld process also appears to exist, but it is not listening.' } else { '' }
        throw "XAMPP MariaDB is not listening on ${hostName}:${port}.${processNote} Open C:\xampp\xampp-control.exe as Administrator, stop any stale MariaDB process, and start MySQL. Check C:\xampp\mysql\data\mysql_error.log if MySQL immediately exits; the grant/system database may require backup and recovery."
    }

    $env:MYSQL_PWD = $password
    try {
        $output = & $mysqlExe --protocol=TCP --host=$hostName --port=$port --user=$user --database=$database --batch --skip-column-names --execute='SELECT DATABASE(), COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE();' 2>&1
        if ($LASTEXITCODE -ne 0) {
            throw "Could not query XAMPP at ${hostName}:${port}, database '$database'. MySQL said: $($output -join ' ')"
        }
        $parts = (($output | Select-Object -Last 1) -split "`t")
        if ($parts.Count -lt 2) { throw 'XAMPP returned an unexpected database check result.' }
        Write-Output ([pscustomobject]@{
                Connected  = $true
                Host       = $hostName
                Port       = $port
                Database   = $parts[0]
                TableCount = [int]$parts[1]
                User       = $user
                PhpMyAdmin = "http://localhost/phpmyadmin/index.php?route=/database/structure&db=$([uri]::EscapeDataString($database))"
            })
    }
    finally {
        Remove-Item Env:\MYSQL_PWD -ErrorAction SilentlyContinue
    }
}

switch ($Action) {
    'Check' {
        Test-XamppDatabase | Format-List
    }
    'OpenPhpMyAdmin' {
        $null = Test-XamppDatabase
        Start-Process "http://localhost/phpmyadmin/index.php?route=/database/structure&db=$([uri]::EscapeDataString($database))"
        Write-Output "Opened phpMyAdmin for local XAMPP database '$database'."
    }
    'RunWebsite' {
        $null = Test-XamppDatabase

        # Override only this PowerShell process and its children. The .env
        # remains unchanged; both endpoint names identify the same local XAMPP.
        $overrides = @{
            DB_HOST               = $hostName
            DB_PORT               = [string]$port
            DB_USER               = $user
            DB_PASSWORD           = $password
            DB_NAME               = $database
            DB_HOST_2             = $hostName
            DB_PORT_2             = [string]$port
            DB_USER_2             = $user
            DB_PASSWORD_2         = $password
            DB_NAME_2             = $database
            # These blank process overrides ensure a local session does not
            # inherit a cloud DATABASE_URL from the user's .env or shell.
            DATABASE_URL          = ''
            AIVEN_DATABASE_URL    = ''
            FRONTEND_URL          = if ([string]::IsNullOrWhiteSpace($FrontendTunnelUrl)) { '' } else { $FrontendTunnelUrl.TrimEnd('/') }
        }
        foreach ($entry in $overrides.GetEnumerator()) {
            [Environment]::SetEnvironmentVariable($entry.Key, [string]$entry.Value, 'Process')
        }

        Push-Location $appRoot
        try {
            Write-Output "Starting local app against XAMPP database '$database' at ${hostName}:${port}. Press Ctrl+C to stop."
            npm run dev:simple
            if ($LASTEXITCODE -ne 0) { throw "Local app exited with code $LASTEXITCODE." }
        }
        finally {
            Pop-Location
        }
    }
}
