# Automobilista 2: memoria compartida «$pcars2$» (formato de Project CARS 2). En el juego: Options > System > Shared Memory = «Project CARS 2».
# Escribe una línea JSON por muestra, parrilla y vuelta, con el mismo formato que shm.ps1. Posiciones comprobadas con el SharedMemory.h (versión 14) que trae el juego; sin probar con el juego en marcha.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
function Str($o) { $b = New-Object byte[] 64; [void]$v.ReadArray($o, $b, 0, 64); ([Text.Encoding]::UTF8.GetString($b) -split "`0")[0].Trim() }

$map = $null; $v = $null; $connected = $false; $lastLaps = $null; $base = 0.0; $prevLd = $null; $rivalAt = 0; $boardAt = 0; $scanAt = 0; $carAt = 0; $running = $false
$sw = [Diagnostics.Stopwatch]::StartNew()
$held = @{} # último tiempo de cada sector por piloto: el juego los borra al empezar la vuelta

while ($true) {
  if (-not $map) { try { $map = [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting('$pcars2$'); $v = $map.CreateViewAccessor() } catch { $map = $null } }
  # la memoria la puede crear también Project CARS 2: solo cuenta con AMS2 abierto
  if ($sw.ElapsedMilliseconds -ge $scanAt) { $running = [bool](Get-Process -Name 'AMS2', 'AMS2AVX'); $scanAt = $sw.ElapsedMilliseconds + 2000 }
  if (-not ($map -and $running)) {
    if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }
    if ($map -and -not $running) { $v.Dispose(); $map.Dispose(); $map = $null }
    Start-Sleep -Seconds 1; continue
  }
  if (-not $connected) { Emit @{ type = 'status'; game = 'Automobilista 2' }; $connected = $true }
  if ($v.ReadUInt32(8) -ne 2) { Start-Sleep -Milliseconds 200; continue } # solo conduciendo: ni menús, ni pausa, ni repetición

  $me = $v.ReadInt32(20); $count = $v.ReadInt32(24)
  if ($me -lt 0 -or $me -ge 64 -or $count -lt 1) { Start-Sleep -Milliseconds 200; continue }
  $P = 28 + $me * 100 # ficha del piloto: activo, nombre, posición (68), distancia en la vuelta (80), vueltas (88)
  $x = $v.ReadSingle($P + 68); $z = $v.ReadSingle($P + 76)
  $ld = $v.ReadSingle($P + 80); $laps = [int]$v.ReadUInt32($P + 88)
  $len = $v.ReadSingle(6704)

  # la distancia en la vuelta vuelve a cero en la meta: se suma el largo del circuito para que la de la sesión siga creciendo
  if ($null -ne $lastLaps -and $laps -lt $lastLaps) { $base = 0.0; $prevLd = $null; $lastLaps = $null; $held = @{} } # sesión nueva
  if ($null -ne $prevLd -and $len -gt 0 -and $ld -lt $prevLd - $len / 2) { $base += $len }
  $prevLd = $ld
  $mps = $v.ReadSingle(6848)

  Emit @{ type = 'sample'; game = 'Automobilista 2'; ts = $sw.ElapsedMilliseconds; dist = $base + $ld; x = $x; z = $z; kmh = $mps * 3.6
          gas = $v.ReadSingle(6428); brake = $v.ReadSingle(6432); steer = $v.ReadSingle(6436); gear = $v.ReadInt32(6876)
          fuel = $v.ReadSingle(6840) * $v.ReadSingle(6844); tank = $v.ReadSingle(6844); rpm = [int]$v.ReadSingle(6852) }

  if ($sw.ElapsedMilliseconds -ge $carAt) {
    $carAt = $sw.ElapsedMilliseconds + 500
    $q = { param($o) ,@(for ($k = 0; $k -lt 4; $k++) { [math]::Round($v.ReadSingle($o + 4 * $k), 2) }) }
    # el juego da cada banda por izquierda, centro y derecha: en las ruedas izquierdas (0 y 2) la de dentro es la derecha
    $left = & $q 20584; $right = & $q 20616
    Emit @{ type = 'car'; game = 'Automobilista 2'; car = (Str 6444); track = ("$(Str 6576) $(Str 6640)").Trim(); compound = (Str 19388)
      fuel = $v.ReadSingle(6840) * $v.ReadSingle(6844); rpm = [int]$v.ReadSingle(6852); core = (& $q 7072)
      wear = @(& $q 7136 | ForEach-Object { $_ } | ForEach-Object { [math]::Round((1 - $_) * 100, 1) }) # el juego da 0 = nueva
      press = (& $q 7372); brakes = (& $q 7184); inner = @($right[0], $left[1], $right[2], $left[3]); middle = (& $q 20600); outer = @($left[0], $right[1], $left[2], $right[3])
      damage = @() # no dice por dónde está el golpe: mejor «sin datos» que «sin daños»
      air = $v.ReadSingle(7292); road = $v.ReadSingle(7296); bias = [math]::Max(0.0, $v.ReadSingle(19380)) }
  }

  if ($sw.ElapsedMilliseconds -ge $rivalAt) {
    $rivalAt = $sw.ElapsedMilliseconds + 100
    $r = New-Object Collections.Generic.List[object]
    for ($i = 0; $i -lt [math]::Min($count, 64); $i++) {
      $o = 28 + $i * 100
      if ($i -eq $me -or -not $v.ReadByte($o)) { continue }
      $r.Add($i); $r.Add([math]::Round($v.ReadSingle($o + 68), 1)); $r.Add([math]::Round($v.ReadSingle($o + 76), 1))
    }
    if ($r.Count) { Emit @{ type = 'rivals'; game = 'Automobilista 2'; ts = $sw.ElapsedMilliseconds; p = @([math]::Round($x, 2), [math]::Round($z, 2)); r = $r.ToArray() } }
  }

  # la clasificación en directo (apartado Sesión). El juego solo dice el compuesto de tu coche, no el de los rivales
  if ($sw.ElapsedMilliseconds -ge $boardAt) {
    $boardAt = $sw.ElapsedMilliseconds + 300
    $cars = New-Object Collections.Generic.List[object]
    # sesión (1 prácticas, 3 qualy, 4 formación, 5 carrera) y cómo acabé (3 en meta, 4 descalificado, 5 y 6 abandono)
    $session = $v.ReadUInt32(12); $state = $v.ReadUInt32(16)
    $kind = if ($session -eq 3) { 'quali' } elseif ($session -eq 4 -or $session -eq 5) { 'race' } else { '' }
    $fin = if ($state -eq 3) { 1 } elseif ($state -eq 4) { 3 } elseif ($state -ge 5) { 2 } else { 0 }
    for ($i = 0; $i -lt [math]::Min($count, 64); $i++) {
      $o = 28 + $i * 100
      if (-not $v.ReadByte($o)) { continue }
      $tyre = if ($i -eq $me) { Str 19388 } else { '' }
      $sec = @(); $own = @()
      for ($k = 0; $k -lt 3; $k++) {
        $t = $v.ReadSingle(7408 + $k * 256 + $i * 4); if ($t -gt 0) { $held["$i-$k"] = [int]($t * 1000) }
        $sec += [int]$held["$i-$k"]; $own += [math]::Max(0, [int]($v.ReadSingle(8176 + $k * 256 + $i * 4) * 1000))
      }
      $cars.Add(@{ id = $i; place = [int]$v.ReadUInt32($o + 84); name = (Str ($o + 1)); car = (Str (11056 + $i * 64)); cls = (Str (15152 + $i * 64))
          laps = [int]$v.ReadUInt32($o + 88); best = [long]($v.ReadSingle(8944 + $i * 4) * 1000); last = [long]($v.ReadSingle(9200 + $i * 4) * 1000)
          pit = ($v.ReadUInt32(9776 + $i * 4) -ne 0); sec = $sec; own = $own; tyre = $tyre; me = ($i -eq $me); fin = $(if ($i -eq $me) { $fin } else { 0 }); x = [math]::Round($v.ReadSingle($o + 68), 1); z = [math]::Round($v.ReadSingle($o + 76), 1) })
    }
    # mHighestFlagColour: 1 verde, 2 azul, 3 coche lento, 4 última vuelta, 5 roja, 6 y 7 amarilla, 9 avería, 10 negra, 11 a cuadros
    $flag = [string](@{ 1 = 'green'; 2 = 'blue'; 3 = 'white'; 4 = 'last'; 5 = 'red'; 6 = 'yellow'; 7 = 'yellow'; 9 = 'repair'; 10 = 'black'; 11 = 'chequered' })[[int]$v.ReadUInt32(6800)]
    # por tiempo (mSessionDuration en minutos) quedan milisegundos; a vueltas, mLapsInEvent
    $timed = $v.ReadSingle(20576) -gt 0; $ms = $v.ReadSingle(6740)
    $info = @{ race = ($kind -eq 'race'); kind = $(if ($kind) { $kind } else { 'practice' }); laps = $(if ($timed) { 0 } else { [int]$v.ReadUInt32(6572) })
      left = $(if ($timed -and $ms -ge 0) { [int]($ms / 1000) } else { -1 }); phase = $(if ($session -eq 4) { 3 } else { 5 }); air = [math]::Round($v.ReadSingle(7292), 1); road = [math]::Round($v.ReadSingle(7296), 1) }
    Emit @{ type = 'standings'; flag = $flag; game = 'Automobilista 2'; kind = $kind; session = $info; track = ("$(Str 6576) $(Str 6640)").Trim(); cars = $cars.ToArray() }
  }

  if ($null -ne $lastLaps -and $laps -gt $lastLaps) {
    $ms = [int]($v.ReadSingle(6720) * 1000) # última vuelta, en segundos; -1 si no vale
    $track = ("$(Str 6576) $(Str 6640)").Trim()
    if ($ms -gt 0) {
      $lapMsg = @{ type = 'lap'; game = 'Automobilista 2'; lap = $laps; ms = $ms; car = (Str 6444); track = $track }
      $s1 = [int]$held["$me-0"]; $s2 = [int]$held["$me-1"]
      if ($s1 -gt 0 -and $s2 -gt 0 -and $ms -gt $s1 + $s2) { $lapMsg.sectors = @($s1, $s2, ($ms - $s1 - $s2)) }
      Emit $lapMsg
    }
  }
  $lastLaps = $laps
  Start-Sleep -Milliseconds 10
}
