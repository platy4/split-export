# Split Export installer for Premiere Pro (Windows). Run install.bat, or:
#   powershell -ExecutionPolicy Bypass -File install.ps1
[CmdletBinding()]
param(
    [string]$Destination = (Join-Path $env:APPDATA 'Adobe\CEP\extensions\splitexport'),
    [switch]$NoRegistry          # testing only: leave the Premiere setting alone
)
$ErrorActionPreference = 'Stop'
$src = Join-Path $PSScriptRoot 'splitexport'
function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }

Say "`nSplit Export - installing the Premiere Pro panel`n" Cyan

# 1. Copy the panel (an update keeps your preset and folder choice in settings.json)
if (-not (Test-Path (Join-Path $src 'CSXS\manifest.xml'))) {
    Say "Can't find the 'splitexport' folder next to this script. Unzip the whole download first." Red
    exit 1
}
if ((Test-Path $Destination) -and ((Get-Item $Destination -Force).Attributes -match 'ReparsePoint')) {
    Say "$Destination is a link to a development copy; leaving it alone." Yellow
    exit 1
}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
Get-ChildItem $src | Copy-Item -Destination $Destination -Recurse -Force
Say "[ok] Panel copied to $Destination" Green

# 2. Let Premiere load a panel that isn't signed by Adobe (per-user setting, every CEP version)
if (-not $NoRegistry) {
    foreach ($v in 9..12) {
        $key = "HKCU:\Software\Adobe\CSXS.$v"
        New-Item -Path $key -Force | Out-Null
        Set-ItemProperty -Path $key -Name 'PlayerDebugMode' -Value '1' -Type String
    }
    Say "[ok] Premiere allowed to load the panel (PlayerDebugMode)" Green
}

# 3. Export presets: the panel lists the ones saved in Premiere's Export Settings
$presets = Get-ChildItem (Join-Path $env:USERPROFILE 'Documents\Adobe\Adobe Media Encoder\*\Presets\*.epr') -ErrorAction SilentlyContinue
if ($presets) { Say "[ok] $(@($presets).Count) export preset(s) found" Green }
else { Say "[!!] No saved export presets yet. In Premiere's Export Settings, save your usual settings as a preset (or pick any .epr with Browse... in the panel)." Yellow }

Say "`nDone. Restart Premiere Pro, then in its top menu bar open:  Window > Extensions > Split Export`n" Cyan
