[CmdletBinding()]
param(
    [ValidateRange(0, 65535)][int]$Port = 3080,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
try {
    # Prefer the user's CLI over the project's older pinned development dependency.
    $dsh = Get-Command dsh.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($dsh) {
        $cli = $dsh.Source
    } elseif (Test-Path -LiteralPath 'node_modules/.bin/dsh.cmd') {
        $cli = (Resolve-Path -LiteralPath 'node_modules/.bin/dsh.cmd').Path
    } else {
        throw 'DSH not found. Install @deepseek-ai/dsh or run pnpm install.'
    }
    $node = Join-Path (Split-Path -Parent $cli) 'node.exe'
    if (!(Test-Path -LiteralPath $node)) {
        $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    }
    if ($Port -ne 0) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
        try { $listener.Start() }
        catch { throw "Cannot bind 127.0.0.1:$Port. Stop the old server or use start-theme-preview.cmd for a free port." }
        finally { $listener.Stop() }
    }
    & $node scripts/prepare-web-profile.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Failed to prepare themes. Check the error above.' }
    $webArgs = @('--profile', 'wuthering-web', '--host', '127.0.0.1', '--port', "$Port")
    if ($NoOpen) { $webArgs += '--no-open' }
    Write-Host 'Keep this window open. If the browser does not open, use the full URL printed by DSH.'
    & $cli @webArgs
    if ($LASTEXITCODE -ne 0) { throw "DSH exited with code $LASTEXITCODE." }
} finally {
    Pop-Location
}
