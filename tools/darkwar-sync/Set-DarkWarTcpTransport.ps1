param([ValidateSet('Enable', 'Disable')][string]$Mode = 'Enable')
$ErrorActionPreference = 'Stop'
$scriptPath = $MyInvocation.MyCommand.Path
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Start-Process powershell.exe -Verb RunAs -WindowStyle Normal -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $scriptPath + '"'), '-Mode', $Mode)
  exit
}

$hosts = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$marker = '# KVI-DarkWar-TcpTransport'
$legacyMarker = 'KVI-TEMP-WSS-BLOCK'
$hostName = 'game-ds-ws-aws.omnilojoapps.com'
$entry = "127.0.0.1 $hostName $marker"

try {
  $lines = @(Get-Content $hosts | Where-Object { $_ -notmatch [regex]::Escape($marker) -and $_ -notmatch [regex]::Escape($legacyMarker) })
  if ($Mode -eq 'Enable') { $lines += $entry }
  Set-Content -Path $hosts -Value $lines -Encoding ASCII
  ipconfig /flushdns | Out-Null

  if ($Mode -eq 'Enable') {
    Write-Host 'Enabled: Dark War is forced onto the raw TCP game line.'
    Write-Host "The encrypted WebSocket host ($hostName) is blocked, so the game falls back to aws:8816 after a few seconds."
    Write-Host 'Restart Dark War once, then use Start capture as usual.'
  } else {
    Write-Host 'Disabled: hosts entry removed.'
    Write-Host 'Dark War will use its default WebSocket line again after the next restart.'
  }
} catch {
  Write-Host ('Failed: ' + $_.Exception.Message)
}
Read-Host 'Press Enter to close'
