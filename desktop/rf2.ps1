# rFactor 2 y Le Mans Ultimate: leen la memoria compartida del plugin «rF2 Shared Memory Map» y escriben una línea JSON por muestra y por vuelta,
# con el mismo formato que shm.ps1. Las posiciones salen de rF2State.h (empaquetado de 4 bytes, 64 bits). Sin verificar con el juego real.
# El plugin tiene que estar activado en el juego (en rFactor 2: carpeta Plugins + CustomPluginVariables.JSON; Le Mans Ultimate lo trae integrado).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
function Open-Map($n) { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($n) } catch { $null } }
function Str($v, $o, $n) { $b = New-Object byte[] $n; [void]$v.ReadArray($o, $b, 0, $n); ([Text.Encoding]::UTF8.GetString($b) -split "`0")[0].Trim() }

$tel = $null; $sco = $null; $tv = $null; $sv = $null; $connected = $false; $lastLaps = $null; $game = 'rFactor 2'
$lastTime = $null; $base = 0.0; $prevLd = $null; $prevDist = $null

while ($true) {
  if (-not $tel) { $tel = Open-Map '$rFactor2SMMP_Telemetry$'; if ($tel) { $tv = $tel.CreateViewAccessor() } }
  if (-not $sco) { $sco = Open-Map '$rFactor2SMMP_Scoring$'; if ($sco) { $sv = $sco.CreateViewAccessor() } }
  if (-not ($tel -and $sco)) { if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }; Start-Sleep -Seconds 1; continue }

  # el bloque puede empezar con las dos palabras de versión (12 bytes de cabecera) o sin ellas (4): se distingue por dónde cae el número de coches
  $n12 = $tv.ReadInt32(12); $shift = if ($n12 -ge 1 -and $n12 -le 128) { 8 } else { 0 }
  $numTel = $tv.ReadInt32(4 + $shift)
  $info = 4 + $shift
  $numSco = $sv.ReadInt32($info + 104)
  if ($numTel -lt 1 -or $numSco -lt 1) { Start-Sleep -Milliseconds 500; continue }

  if (-not $connected) {
    $game = if (Get-Process -Name 'Le Mans Ultimate', 'LMU' -ErrorAction SilentlyContinue) { 'Le Mans Ultimate' } else { 'rFactor 2' }
    Emit @{ type = 'status'; game = $game }; $connected = $true
  }
  if (-not $sv.ReadByte($info + 115)) { Start-Sleep -Milliseconds 200; continue } # en el monitor del box no se conduce

  # el coche del jugador en la puntuación y su pareja en la telemetría (mismo mID)
  $S = -1; $id = 0
  for ($i = 0; $i -lt $numSco; $i++) { $o = $info + 548 + $i * 584; if ($sv.ReadByte($o + 196)) { $S = $o; $id = $sv.ReadInt32($o); break } }
  if ($S -lt 0) { Start-Sleep -Milliseconds 200; continue }
  $T = -1
  for ($j = 0; $j -lt $numTel; $j++) { $o = 8 + $shift + $j * 1888; if ($tv.ReadInt32($o) -eq $id) { $T = $o; break } }
  if ($T -lt 0) { Start-Sleep -Milliseconds 200; continue }

  $time = $tv.ReadDouble($T + 12) # reloj de la sesión (s) de esta lectura de telemetría
  if ($time -eq $lastTime) { Start-Sleep -Milliseconds 10; continue } # nada nuevo (o el juego en pausa)
  $lastTime = $time
  $vx = $tv.ReadDouble($T + 184); $vy = $tv.ReadDouble($T + 192); $vz = $tv.ReadDouble($T + 200)
  $mps = [math]::Sqrt($vx * $vx + $vy * $vy + $vz * $vz)

  $laps = [int]$sv.ReadInt16($S + 100)
  $trackLen = $sv.ReadDouble($info + 88)
  # la distancia de la puntuación se refresca 5 veces por segundo: se avanza con la velocidad lo que ha pasado desde entonces
  $age = $time - $sv.ReadDouble($info + 68); if ($age -lt 0 -or $age -gt 0.5) { $age = 0 }
  $ld = $sv.ReadDouble($S + 104) + $mps * $age
  # la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba. La estimación puede
  # haberse pasado ya de la línea, y esos metros no se suman dos veces: como mucho, el largo del circuito
  $half = if ($trackLen -gt 0) { $trackLen / 2 } else { 500 }
  if ($null -ne $prevLd) { if ($ld -lt $prevLd - $half) { $base += $(if ($trackLen -gt 0) { [math]::Min($prevLd, $trackLen) } else { $prevLd }) } elseif ($ld -gt $prevLd + $half) { $base -= $ld } }
  $prevLd = $ld
  $dist = $base + $ld
  if ($null -ne $prevDist -and $dist -lt $prevDist -and $prevDist - $dist -lt 20) { $dist = $prevDist } # frenando, la estimación puede pasarse unos metros
  $prevDist = $dist

  $car = Str $tv ($T + 32) 64
  Emit @{ type = 'sample'; game = $game; ts = [long]($time * 1000); dist = $dist; x = $tv.ReadDouble($T + 160); z = $tv.ReadDouble($T + 176)
          kmh = $mps * 3.6; gas = $tv.ReadDouble($T + 388); brake = $tv.ReadDouble($T + 396)
          steer = $tv.ReadDouble($T + 404); gear = $tv.ReadInt32($T + 352); fuel = $tv.ReadDouble($T + 524); rpm = [int]$tv.ReadDouble($T + 356) }

  if ($null -ne $lastLaps -and $laps -gt $lastLaps) {
    $ms = [int]($sv.ReadDouble($S + 168) * 1000)
    # los sectores 1 y 2 vienen acumulados: S1, S2 − S1 y lo que falta hasta el total
    $s1 = $sv.ReadDouble($S + 152) * 1000; $s2 = $sv.ReadDouble($S + 160) * 1000
    $lap = @{ type = 'lap'; game = $game; lap = $laps; ms = $ms; car = $car; track = (Str $sv $info 64) }
    if ($s1 -gt 0 -and $s2 -gt $s1 -and $ms -gt $s2) { $lap.sectors = @([int]$s1, [int]($s2 - $s1), [int]($ms - $s2)) }
    # el aviso llega con hasta 0,2 s de retraso: se dice cuándo empezó la vuelta nueva para cortar la anterior justo ahí
    $start = $tv.ReadDouble($T + 24)
    if ($start -gt 0 -and $start -le $time -and $time - $start -lt 2) { $lap.at = [long]($start * 1000) }
    if ($ms -gt 0) { Emit $lap }
  }
  $lastLaps = $laps
  Start-Sleep -Milliseconds 10
}
