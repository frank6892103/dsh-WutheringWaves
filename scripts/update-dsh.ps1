# Run in PowerShell from the repository. No profile or DSH changes with -PackOnly.
[CmdletBinding()]
param([switch]$PackOnly)

$ErrorActionPreference = 'Stop'
$version = '0.3.0-rc.5'
$package = "@deepseek-ai/dsh@$version"
function Invoke-CheckedCommand {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command $Arguments failed ($LASTEXITCODE)" }
}

Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $registry = Get-Content -Raw -Encoding UTF8 theme-registry.json | ConvertFrom-Json
    $release = Join-Path $PWD 'release'
    $null = New-Item -ItemType Directory -Force -Path $release
    $archives = @()
    foreach ($theme in $registry.themes) {
        Invoke-CheckedCommand 'node' @("$($theme.path)/scripts/build-client.mjs")
        Invoke-CheckedCommand 'node' @("$($theme.path)/scripts/verify.mjs")
        $meta = Get-Content -Raw -Encoding UTF8 "$($theme.path)/package.json" | ConvertFrom-Json
        $name = $meta.name.TrimStart('@').Replace('/', '-')
        $archive = Join-Path $release "$name-$($meta.version).tgz"
        Invoke-CheckedCommand 'pnpm.cmd' @('--dir', $theme.path, 'pack', '--pack-destination', $release)
        $archives += (Get-Item -LiteralPath $archive).FullName
    }
    Invoke-CheckedCommand 'node' @('scripts/verify-registry.mjs')
    Invoke-CheckedCommand 'node' @('scripts/verify-theme-hub.mjs')
    if ($PackOnly) { return }

    # Check publication before changing either installation. Never fall back to another RC.
    Invoke-CheckedCommand 'pnpm.cmd' @('view', $package, 'version')
    Invoke-CheckedCommand 'pnpm.cmd' @('add', '--save-exact', $package)
    Invoke-CheckedCommand 'pnpm.cmd' @('add', '--global', $package)
    $localCli = (Resolve-Path -LiteralPath 'node_modules/.bin/dsh.cmd').Path
    foreach ($cli in @($localCli, 'dsh.cmd')) {
        $actual = & $cli --version
        if ($LASTEXITCODE -ne 0 -or "$actual".Trim() -ne $version) {
            throw "$cli reported $actual instead of $version"
        }
    }
    Invoke-CheckedCommand $localCli (@('plugin', '--profile', 'web', 'add') + $archives)
    $config = & $localCli --profile web --dump-config | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Failed to load the DSH web profile.' }
    foreach ($theme in $registry.themes) {
        if (!$config.Contains($theme.package)) { throw "Missing theme in web profile: $($theme.id)" }
    }
    Write-Host "DSH $version and $($archives.Count) web themes ready. Restart with: dsh web"
} finally {
    Pop-Location
}
