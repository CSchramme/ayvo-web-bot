# AYVO Desktop: richtet die Apps ein und hält sie aktuell. Läuft bei der Installation (-Setup) und bei jedem Windows-Start.
# Holt sich zuerst selbst neu vom Server (/desktop/sync.ps1), dann über /api/desktop, welche Apps die Person hat.
# So kommen neue Apps, geänderte Rechte und Änderungen an diesem Skript ohne neue .exe an.
# -Remove: alles entfernen (Deinstallation).
param([switch]$Setup, [switch]$Remove, [switch]$NoUpdate, [string]$Base = 'https://team.ayvo-home.eu')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$Dir = Join-Path $env:LOCALAPPDATA 'AYVO'
$Conf = Join-Path $Dir 'config.json'
$Menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'AYVO'
if ($env:AYVO_TEST) { $Dir = $env:AYVO_TEST; $Conf = Join-Path $Dir 'config.json'; $Menu = Join-Path $Dir 'menu' } # Test: eigener Ordner statt Startmenü

# AYVO_TEST: Testlauf ohne Fenster und ohne Browser (scripts/desktop-test.js)
function Say($text, $icon = 'Information') { if ($env:AYVO_TEST) { Write-Output "SAY: $text"; return }; [void][System.Windows.Forms.MessageBox]::Show($text, 'AYVO', 'OK', $icon) }
# Windows-Befehle über cmd: so landen ihre Fehlermeldungen nicht als Ausnahme in PowerShell (ErrorActionPreference Stop)
function Cmd($line) { cmd /c "$line 2>&1" }
# Schlüssel nur für dieses Windows-Konto lesbar ablegen (DPAPI)
function Protect($s) { ConvertTo-SecureString $s -AsPlainText -Force | ConvertFrom-SecureString }
function Unprotect($s) { [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR((ConvertTo-SecureString $s))) }

function Remove-Drive($c) {
  if (-not $c.unc) { return }
  foreach ($l in @(Cmd 'net use') -match [regex]::Escape($c.unc)) { if ($l -match '\b([A-Z]:)') { Cmd "net use $($Matches[1]) /delete /y" | Out-Null } }
  Cmd "net use $($c.unc) /delete /y" | Out-Null
  Cmd "cmdkey /delete:$($c.host)" | Out-Null
  Remove-Item -Force -ErrorAction SilentlyContinue ('HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\MountPoints2\' + ($c.unc -replace '\\', '#'))
}
function Clear-All($c) {
  Remove-Drive $c
  Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $Menu, $Conf
}

# POST /api/desktop. 'denied' = Schlüssel ungültig oder nicht (mehr) im Team; Netzfehler werfen.
function Api($body, $token) {
  $h = @{}
  if ($token) { $h.Authorization = "Bearer $token" }
  try { Invoke-RestMethod "$Base/api/desktop" -Method Post -ContentType 'application/json' -Body ($body | ConvertTo-Json) -Headers $h -TimeoutSec 30 }
  catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) { return 'denied' } throw }
}

# Discord-Login im Browser. Der Server leitet danach an 127.0.0.1:<port> auf diesem PC zurück (?code= oder ?fehler=).
function Login {
  $l = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
  $l.Start()
  $port = $l.LocalEndpoint.Port
  $url = "$Base/auth/login?ziel=desktop&port=$port"
  if ($env:AYVO_TEST) { Start-Process curl.exe "-sL `"$url`"" -WindowStyle Hidden } else { Start-Process $url }
  $until = (Get-Date).AddMinutes(5)
  $result = $null
  try {
    while (-not $result -and (Get-Date) -lt $until) {
      $t = $l.AcceptTcpClientAsync()
      while (-not $t.Wait(500)) { if ((Get-Date) -gt $until) { return $null } }
      $c = $t.Result
      try {
        $c.Client.ReceiveTimeout = 5000 # Browser öffnen manchmal Verbindungen auf Vorrat, ohne etwas zu senden
        $s = $c.GetStream()
        $line = [IO.StreamReader]::new($s).ReadLine()
        if ($line -match '[?&](code|fehler)=([\w-]+)') { $result = @{ $Matches[1] = $Matches[2] } }
        $msg = if ($result.code) { 'Angemeldet. Du kannst dieses Fenster schließen.' } elseif ($result) { 'Mit diesem Discord-Konto gibt es keinen Zugang zum Ayvo-Team.' } else { 'Warte auf die Anmeldung ...' }
        $body = [Text.Encoding]::UTF8.GetBytes("<!doctype html><meta charset=utf-8><title>AYVO</title><body style=`"margin:0;height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#e8e8ea;font:18px system-ui,sans-serif`"><p>$msg</p>")
        $head = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: text/html; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
        $s.Write($head, 0, $head.Length)
        $s.Write($body, 0, $body.Length)
      } catch {} finally { $c.Close() }
    }
  } finally { $l.Stop() }
  $result
}

