# Fat-Rat second-device run, Windows side (2026-11-28).
# Opens the player window full screen and saves a screenshot of this laptop's
# screen every 2 seconds until the window is closed (Alt+F4). Run from the
# Project folder:
#   powershell -ExecutionPolicy Bypass -File tmp\two-devices\windows-shots.ps1
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$out = Join-Path $root "docs\test-results\2026-11-28\two-devices\windows-screens"
New-Item -ItemType Directory -Force -Path $out | Out-Null
ipconfig | Out-File -Encoding utf8 (Join-Path $out "ipconfig.txt")
Get-Date -Format o | Out-File -Encoding utf8 (Join-Path $out "windows-clock.txt")

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[Dpi]::SetProcessDPIAware() | Out-Null

$player = Start-Process -FilePath "py" -NoNewWindow -PassThru -WorkingDirectory $root `
  -ArgumentList "-m", "fatrat.client.gui", "player", "--server", "192.168.1.54", "--name", "WindowsRat", "--fullscreen"
Write-Host "Player window starting full screen. Screenshots go to $out"
Write-Host "Close the player window with Alt+F4 when the quiz is over."
while (-not $player.HasExited) {
  Start-Sleep -Seconds 2
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
  $bmp.Save((Join-Path $out ("screen-" + (Get-Date -Format "HHmmss") + ".png")), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
Write-Host ("Done: " + (Get-ChildItem $out -Filter "screen-*.png").Count + " screenshots saved.")
