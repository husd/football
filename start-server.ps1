param(
  [int]$Port = 8080,
  [switch]$NoOpenBrowser
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

$LanIPs = @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.InterfaceAlias -notmatch "Loopback|vEthernet|WSL" -and $_.IPAddress -notmatch "^169\." } |
  Select-Object -ExpandProperty IPAddress)

$Listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
$Listener.Start()

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  ⚽ 小球员第一视角足球闯关 Demo 已启动！" -ForegroundColor Green
Write-Host "-----------------------------------------------------"
Write-Host "  💻 电脑浏览器访问:  http://localhost:$Port" -ForegroundColor Yellow
foreach ($ip in $LanIPs) {
  Write-Host "  📱 iPad Safari 访问: http://${ip}:$Port  (需连同一 Wi-Fi)" -ForegroundColor Magenta
}
Write-Host "  提示: 在 iPad Safari 打开后点 [分享 -> 添加到主屏幕] 即可全屏运行！"
Write-Host "  按 Ctrl+C 可关闭服务。"
Write-Host "=====================================================" -ForegroundColor Cyan

if (-not $NoOpenBrowser) {
  Start-Process "http://localhost:$Port"
}

try {
  while ($true) {
    $Client = $Listener.AcceptTcpClient()
    try {
      $Stream = $Client.GetStream()
      $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $RequestLine = $Reader.ReadLine()
      if ([string]::IsNullOrEmpty($RequestLine)) { $Client.Close(); continue }

      # Drain headers
      while ($true) {
        $HeaderLine = $Reader.ReadLine()
        if ([string]::IsNullOrEmpty($HeaderLine)) { break }
      }

      $Parts = $RequestLine.Split(" ")
      $RawPath = if ($Parts.Length -ge 2) { $Parts[1].Split("?")[0] } else { "/" }
      if ($RawPath -eq "/") { $RawPath = "/index.html" }
      $RelPath = [System.Uri]::UnescapeDataString($RawPath.TrimStart("/")).Replace("/", "\")
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelPath))

      if ($FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $FullPath -PathType Leaf)) {
        $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
        $Mime = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
        $Header = "HTTP/1.1 200 OK`r`nContent-Type: $Mime`r`nContent-Length: $($Bytes.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
        $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
        $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
        $Stream.Write($Bytes, 0, $Bytes.Length)
      } else {
        $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
        $Header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($NotFound.Length)`r`nConnection: close`r`n`r`n"
        $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
        $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
        $Stream.Write($NotFound, 0, $NotFound.Length)
      }
      $Stream.Flush()
    } catch {
      # Ignore broken client pipe
    } finally {
      $Client.Close()
    }
  }
} finally {
  $Listener.Stop()
}
