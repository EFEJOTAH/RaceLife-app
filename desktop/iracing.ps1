# iRacing: lee su memoria compartida (irsdk) y escribe una línea JSON por muestra y por vuelta completada, con el mismo formato que shm.ps1.
# Las variables se buscan por nombre en el directorio que trae iRacing, no por posiciones fijas. Sin verificar con el juego real.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
$sw = [Diagnostics.Stopwatch]::StartNew()
$latin1 = [Text.Encoding]::GetEncoding(28591)

function Open-IR { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('Local\IRSDKMemMapFileName') } catch { $null } }
function Read-Name($v, $pos) { $b = New-Object byte[] 32; [void]$v.ReadArray($pos, $b, 0, 32); ([Text.Encoding]::ASCII.GetString($b) -split "`0")[0] }
# valor de una variable en el búfer elegido ($best)
function Get-Var($name) {
  $d = $vars[$name]; if (-not $d) { return $null }
  $pos = $best + $d.offset
  switch ($d.type) { 1 { return [bool]$v.ReadByte($pos) } 2 { return $v.ReadInt32($pos) } 3 { return $v.ReadInt32($pos) } 4 { return $v.ReadSingle($pos) } 5 { return $v.ReadDouble($pos) } }
}

$map = $null; $v = $null; $vars = @{}; $car = ''; $track = ''; $trackLen = 0.0; $origin = $null; $connected = $false
$info = $null; $infoAt = 0; $seen = -1; $lastLaps = $null; $pending = $null; $prevLast = 0.0; $base = 0.0; $prevLd = $null

while ($true) {
  if (-not $map) { $map = Open-IR; if ($map) { $v = $map.CreateViewAccessor() } }
  if (-not $map) { if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }; Start-Sleep -Seconds 1; continue }

  $status = $v.ReadInt32(4)
  if ($status -ne 1) { $vars = @{}; $info = $null; $infoAt = 0; $lastLaps = $null; $pending = $null; Start-Sleep -Milliseconds 500; continue }
  if (-not $connected) { Emit @{ type = 'status'; game = 'iRacing' }; $connected = $true }

  # directorio de variables (se lee una vez)
  if ($vars.Count -eq 0) {
    $n = $v.ReadInt32(24); $off = $v.ReadInt32(28)
    for ($i = 0; $i -lt $n; $i++) { $p = $off + $i * 144; $vars[(Read-Name $v ($p + 16))] = @{ type = $v.ReadInt32($p); offset = $v.ReadInt32($p + 4) } }
  }
  # coche, circuito y longitud: iRacing sube este contador cuando cambian (como mucho se relee cada 10 s: el texto es largo)
  $version = $v.ReadInt32(12)
  if ($version -ne $info -and $sw.ElapsedMilliseconds -ge $infoAt) {
    $info = $version; $infoAt = $sw.ElapsedMilliseconds + 10000
    $len = $v.ReadInt32(16); $so = $v.ReadInt32(20)
    $b = New-Object byte[] $len; [void]$v.ReadArray($so, $b, 0, $len); $yaml = $latin1.GetString($b)
    if ($yaml -match '(?m)^\s*TrackDisplayName:\s*(.+?)\s*$') { $track = $Matches[1] }
    if ($yaml -match '(?m)^\s*TrackConfigName:\s*(.+?)\s*$') { $track = "$track $($Matches[1])".Trim() }
    if ($yaml -match '(?m)^\s*TrackLength:\s*([\d.]+)\s*km') { $trackLen = [double]$Matches[1] * 1000 }
    if ($yaml -match '(?m)^\s*DriverCarIdx:\s*(\d+)') {
      $idx = $Matches[1]
      $blk = ($yaml -split '(?m)^\s*- CarIdx:\s*') | Where-Object { $_ -match "^$idx\b" } | Select-Object -First 1
      if ($blk -match '(?m)^\s*CarScreenName:\s*(.+?)\s*$') { $car = $Matches[1] }
    }
  }

  # el búfer de datos más reciente; si es el mismo que la vez anterior, no hay nada nuevo (iRacing escribe 60 por segundo)
  $best = 0; $bestTick = -1
  for ($i = 0; $i -lt $v.ReadInt32(32); $i++) { $t = $v.ReadInt32(48 + $i * 16); if ($t -gt $bestTick) { $bestTick = $t; $best = $v.ReadInt32(48 + $i * 16 + 4) } }
  if ($bestTick -eq $seen) { Start-Sleep -Milliseconds 5; continue }
  $seen = $bestTick

  $laps = Get-Var 'LapCompleted'
  $ld = Get-Var 'LapDist'
  if ((Get-Var 'IsOnTrack') -and -not (Get-Var 'IsReplayPlaying') -and $null -ne $laps -and $null -ne $ld -and $ld -ge 0) {
    $time = [long]((Get-Var 'SessionTime') * 1000)
    $lat = Get-Var 'Lat'; $lon = Get-Var 'Lon'
    if ($null -eq $origin -and $lat) { $origin = @{ lat = $lat; lon = $lon } }
    $x = 0.0; $z = 0.0
    if ($origin) { $z = ($lat - $origin.lat) * 111320; $x = ($lon - $origin.lon) * 111320 * [math]::Cos($origin.lat * [math]::PI / 180) }
    # la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba. No depende del contador
    # de vueltas del juego, que no siempre cambia a la vez que la distancia
    $half = if ($trackLen -gt 0) { $trackLen / 2 } else { 500 }
    if ($null -ne $prevLd) { if ($ld -lt $prevLd - $half) { $base += $prevLd } elseif ($ld -gt $prevLd + $half) { $base -= $ld } }
    $prevLd = $ld
    # el volante llega en radianes y positivo a la izquierda: se pasa al formato común (-1 izquierda, 1 derecha)
    $max = Get-Var 'SteeringWheelAngleMax'
    $steer = if ($max -gt 0) { -(Get-Var 'SteeringWheelAngle') / $max } else { 0 }
    Emit @{ type = 'sample'; game = 'iRacing'; ts = $time; dist = $base + $ld; x = $x; z = $z; kmh = (Get-Var 'Speed') * 3.6; gas = (Get-Var 'Throttle'); brake = (Get-Var 'Brake'); steer = $steer; gear = (Get-Var 'Gear'); fuel = (Get-Var 'FuelLevel'); rpm = [int](Get-Var 'RPM') }

    $lapTime = Get-Var 'LapLastLapTime'
    if ($null -ne $lastLaps -and $laps -gt $lastLaps) { $pending = @{ lap = $laps; at = $time; was = $prevLast } }
    # el tiempo de la vuelta puede escribirse un poco después de cruzar la meta: se espera a que cambie (3 s como mucho)
    if ($pending -and ($lapTime -ne $pending.was -or $time - $pending.at -ge 3000)) {
      $ms = [int]($lapTime * 1000)
      if ($ms -gt 0) { Emit @{ type = 'lap'; game = 'iRacing'; lap = $pending.lap; ms = $ms; car = $car; track = $track; at = $pending.at } }
      $pending = $null
    }
    $prevLast = $lapTime
    $lastLaps = $laps
  }
  Start-Sleep -Milliseconds 10
}
