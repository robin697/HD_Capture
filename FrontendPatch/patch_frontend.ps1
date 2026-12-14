# ============================================================
#  patch_frontend.ps1
#  Run after every package. Does three things:
#    1. Moves the signalling server off port 80 (to 8080)
#    2. Copies file-receiver.js into the frontend
#    3. Adds the script tag to player.html
#  All three are wiped by packaging, and all three are idempotent -
#  running this twice is harmless.
#
#  Change $BuildRoot below if you package somewhere else.
# ============================================================

$ErrorActionPreference = 'Stop'

$BuildRoot  = 'D:\HDCaptureBPonly\Build\Windows'
$PlayerPort = '8080'
$Source     = Join-Path $PSScriptRoot 'file-receiver.js'
$Tag        = '<script defer="defer" src="file-receiver.js"></script>'

Write-Host ''
Write-Host '=== Pixel Streaming post-package patch ===' -ForegroundColor Cyan
Write-Host ''

if (-not (Test-Path $BuildRoot)) {
    Write-Host "ERROR: build folder not found: $BuildRoot" -ForegroundColor Red
    Write-Host "       Edit `$BuildRoot at the top of this script."
    exit 1
}

# ---------- 1. signalling server port ----------

$configs = @(Get-ChildItem -Path $BuildRoot -Recurse -Filter 'config.json' `
             -ErrorAction SilentlyContinue |
             Where-Object { $_.DirectoryName -like '*SignallingWebServer*' })

if ($configs.Count -eq 0) {
    Write-Host 'WARNING: no SignallingWebServer\config.json found' -ForegroundColor Yellow
} else {
    foreach ($cfg in $configs) {
        $json = Get-Content -Path $cfg.FullName -Raw
        $before = $json

        $json = $json -replace '"player_port"\s*:\s*"80"',    ('"player_port": "' + $PlayerPort + '"')
        $json = $json -replace '"https_redirect"\s*:\s*true', '"https_redirect": false'

        if ($json -ne $before) {
            [System.IO.File]::WriteAllText($cfg.FullName, $json, (New-Object System.Text.UTF8Encoding($false)))
            Write-Host "  player_port -> $PlayerPort, https_redirect -> false" -ForegroundColor Green
            Write-Host "  ($($cfg.FullName))" -ForegroundColor DarkGray
        } else {
            Write-Host '  config.json already patched' -ForegroundColor DarkGray
        }
    }
}

# ---------- 2 and 3. the frontend ----------

if (-not (Test-Path $Source)) {
    Write-Host "ERROR: file-receiver.js is not in this folder." -ForegroundColor Red
    Write-Host "       Put it next to this script and run again."
    exit 1
}

$pages = @(Get-ChildItem -Path $BuildRoot -Recurse -Filter 'player.html' -ErrorAction SilentlyContinue)

if ($pages.Count -eq 0) {
    Write-Host 'ERROR: no player.html found.' -ForegroundColor Red
    Write-Host '       Have you run get_ps_servers.bat to download the signalling server?'
    exit 1
}

foreach ($page in $pages) {
    $dir = $page.Directory.FullName
    Write-Host ''
    Write-Host "Frontend: $($page.FullName)"

    Copy-Item -Path $Source -Destination $dir -Force
    Write-Host '  copied file-receiver.js' -ForegroundColor Green

    $html = Get-Content -Path $page.FullName -Raw

    if ($html -match 'file-receiver\.js') {
        Write-Host '  script tag already present' -ForegroundColor DarkGray
        continue
    }

    $patched = $null
    $where   = ''

    if ($html -match '(?i)<script[^>]*src="player\.js"[^>]*>\s*</script>') {
        $patched = [regex]::Replace(
            $html,
            '(?i)(<script[^>]*src="player\.js"[^>]*>\s*</script>)',
            { param($m) $m.Groups[1].Value + $Tag },
            1)
        $where = 'after the player.js tag'
    }
    elseif ($html -match '(?i)</body>') {
        $patched = [regex]::Replace($html, '(?i)</body>', ($Tag + '</body>'), 1)
        $where = 'before </body>'
    }

    if ($null -eq $patched) {
        Write-Host '  WARNING: no insertion point found - add the tag by hand' -ForegroundColor Yellow
        continue
    }

    $backup = "$($page.FullName).backup"
    if (-not (Test-Path $backup)) {
        Copy-Item -Path $page.FullName -Destination $backup -Force
    }

    [System.IO.File]::WriteAllText($page.FullName, $patched, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "  inserted script tag $where" -ForegroundColor Green
}

Write-Host ''
Write-Host "Done. Start the signalling server, then open http://localhost:$PlayerPort" -ForegroundColor Cyan
Write-Host 'Hard-reload the page with Ctrl+Shift+R.' -ForegroundColor Cyan
