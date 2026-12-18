# RaceRoom Racing Experience: lee su memoria compartida («$R3E») y escribe una línea JSON por muestra y por vuelta, con el mismo formato que shm.ps1.
# Las posiciones salen de r3e.h, versión 3 (empaquetado de 1 byte). Sin verificar con el juego real.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
function Open-Map { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('$R3E') } catch { $null } }
function Str($v, $o, $n) { $b = New-Object byte[] $n; [void]$v.ReadArray($o, $b, 0, $n); ([Text.Encoding]::UTF8.GetString($b) -split "`0")[0].Trim() }

$map = $null; $v = $null; $connected = $false; $lastLaps = $null; $lastTime = $null; $base = 0.0; $prevLd = $null

while ($true) {
  if (-not $map) { $map = Open-Map; if ($map) { $v = $map.CreateViewAccessor() } }
  if (-not $map) { if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }; Start-Sleep -Seconds 1; continue }

  # fuera de la pista (pausa, menús o repetición) no hay nada que registrar
  if ($v.ReadInt32(0) -ne 3 -or $v.ReadInt32(20) -gt 0 -or $v.ReadInt32(24) -gt 0 -or $v.ReadInt32(28) -gt 0) { Start-Sleep -Milliseconds 500; $lastLaps = $null; continue }
  if (-not $connected) { Emit @{ type = 'status'; game = 'RaceRoom' }; $connected = $true }

  $time = $v.ReadDouble(48)   # reloj de la simulación (s)
  $ld = $v.ReadSingle(1040)   # distancia dentro de la vuelta (m); -1 si no hay
  if ($time -eq $lastTime -or $ld -lt 0) { Start-Sleep -Milliseconds 10; continue } # el juego aún no ha escrito nada nuevo
  $lastTime = $time

  # la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba
  $half = [math]::Max(0.0, [double]$v.ReadSingle(736)) / 2; if ($half -le 0) { $half = 500 }
  if ($null -ne $prevLd) { if ($ld -lt $prevLd - $half) { $base += $prevLd } elseif ($ld -gt $prevLd + $half) { $base -= $ld } }
  $prevLd = $ld

  $gear = $v.ReadInt32(1408); if ($gear -lt -1) { $gear = 0 }
  $car = 'RaceRoom modelo ' + $v.ReadInt32(1268)
  Emit @{ type = 'sample'; game = 'RaceRoom'; ts = [long]($time * 1000); dist = $base + $ld; x = $v.ReadDouble(56); z = $v.ReadDouble(72)
          kmh = $v.ReadSingle(1392) * 3.6; gas = [math]::Max(0.0, [double]$v.ReadSingle(1500)); brake = [math]::Max(0.0, [double]$v.ReadSingle(1508))
          steer = $v.ReadSingle(1524); gear = $gear; fuel = $v.ReadSingle(1456); rpm = [int]($v.ReadSingle(1396) * 9.5493) }

  $laps = $v.ReadInt32(1028)
  if ($null -ne $lastLaps -and $laps -gt $lastLaps) {
    $ms = [int]($v.ReadSingle(1084) * 1000) # tiempo de la vuelta anterior; negativo si no es válido
    if ($ms -gt 0) {
      $lap = @{ type = 'lap'; game = 'RaceRoom'; lap = $laps; ms = $ms; car = $car; track = ((Str $v 600 64) + ' ' + (Str $v 664 64)).Trim() }
      # r3e.h no aclara si los sectores vienen sueltos o acumulados desde la salida: se reconoce por cuál cuadra con el tiempo
      $a = [int]($v.ReadSingle(1088) * 1000); $b = [int]($v.ReadSingle(1092) * 1000); $c = [int]($v.ReadSingle(1096) * 1000)
      if ($a -gt 0 -and $b -gt $a -and [math]::Abs($c - $ms) -lt 50) { $lap.sectors = @($a, ($b - $a), ($ms - $b)) }
      elseif ($a -gt 0 -and $b -gt 0 -and $c -gt 0 -and [math]::Abs($a + $b + $c - $ms) -lt 50) { $lap.sectors = @($a, $b, ($ms - $a - $b)) }
      Emit $lap
    }
  }
  $lastLaps = $laps
  Start-Sleep -Milliseconds 10
}
