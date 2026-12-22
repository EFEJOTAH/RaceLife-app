# rFactor 2 y Le Mans Ultimate: leen la memoria compartida del plugin «rF2 Shared Memory Map» y escriben una línea JSON por muestra y por vuelta,
# con el mismo formato que shm.ps1. Las posiciones salen de rF2State.h (empaquetado de 4 bytes, 64 bits). Sin verificar con el juego real.
# El plugin tiene que estar activado en el juego (en rFactor 2: carpeta Plugins + CustomPluginVariables.JSON; Le Mans Ultimate lo trae integrado).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
function Open-Map($n) { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($n) } catch { $null } }
function Str($v, $o, $n) { $b = New-Object byte[] $n; [void]$v.ReadArray($o, $b, 0, $n); ([Text.Encoding]::UTF8.GetString($b) -split "`0")[0].Trim() }

$tel = $null; $sco = $null; $tv = $null; $sv = $null; $connected = $false; $lastLaps = $null; $game = 'rFactor 2'
$lastTime = $null; $base = 0.0; $prevLd = $null; $prevDist = $null; $lastSco = $null; $boardAt = 0
$sw = [Diagnostics.Stopwatch]::StartNew()
$lmu = $null; $lv = $null; $carAt = 0

while ($true) {
  if (-not $tel) { $tel = Open-Map '$rFactor2SMMP_Telemetry$'; if ($tel) { $tv = $tel.CreateViewAccessor() } }
  if (-not $sco) { $sco = Open-Map '$rFactor2SMMP_Scoring$'; if ($sco) { $sv = $sco.CreateViewAccessor() } }
  # Le Mans Ultimate trae su propia memoria («LMU_Data»), con las mismas estructuras que rF2 en otras posiciones
  # (cabecera oficial: Support\SharedMemoryInterface). Si está el plugin de rF2 no hace falta.
  if (-not ($tel -and $sco) -and -not $lmu) { $lmu = Open-Map 'LMU_Data'; if ($lmu) { $lv = $lmu.CreateViewAccessor() } }
  $native = -not ($tel -and $sco) -and $lmu -and [bool](Get-Process -Name 'Le Mans Ultimate', 'LMU')
  if (-not (($tel -and $sco) -or $native)) { if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }; Start-Sleep -Seconds 1; continue }

  if ($native) {
    $tv = $lv; $sv = $lv; $shift = 0
    $info = 1632; $veh0 = $info + 560; $tel0 = 128468
    $numTel = [int]$lv.ReadByte(128464)
  } else {
    # el bloque puede empezar con las dos palabras de versión (12 bytes de cabecera) o sin ellas (4): se distingue por dónde cae el número de coches
    $n12 = $tv.ReadInt32(12); $shift = if ($n12 -ge 1 -and $n12 -le 128) { 8 } else { 0 }
    $numTel = $tv.ReadInt32(4 + $shift)
    $info = 4 + $shift; $veh0 = $info + 548; $tel0 = 8 + $shift
  }
  $numSco = $sv.ReadInt32($info + 104)
  if ($numTel -lt 1 -or $numSco -lt 1) { Start-Sleep -Milliseconds 500; continue }

  if (-not $connected) {
    $game = if (Get-Process -Name 'Le Mans Ultimate', 'LMU' -ErrorAction SilentlyContinue) { 'Le Mans Ultimate' } else { 'rFactor 2' }
    Emit @{ type = 'status'; game = $game }; $connected = $true
  }
  if (-not $sv.ReadByte($info + 115)) { Start-Sleep -Milliseconds 200; continue } # en el monitor del box no se conduce

  # el coche del jugador en la puntuación y su pareja en la telemetría (mismo mID)
  $S = -1; $id = 0
  for ($i = 0; $i -lt $numSco; $i++) { $o = $veh0 + $i * 584; if ($sv.ReadByte($o + 196)) { $S = $o; $id = $sv.ReadInt32($o); break } }
  if ($S -lt 0) { Start-Sleep -Milliseconds 200; continue }
  # la clasificación en directo (apartado Sesión): todos los coches con su piloto, tiempos, posición y compuestos
  if ($sw.ElapsedMilliseconds -ge $boardAt) {
    $boardAt = $sw.ElapsedMilliseconds + 300
    $telOf = @{}
    for ($j = 0; $j -lt $numTel; $j++) { $o = $tel0 + $j * 1888; $telOf[$tv.ReadInt32($o)] = $o }
    $cars = New-Object Collections.Generic.List[object]
    for ($i = 0; $i -lt $numSco; $i++) {
      $o = $veh0 + $i * 584
      $cid = $sv.ReadInt32($o); $tyre = ''; $model = ''
      $t0 = $telOf[$cid]
      if ($null -ne $t0) { $f = Str $tv ($t0 + 620) 18; $b = Str $tv ($t0 + 638) 18; $tyre = if ($f -eq $b) { $f } else { "$f / $b" } }
      if ($null -ne $t0) { $model = Str $tv ($t0 + 796) 30 } # el modelo («Ferrari 499P»): de ahí sale la marca
      # gasolina (litros) y goma que queda (%, DI DD TI TD) de cada coche: el juego las da de todos
      $gas = -1; $goma = $null
      if ($null -ne $t0 -and $tv.ReadDouble($t0 + 608) -gt 0) {
        $gas = [math]::Round($tv.ReadDouble($t0 + 524), 1)
        $goma = @(0, 1, 2, 3 | ForEach-Object { [int][math]::Round($tv.ReadDouble($t0 + 848 + $_ * 260 + 152) * 100) })
      }
      $best = $sv.ReadDouble($o + 144); $lastT = $sv.ReadDouble($o + 168)
      # sectores (el juego da el 2.º sumado al 1.º) de la última vuelta y los mejores, en milisegundos; 0 = sin dato
      $a = $sv.ReadDouble($o + 152); $b2 = $sv.ReadDouble($o + 160)
      $sec = @(0, 0, 0)
      if ($a -gt 0) { $sec[0] = [long]($a * 1000) }
      if ($a -gt 0 -and $b2 -gt $a) { $sec[1] = [long](($b2 - $a) * 1000) }
      if ($b2 -gt 0 -and $lastT -gt $b2) { $sec[2] = [long](($lastT - $b2) * 1000) }
      $p1 = $sv.ReadDouble($o + 128); $p2 = $sv.ReadDouble($o + 136); $p4 = $sv.ReadSingle($o + 532) # los dos primeros sectores de la mejor vuelta (float)
      $own = @(0, 0, 0)
      if ($p1 -gt 0) { $own[0] = [long]($p1 * 1000) }
      if ($p1 -gt 0 -and $p2 -gt $p1) { $own[1] = [long](($p2 - $p1) * 1000) }
      if ($p4 -gt 0 -and $best -gt $p4) { $own[2] = [long](($best - $p4) * 1000) }
      $cars.Add(@{ gap = [math]::Round($sv.ReadDouble($o + 244), 3); gapLaps = $sv.ReadInt32($o + 252); int = [math]::Round($sv.ReadDouble($o + 232), 3); intLaps = $sv.ReadInt32($o + 240); stops = [int]$sv.ReadInt16($o + 192); sec = $sec; own = $own
          id = $cid; model = $model; place = [int]$sv.ReadByte($o + 199); name = (Str $sv ($o + 4) 32); car = (Str $sv ($o + 36) 64); cls = (Str $sv ($o + 200) 32)
          laps = [int]$sv.ReadInt16($o + 100); best = [long]($best * 1000); last = [long]($lastT * 1000); pit = [bool]$sv.ReadByte($o + 198); tyre = $tyre; fuel = $gas; wear = $goma; me = ($o -eq $S); fin = [int]$sv.ReadByte($o + 103)
          x = [math]::Round($sv.ReadDouble($o + 264), 1); z = [math]::Round($sv.ReadDouble($o + 280), 1) })
    }
    $end = $sv.ReadDouble($info + 76); $cur = $sv.ReadDouble($info + 68)
    $max = $sv.ReadInt32($info + 84) # carreras a vueltas: cuántas son
      $num = $sv.ReadInt32($info + 64) # 1-4 prácticas, 5-8 qualy, 9 warmup, 10-13 carrera
      $session = @{ race = ($num -ge 10); kind = $(if ($num -ge 10) { 'race' } elseif ($num -eq 9) { 'warmup' } elseif ($num -ge 5) { 'quali' } else { 'practice' }); laps = $(if ($max -gt 0 -and $max -lt 10000) { $max } else { 0 }); left = $(if ($end -gt 0 -and $end -lt 200000) { [math]::Max(0, [int]($end - $cur)) } else { -1 }); phase = [int]$sv.ReadByte($info + 108); air = [math]::Round($sv.ReadDouble($info + 228), 1); road = [math]::Round($sv.ReadDouble($info + 236), 1) }
    # amarilla: mSectorFlag trae 1 en el sector con amarilla y 11 con la pista limpia (visto en LMU). mFlag de mi coche: 6 = azul
    $yellow = @(110, 111, 112 | Where-Object { $sv.ReadByte($info + $_) -eq 1 }).Count
    $flag = if ($yellow) { 'yellow' } elseif ($sv.ReadByte($S + 504) -eq 6) { 'blue' } else { '' }
    Emit @{ type = 'standings'; flag = $flag; game = $game; track = (Str $sv $info 64); session = $session; cars = $cars.ToArray() }
  }
  # los demás coches, para el spotter y los huecos: cada vez que se refresca la puntuación (5 veces por segundo), mi posición y las suyas del mismo instante
  $scoAt = $sv.ReadDouble($info + 68)
  if ($scoAt -ne $lastSco) {
    $lastSco = $scoAt
    $r = New-Object Collections.Generic.List[object]
    for ($i = 0; $i -lt $numSco; $i++) {
      $o = $veh0 + $i * 584
      if ($o -eq $S) { continue }
      $r.Add($i); $r.Add([math]::Round($sv.ReadDouble($o + 264), 1)); $r.Add([math]::Round($sv.ReadDouble($o + 280), 1))
    }
    if ($r.Count) { Emit @{ type = 'rivals'; game = $game; ts = [long]($scoAt * 1000); p = @([math]::Round($sv.ReadDouble($S + 264), 2), [math]::Round($sv.ReadDouble($S + 280), 2)); r = $r.ToArray() } }
  }
  $T = -1
  for ($j = 0; $j -lt $numTel; $j++) { $o = $tel0 + $j * 1888; if ($tv.ReadInt32($o) -eq $id) { $T = $o; break } }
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
          steer = $tv.ReadDouble($T + 404); gear = $tv.ReadInt32($T + 352); fuel = $tv.ReadDouble($T + 524); tank = $tv.ReadDouble($T + 608); rpm = [int]$tv.ReadDouble($T + 356) }

  # ruedas, frenos y combustible, para el apartado Sesión y la radio: dos veces por segundo. Orden: DI, DD, TI, TD
  if ($sw.ElapsedMilliseconds -ge $carAt) {
    $carAt = $sw.ElapsedMilliseconds + 500
    $press = @(); $wear = @(); $core = @(); $brakes = @(); $inner = @(); $middle = @(); $outer = @(); $deep = @(); $flat = @()
    for ($k = 0; $k -lt 4; $k++) {
      $w = $T + 848 + $k * 260
      $press += [math]::Round($tv.ReadDouble($w + 120) * 0.145038, 1) # kPa a psi
      $wear += [math]::Round($tv.ReadDouble($w + 152) * 100, 1)      # 100 = nueva
      $core += [math]::Round($tv.ReadDouble($w + 204) - 273.15, 1)    # vienen en kelvin
      $brakes += [math]::Round($tv.ReadDouble($w + 24), 0)
      $l = [math]::Round($tv.ReadDouble($w + 128) - 273.15, 1); $r = [math]::Round($tv.ReadDouble($w + 144) - 273.15, 1)
      $middle += [math]::Round($tv.ReadDouble($w + 136) - 273.15, 1)
      if ($k % 2 -eq 0) { $outer += $l; $inner += $r } else { $outer += $r; $inner += $l }
      # goma por debajo de la superficie (media de las tres zonas) y pinchazo (1) o rueda arrancada (2)
      $deep += [math]::Round(($tv.ReadDouble($w + 212) + $tv.ReadDouble($w + 220) + $tv.ReadDouble($w + 228)) / 3 - 273.15, 1)
      $flat += if ($tv.ReadByte($w + 178)) { 2 } elseif ($tv.ReadByte($w + 177)) { 1 } else { 0 }
    }
    Emit @{ type = 'car'; game = $game; car = $car; track = (Str $sv $info 64); compound = (Str $tv ($T + 620) 18); fuel = $tv.ReadDouble($T + 524); rpm = [int]$tv.ReadDouble($T + 356)
      press = $press; wear = $wear; core = $core; brakes = $brakes; inner = $inner; middle = $middle; outer = $outer; deep = $deep; flat = $flat; damage = @(0, 0, 0, 0, 0)
      air = $sv.ReadDouble($info + 228); road = $sv.ReadDouble($info + 236); bias = 0 }
  }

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
