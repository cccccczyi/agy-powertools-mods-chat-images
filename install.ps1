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
  if (-not (Test-Path -LiteralPath $src)) { continue }
  $dst = Join-Path $TargetDir $item
  if (Test-Path -LiteralPath $src -PathType Container) {
    $srcPrefix = $src.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    Get-ChildItem -LiteralPath $src -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($srcPrefix.Length)
      $destFile = Join-Path $dst $rel
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destFile) | Out-Null
      Copy-Item -LiteralPath $_.FullName -Destination $destFile -Force
    }
    if (Test-Path -LiteralPath $dst -PathType Container) {
      $dstPrefix = $dst.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
      Get-ChildItem -LiteralPath $dst -Recurse -File | ForEach-Object {
        $rel = $_.FullName.Substring($dstPrefix.Length)
        if (-not (Test-Path -LiteralPath (Join-Path $src $rel) -PathType Leaf)) {
          Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
      }
      Get-ChildItem -LiteralPath $dst -Recurse -Directory | Sort-Object { $_.FullName.Length } -Descending | ForEach-Object {
        $rel = $_.FullName.Substring($dstPrefix.Length)
        if (-not (Test-Path -LiteralPath (Join-Path $src $rel) -PathType Container)) {
          Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
      }
    }
  } else {
    Copy-Item -LiteralPath $src -Destination $dst -Force
  }
}

Write-Output "Installed $PluginId to $TargetDir"
Write-Output 'Restart Antigravity (or toggle the plugin in Customizations) if the sidecar is not yet active.'
