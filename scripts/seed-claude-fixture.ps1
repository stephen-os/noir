#Requires -Version 5.1
<#
.SYNOPSIS
  Seed a throwaway ~/.claude and ~/.noir inside the noir development VM.

.DESCRIPTION
  Populates the VM user's ~/.claude with fixture content (settings, CLAUDE.md, a
  sample slash-command, a sample skill) and a demo project with session history,
  so noir's Workspaces / Threads / Usage / slash-command views have realistic
  data without ever touching the real host.

  Non-destructive: it never overwrites an existing settings.json or files you
  already have (pass -Force to re-write them). Refuses to run outside a VMware
  VM, so it can't scribble a fake ~/.claude onto your real host.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\seed-claude-fixture.ps1
#>
[CmdletBinding()]
param(
    # Overwrite fixture files that already exist (and skip the VMware safety check).
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$fixtures = Join-Path $repoRoot 'fixtures\claude'

function Assert-DevVm {
    $cs = Get-CimInstance Win32_ComputerSystem
    if (($cs.Manufacturer -match 'VMware') -or ($cs.Model -match 'VMware')) { return }
    if ($Force) {
        Write-Warning "VMware not detected (Manufacturer='$($cs.Manufacturer)') but -Force given; continuing."
        return
    }
    throw "This does not look like a VMware VM (Manufacturer='$($cs.Manufacturer)', Model='$($cs.Model)'). Refusing to seed a fake ~/.claude on what may be your real host. Run inside the dev VM, or pass -Force."
}

# Mirror of noir's encode_project_path: every non-ASCII-alphanumeric char -> '-'.
function ConvertTo-EncodedProjectName {
    param([string]$Path)
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $Path.ToCharArray()) {
        if (($ch -ge 'a' -and $ch -le 'z') -or ($ch -ge 'A' -and $ch -le 'Z') -or ($ch -ge '0' -and $ch -le '9')) {
            [void]$sb.Append($ch)
        } else {
            [void]$sb.Append('-')
        }
    }
    $sb.ToString()
}

function Copy-IfAbsent {
    param($Src, $Dst)
    if (-not (Test-Path $Src)) { Write-Warning "fixture missing, skipping: $Src"; return }
    if ((Test-Path $Dst) -and -not $Force) { Write-Host "skip (exists): $Dst"; return }
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Dst) | Out-Null
    Copy-Item -Path $Src -Destination $Dst -Force
    Write-Host "wrote: $Dst"
}

# Copy every file under a fixture subtree (e.g. commands/, skills/), preserving
# layout and skipping files that already exist unless -Force. Handles whatever
# real skills/commands ship in fixtures without hardcoding their names.
function Copy-TreeIfAbsent {
    param($SrcDir, $DstDir)
    if (-not (Test-Path $SrcDir)) { Write-Warning "fixture dir missing, skipping: $SrcDir"; return }
    $base = (Resolve-Path $SrcDir).Path
    foreach ($f in Get-ChildItem -LiteralPath $base -Recurse -File) {
        $rel = $f.FullName.Substring($base.Length).TrimStart('\', '/')
        Copy-IfAbsent $f.FullName (Join-Path $DstDir $rel)
    }
}

Assert-DevVm

$claude = Join-Path $HOME '.claude'
$noir = Join-Path $HOME '.noir'

# --- directories -------------------------------------------------------------
$dirs = @(
    $claude,
    (Join-Path $claude 'projects'),
    (Join-Path $claude 'commands'),
    (Join-Path $claude 'skills'),
    (Join-Path $claude 'todos'),
    $noir,
    (Join-Path $noir 'hooks'),
    (Join-Path $noir 'snips')
)
foreach ($d in $dirs) {
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
}

# --- static fixtures ---------------------------------------------------------
Copy-IfAbsent (Join-Path $fixtures 'settings.json')              (Join-Path $claude 'settings.json')
Copy-IfAbsent (Join-Path $fixtures 'CLAUDE.md')                  (Join-Path $claude 'CLAUDE.md')
Copy-TreeIfAbsent (Join-Path $fixtures 'commands') (Join-Path $claude 'commands')
Copy-TreeIfAbsent (Join-Path $fixtures 'skills')   (Join-Path $claude 'skills')

# --- demo project + session history ------------------------------------------
# A real folder on disk so noir can resolve + open it, plus a matching encoded
# entry under ~/.claude/projects with one user line (drives the preview) and one
# assistant line carrying token usage (drives the Usage dashboard).
$demo = Join-Path $HOME 'dev\demo-app'
if (-not (Test-Path $demo)) { New-Item -ItemType Directory -Force -Path $demo | Out-Null }

$readme = Join-Path $demo 'README.md'
if (-not (Test-Path $readme) -or $Force) {
    Set-Content -Path $readme -Encoding ascii -Value @(
        '# demo-app',
        '',
        'Throwaway project seeded by the noir dev VM so Workspaces/Threads have a real folder to open.'
    )
}

# Project settings with "ask" rules (Bash and PowerShell), so `echo noir-needs-you`
# always stops for permission: a repeatable way to test noir's "needs you" state.
# The fixture folder is `claude`, not `.claude`, so .gitignore's `.claude/` keeps out
# of the way (like fixtures/claude for ~/.claude).
Copy-IfAbsent (Join-Path $repoRoot 'fixtures\demo-app\claude\settings.json') (Join-Path $demo '.claude\settings.json')

$projDir = Join-Path (Join-Path $claude 'projects') (ConvertTo-EncodedProjectName $demo)
if (-not (Test-Path $projDir)) { New-Item -ItemType Directory -Force -Path $projDir | Out-Null }

# One demo session: a run that finds one already there adds no more.
$sid = [guid]::NewGuid().ToString()
$jsonl = Join-Path $projDir "$sid.jsonl"
$existing = Get-ChildItem -LiteralPath $projDir -Filter '*.jsonl' -File | Select-Object -First 1
if ($existing -and -not $Force) {
    Write-Host "skip (exists): $($existing.FullName)"
} else {
    $ts1 = (Get-Date).AddMinutes(-10).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    $ts2 = (Get-Date).AddMinutes(-9).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
    $userLine = [pscustomobject]@{
        type = 'user'; timestamp = $ts1; sessionId = $sid; cwd = $demo
        message = [pscustomobject]@{ role = 'user'; content = 'Add a README to the demo app and explain what it does.' }
    } | ConvertTo-Json -Compress -Depth 10
    $asstLine = [pscustomobject]@{
        type = 'assistant'; timestamp = $ts2; sessionId = $sid; cwd = $demo
        message = [pscustomobject]@{
            role = 'assistant'; model = 'claude-opus-4-8'
            usage = [pscustomobject]@{
                input_tokens = 5200; output_tokens = 480
                cache_creation_input_tokens = 1800; cache_read_input_tokens = 12000
            }
        }
    } | ConvertTo-Json -Compress -Depth 10
    [System.IO.File]::WriteAllLines($jsonl, @($userLine, $asstLine), (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "wrote: $jsonl"
}

Write-Host "`nSeeded a throwaway ~/.claude ($claude) and ~/.noir ($noir)." -ForegroundColor Green
Write-Host "Demo project: $demo"
Write-Host "`nNext: run 'claude' once to log in (inside the VM), then 'npm run tauri dev'."