try {
  New-Item -ItemType Directory -Force $Dir | Out-Null
  $prev = if (Test-Path $Conf) { Get-Content $Conf -Raw | ConvertFrom-Json } else { $null }
  if (-not $PSBoundParameters.ContainsKey('Base') -and $prev.base) { $Base = $prev.base }
  if ($Remove) { Clear-All $prev; exit 0 }

  # Selbst-Update: neue Fassung vom Server speichern und damit weitermachen
  if (-not $NoUpdate) {
    try {
      $new = (Invoke-WebRequest "$Base/desktop/sync.ps1" -UseBasicParsing -TimeoutSec 20).Content
      if ($new -is [string] -and $new -match 'AYVO Desktop') {
        $new = $new.TrimStart([char]0xFEFF) -replace "`r`n", "`n"
        if ($new -ne ((Get-Content $PSCommandPath -Raw -Encoding UTF8) -replace "`r`n", "`n")) {
          [IO.File]::WriteAllText($PSCommandPath, $new, [Text.UTF8Encoding]::new($true))
          $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-NoUpdate', '-Base', $Base)
          if ($Setup) { $a += '-Setup' }
          & powershell.exe @a
          exit $LASTEXITCODE
        }
      }
    } catch {}
  }

  $token = if ($prev.token) { try { Unprotect $prev.token } catch { $null } }
  $info = if ($token) { Api @{} $token } else { 'denied' }
  if ($info -eq 'denied') {
    if (-not $Setup) {
      $ask = [System.Windows.Forms.MessageBox]::Show("Deine AYVO-Anmeldung ist abgelaufen. Jetzt mit Discord neu anmelden?", 'AYVO', 'YesNo', 'Question')
      if ($ask -ne 'Yes') { exit 0 }
    }
    $r = Login
    if (-not $r) { if ($Setup) { Say 'Die Anmeldung wurde nicht abgeschlossen. Beim nächsten Windows-Start fragt AYVO noch einmal.' 'Warning' }; exit 1 }
    $info = if ($r.code) { Api @{ code = $r.code } } else { 'denied' }
    if ($info -eq 'denied') {
      Clear-All $prev
      Say 'Mit diesem Discord-Konto gibt es keinen Zugang zum Ayvo-Team. Es wurden keine Apps eingerichtet.' 'Warning'
      exit 1
    }
  }

  # Startmenü: Ordner AYVO gehört diesem Skript, was nicht mehr in der Liste steht, fliegt raus
  New-Item -ItemType Directory -Force (Join-Path $Dir 'icons'), $Menu | Out-Null
  $edge = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe' -ErrorAction SilentlyContinue).'(default)'
  if (-not $edge) { $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" }
  $sh = New-Object -ComObject WScript.Shell
  $keep = @()
  foreach ($app in $info.apps) {
    $ico = Join-Path $Dir "icons\$($app.id).ico"
    try { Invoke-WebRequest "$($info.icons)$($app.id).ico" -UseBasicParsing -OutFile $ico -TimeoutSec 20 } catch {}
    $lnk = Join-Path $Menu "$($app.name).lnk"
    $keep += "$($app.name).lnk"
    $s = $sh.CreateShortcut($lnk)
    if ($app.url -match '^https?://') { $s.TargetPath = $edge; $s.Arguments = "--app=$($app.url)" }
    else { $s.TargetPath = "$env:WINDIR\explorer.exe"; $s.Arguments = $app.url }
    if (Test-Path $ico) { $s.IconLocation = "$ico,0" }
    $s.Description = $app.name
    $s.Save()
  }
  Get-ChildItem $Menu -Filter *.lnk | Where-Object { $keep -notcontains $_.Name } | Remove-Item -Force

  # Drive als Netzlaufwerk (WebDAV). Der Schlüssel wird bei jedem Start erneuert, also auch im Anmeldeinfo-Speicher.
  $warn = ''
  if ($prev.unc -and $prev.unc -ne $info.drive.unc) { Remove-Drive $prev }
  if ($info.drive) {
    $d = $info.drive
    Cmd "cmdkey /add:$($d.host) /user:ayvo /pass:$($info.token)" | Out-Null
    if (-not (@(Cmd 'net use') -match [regex]::Escape($d.unc))) {
      $out = (Cmd "net use * $($d.unc) /user:ayvo $($info.token) /persistent:yes") -join ' '
      if ($LASTEXITCODE) { $warn = "`n`nDer Drive konnte nicht als Laufwerk verbunden werden ($out). Er ist weiter im Team-Panel erreichbar." }
    }
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\MountPoints2\' + ($d.unc -replace '\\', '#')
    New-Item -Force $key | Out-Null
    Set-ItemProperty $key '_LabelFromReg' 'AYVO Drive'
  }

  @{ base = $Base; token = (Protect $info.token); unc = $info.drive.unc; host = $info.drive.host } | ConvertTo-Json | Set-Content $Conf -Encoding UTF8
  if ($Setup) {
    $names = ($info.apps | ForEach-Object { $_.name }) -join ', '
    $where = if ($info.drive) { "`nDer Drive ist im Explorer unter `"Dieser PC`" als AYVO Drive." } else { '' }
    Say "Angemeldet als $($info.name).`n`nIm Startmenü unter AYVO: $names.$where$warn"
  }
  exit 0
} catch {
  if ($Setup) { Say "Einrichtung fehlgeschlagen: $($_.Exception.Message)`n`nBeim nächsten Windows-Start versucht AYVO es noch einmal." 'Error' }
  exit 1
}
