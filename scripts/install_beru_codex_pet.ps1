$source = Join-Path $PSScriptRoot "..\\output\\codex-pets\\beru-shadowling"
$source = [System.IO.Path]::GetFullPath($source)
$target = Join-Path $HOME ".codex\\pets\\beru-shadowling"

if (!(Test-Path $source)) {
  throw "Pet package not found at $source. Generate it first."
}

New-Item -ItemType Directory -Path $target -Force | Out-Null
Copy-Item -Path (Join-Path $source "*") -Destination $target -Recurse -Force

Write-Host "Installed Beru Shadowling to $target"
Write-Host "Open Codex > Settings > Appearance > Pets to select it."
