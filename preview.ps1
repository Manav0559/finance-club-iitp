param([ValidateRange(1024,65535)][int]$Port = 8791)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$serverUrl = "http://127.0.0.1:$Port"
$logFolder = Join-Path $root '.local'
New-Item -ItemType Directory -Force -Path $logFolder | Out-Null
$env:PORT = "$Port"
$node = (Get-Command node -CommandType Application).Source
if (!(Test-Path (Join-Path $root 'node_modules/@electric-sql/pglite'))) {
  throw 'Install dependencies first with pnpm install --frozen-lockfile.'
}
$server = Start-Process -FilePath $node -ArgumentList 'backend/dev.mjs' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput "$logFolder/preview.log" -RedirectStandardError "$logFolder/preview-error.log"
foreach ($attempt in 1..25) {
  Start-Sleep -Seconds 1
  if ($server.HasExited) {
    Get-Content "$logFolder/preview-error.log"
    throw "Could not start the preview. Check whether port $Port is already in use."
  }
  try {
    $result = Invoke-RestMethod "$serverUrl/api/posts" -TimeoutSec 2
    if ($null -ne $result.posts) {
      Write-Output "Preview ready at $serverUrl/ and $serverUrl/api/studio"
      Write-Output "Local sign-in details are in $root\backend\.data\login.json"
      Write-Output "To stop this preview, run Stop-Process -Id $($server.Id)"
      return
    }
  } catch {}
}
throw 'The preview is still starting. Inspect .local/preview-error.log.'
