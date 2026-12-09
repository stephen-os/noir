#Requires -Version 5.1
<#
.SYNOPSIS
  Provision a fresh Windows 11 VM with the toolchain needed to build and run noir.

.DESCRIPTION
  Installs Git, Node.js LTS, the Rust MSVC toolchain + Visual Studio C++ Build
  Tools, the WebView2 runtime, and the Claude Code CLI. Run ONCE inside the dev
  VM, from an elevated (Administrator) PowerShell. Refuses to run outside a
  VMware VM unless -Force is given, so it can't provision your real host by
  mistake.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\vm-provision.ps1
#>
[CmdletBinding()]
param(
    # Skip the "is this a VMware VM?" safety check. Only if you know what you're doing.
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

function Assert-DevVm {
    $cs = Get-CimInstance Win32_ComputerSystem
    if (($cs.Manufacturer -match 'VMware') -or ($cs.Model -match 'VMware')) { return }
    if ($Force) {
        Write-Warning "VMware not detected (Manufacturer='$($cs.Manufacturer)') but -Force given; continuing."
        return
    }
    throw "This does not look like a VMware VM (Manufacturer='$($cs.Manufacturer)', Model='$($cs.Model)'). Refusing to provision what may be your host. Run inside the dev VM, or pass -Force."
}

function Assert-Winget {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        throw "winget not found. Install 'App Installer' from the Microsoft Store, then re-run."
    }
}

function Update-SessionPath {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Install-Pkg {
    param([string]$Id, [string]$Override)
    Write-Host ">> Installing $Id" -ForegroundColor Cyan
    $wingetArgs = @('install', '--id', $Id, '--exact', '--silent',
                    '--accept-package-agreements', '--accept-source-agreements')
    if ($Override) { $wingetArgs += @('--override', $Override) }
    winget @wingetArgs
    $code = $LASTEXITCODE
    # 0 = installed; -1978335189 (0x8A15002B) = already current. Anything else: warn, keep going.
    if ($code -ne 0 -and $code -ne -1978335189) {
        Write-Warning "winget exit $code for $Id (continuing)"
    }
}

Assert-DevVm
Assert-Winget

Install-Pkg -Id 'Git.Git'
Install-Pkg -Id 'OpenJS.NodeJS.LTS'
Install-Pkg -Id 'Microsoft.EdgeWebView2Runtime'
Install-Pkg -Id 'Microsoft.VisualStudio.2022.BuildTools' `
    -Override '--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'
Install-Pkg -Id 'Rustlang.Rustup'

Update-SessionPath

# Pin the MSVC Rust toolchain (matches the C++ build tools installed above).
if (Get-Command rustup -ErrorAction SilentlyContinue) {
    rustup default stable-msvc
} else {
    Write-Warning "rustup not on PATH yet; open a new shell and run: rustup default stable-msvc"
}

# Claude Code CLI — the app shells out to `claude`, and the Rust tests need it on PATH.
if (Get-Command claude -ErrorAction SilentlyContinue) {
    Write-Host ">> claude already on PATH; skipping npm install" -ForegroundColor Cyan
} elseif (Get-Command npm -ErrorAction SilentlyContinue) {
    npm install -g '@anthropic-ai/claude-code'
} else {
    Write-Warning "npm not on PATH yet; open a new shell and run: npm install -g @anthropic-ai/claude-code"
}

Write-Host "`n== Versions ==" -ForegroundColor Green
foreach ($c in 'git', 'node', 'npm', 'rustc', 'cargo', 'claude') {
    if (Get-Command $c -ErrorAction SilentlyContinue) {
        '{0,-6} {1}' -f $c, ((& $c --version 2>$null) | Select-Object -First 1)
    } else {
        '{0,-6} (not on PATH — open a new shell)' -f $c
    }
}

Write-Host "`nNext:" -ForegroundColor Green
Write-Host "  1. Close and reopen PowerShell so PATH updates take effect."
Write-Host "  2. Run:  .\scripts\seed-claude-fixture.ps1   (seeds a throwaway ~/.claude)"
Write-Host "  3. Run:  claude                              (log in once, inside the VM)"
Write-Host "  4. Build: npm install ; npm run build ; npm run tauri dev"
