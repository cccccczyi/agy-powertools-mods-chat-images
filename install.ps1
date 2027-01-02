param(
  [ValidateSet('Install','Uninstall')][string]$Mode = 'Install'
)
$ErrorActionPreference = 'Stop'
$PluginId = 'agy-powertools-mods-chat-images'
$TargetDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\$PluginId"

if ($Mode -eq 'Uninstall') {
  if (Test-Path -LiteralPath $TargetDir) {
    Remove-Item -LiteralPath $TargetDir -Recurse -Force
    Write-Output "Removed plugin directory: $TargetDir"
  } else {
    Write-Output "Plugin directory not found: $TargetDir"
  }
  exit 0
}

$SourceDir = $PSScriptRoot
New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null

$Items = @('plugin.json', 'README.md', 'LICENSE', 'assets', 'sidecars')
foreach ($item in $Items) {
  $src = Join-Path $SourceDir $item
  if (Test-Path -LiteralPath $src) {
    $dst = Join-Path $TargetDir $item
    if (Test-Path -LiteralPath $dst) {
      Remove-Item -LiteralPath $dst -Recurse -Force
    }
    Copy-Item -LiteralPath $src -Destination $TargetDir -Recurse -Force
  }
}

Write-Output "Installed $PluginId to $TargetDir"
Write-Output 'Restart Antigravity (or toggle the plugin in Customizations) if the sidecar is not yet active.'
