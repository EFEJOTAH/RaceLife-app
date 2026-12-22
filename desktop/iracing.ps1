# iRacing: lee su memoria compartida (irsdk) y escribe una línea JSON por muestra y por vuelta completada, con el mismo formato que shm.ps1.
# Las variables se buscan por nombre en el directorio que trae iRacing, no por posiciones fijas. Sin verificar con el juego real.
# También manda la tabla en directo (`standings`) y las ruedas y la gasolina (`car`), como rf2.ps1. Prueba sin el juego: fake-iracing.py.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
$sw = [Diagnostics.Stopwatch]::StartNew()
$latin1 = [Text.Encoding]::GetEncoding(28591)

# la prueba usa otra memoria: si no, la app abierta leería sus datos falsos y los guardaría como tuyos
$mapName = if ($env:RACELIFE_IRSDK) { $env:RACELIFE_IRSDK } else { 'Local\IRSDKMemMapFileName' }
function Open-IR { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($mapName) } catch { $null } }
# una variable con un valor por coche (CarIdx…)
function Get-Arr($name, [type]$t) {
  $d = $vars[$name]; $n = if ($d) { $d.count } else { 64 }
  $a = [Array]::CreateInstance($t, $n)
  if ($d) { [void]$v.ReadArray($best + $d.offset, $a, 0, $n) }
  , $a
}
function Field($blk, $name) { if ($blk -match "(?m)^\s*$($name):[ \t]*`"?([^`"\r\n]*)") { $Matches[1].Trim() } else { '' } }
function Ms($s) { if ($s -gt 0) { [long]($s * 1000) } else { 0 } }
function Read-Name($v, $pos) { $b = New-Object byte[] 32; [void]$v.ReadArray($pos, $b, 0, 32); ([Text.Encoding]::ASCII.GetString($b) -split "`0")[0] }
# valor de una variable en el búfer elegido ($best)
function Get-Var($name) {
  $d = $vars[$name]; if (-not $d) { return $null }
  $pos = $best + $d.offset
  switch ($d.type) { 1 { return [bool]$v.ReadByte($pos) } 2 { return $v.ReadInt32($pos) } 3 { return $v.ReadInt32($pos) } 4 { return $v.ReadSingle($pos) } 5 { return $v.ReadDouble($pos) } }
}

$map = $null; $v = $null; $vars = @{}; $car = ''; $track = ''; $trackLen = 0.0; $connected = $false
$info = $null; $infoAt = 0; $seen = -1; $lastLaps = $null; $pending = $null; $prevLast = 0.0; $base = 0.0; $prevLd = $null
$drivers = @{}; $sessions = @{}; $tyres = @{}; $tank = 0.0; $boardAt = 0; $carAt = 0; $atFlag = $null; $flagNum = -1; $x = 0.0; $z = 0.0; $prevTime = $null

while ($true) {
  if (-not $map) { $map = Open-IR; if ($map) { $v = $map.CreateViewAccessor() } }
  if (-not $map) { if ($connected) { Emit @{ type = 'status'; game = $null }; $connected = $false }; Start-Sleep -Seconds 1; continue }

  $status = $v.ReadInt32(4)
  if ($status -ne 1) { $vars = @{}; $info = $null; $infoAt = 0; $lastLaps = $null; $pending = $null; $drivers = @{}; $atFlag = $null; Start-Sleep -Milliseconds 500; continue }
  if (-not $connected) { Emit @{ type = 'status'; game = 'iRacing' }; $connected = $true }

  # directorio de variables (se lee una vez)
  if ($vars.Count -eq 0) {
    $n = $v.ReadInt32(24); $off = $v.ReadInt32(28)
    for ($i = 0; $i -lt $n; $i++) { $p = $off + $i * 144; $vars[(Read-Name $v ($p + 16))] = @{ type = $v.ReadInt32($p); offset = $v.ReadInt32($p + 4); count = $v.ReadInt32($p + 8) } }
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
    $drivers = @{}
    foreach ($blk in (($yaml -split '(?m)^\s*- CarIdx:[ \t]*') | Select-Object -Skip 1)) {
      if ($blk -notmatch '^(\d+)') { continue }
      $i = [int]$Matches[1]
      if ((Field $blk 'CarIsPaceCar') -eq '1' -or (Field $blk 'IsSpectator') -eq '1') { continue }
      $drivers[$i] = @{ name = (Field $blk 'UserName'); car = (Field $blk 'CarScreenName'); num = (Field $blk 'CarNumber'); cls = (Field $blk 'CarClassShortName') }
    }
    $sessions = @{}
    foreach ($blk in (($yaml -split '(?m)^\s*- SessionNum:[ \t]*') | Select-Object -Skip 1)) {
      if ($blk -notmatch '^(\d+)') { continue }
      $i = [int]$Matches[1]; $type = Field $blk 'SessionType'; $n = Field $blk 'SessionLaps'
      $sessions[$i] = @{ kind = $(if ($type -match 'Race') { 'race' } elseif ($type -match 'Qual') { 'quali' } elseif ($type -match 'Warm') { 'warmup' } else { 'practice' }); laps = $(if ($n -match '^\d+$') { [int]$n } else { 0 }) }
    }
    $tyres = @{}
    foreach ($m in [regex]::Matches($yaml, 'TireIndex:\s*(\d+)\s*TireCompoundType:\s*"?([^"\r\n]+)')) { $tyres[[int]$m.Groups[1].Value] = $m.Groups[2].Value.Trim() }
    $tank = 0.0
    if ((Field $yaml 'DriverCarFuelMaxLtr') -ne '') { $tank = [double](Field $yaml 'DriverCarFuelMaxLtr') * [double]('0' + (Field $yaml 'DriverCarMaxFuelPct')) }
  }

  # el búfer de datos más reciente; si es el mismo que la vez anterior, no hay nada nuevo (iRacing escribe 60 por segundo)
  $best = 0; $bestTick = -1
  for ($i = 0; $i -lt $v.ReadInt32(32); $i++) { $t = $v.ReadInt32(48 + $i * 16); if ($t -gt $bestTick) { $bestTick = $t; $best = $v.ReadInt32(48 + $i * 16 + 4) } }
  if ($bestTick -eq $seen) { Start-Sleep -Milliseconds 5; continue }
  $seen = $bestTick

  # la tabla en directo, tres veces por segundo (también desde el garaje; en una repetición no, falsearía los resultados)
  if ($sw.ElapsedMilliseconds -ge $boardAt -and $drivers.Count -and -not (Get-Var 'IsReplayPlaying')) {
    $boardAt = $sw.ElapsedMilliseconds + 300
    $num = [int](Get-Var 'SessionNum'); $ses = $sessions[$num]; $race = $ses.kind -eq 'race'
    $state = [int](Get-Var 'SessionState'); $flags = [int](Get-Var 'SessionFlags'); $my = [int](Get-Var 'PlayerCarIdx')
    $pos = Get-Arr 'CarIdxPosition' ([int]); $lc = Get-Arr 'CarIdxLapCompleted' ([int]); $pct = Get-Arr 'CarIdxLapDistPct' ([single])
    $bestT = Get-Arr 'CarIdxBestLapTime' ([single]); $lastT = Get-Arr 'CarIdxLastLapTime' ([single]); $f2 = Get-Arr 'CarIdxF2Time' ([single])
    $pit = Get-Arr 'CarIdxOnPitRoad' ([bool]); $surface = Get-Arr 'CarIdxTrackSurface' ([int]); $comp = Get-Arr 'CarIdxTireCompound' ([int])
    # quién ha visto ya la bandera: el que suma una vuelta después de que caiga
    if ($state -lt 5) { $atFlag = $lc; $flagNum = $num }
    $flagged = $state -ge 5 -and $null -ne $atFlag -and $flagNum -eq $num
    $order = foreach ($i in $drivers.Keys) {
      if ($pos[$i] -le 0 -and $lc[$i] -lt 0 -and $surface[$i] -lt 0) { continue } # inscrito pero sin salir a pista
      @{ i = $i; pos = $pos[$i]; run = $lc[$i] + [math]::Max(0.0, [double]$pct[$i]) }
    }
    $order = @($order | Sort-Object @{ e = { if ($_.pos -gt 0) { $_.pos } else { 1000 } } }, @{ e = { $_.run }; Descending = $true })
    $cars = New-Object Collections.Generic.List[object]
    for ($k = 0; $k -lt $order.Count; $k++) {
      $i = $order[$k].i; $d = $drivers[$i]
      # iRacing da el nombre real de la cuenta: el mío no sale del lector
      $c = @{ id = $i; place = $k + 1; name = $(if ($i -eq $my) { 'RaceLife' } else { $d.name }); car = "$($d.car) #$($d.num)"; model = $d.car; cls = $d.cls
              laps = [math]::Max(0, $lc[$i]); best = (Ms $bestT[$i]); last = (Ms $lastT[$i]); pit = $pit[$i]; tyre = [string]$tyres[$comp[$i]]; me = ($i -eq $my); x = 0; z = 0
              fin = [int]($flagged -and $lc[$i] -gt $atFlag[$i]) }
      if ($race) {
        $a = $order[[math]::Max(0, $k - 1)]
        $c.gap = [math]::Round([math]::Max(0.0, $f2[$i] - $f2[$order[0].i]), 3); $c.gapLaps = [int][math]::Floor([math]::Max(0.0, $order[0].run - $order[$k].run))
        $c.int = [math]::Round([math]::Max(0.0, $f2[$i] - $f2[$a.i]), 3); $c.intLaps = [int][math]::Floor([math]::Max(0.0, $a.run - $order[$k].run))
      }
      $cars.Add($c)
    }
    $left = Get-Var 'SessionTimeRemain'
    $mine = $flagged -and $lc[$my] -gt $atFlag[$my]
    $phase = if ($state -ge 6 -or $mine) { 8 } elseif ($flags -band 0x10) { 7 } elseif ($flags -band 0xC000) { 6 } elseif ($state -ge 4) { 5 } elseif ($state -eq 3) { 3 } else { [int]($state -eq 2) }
    $session = @{ race = $race; kind = [string]$ses.kind; laps = [int]$ses.laps; left = $(if ($left -ge 0 -and $left -lt 200000) { [int]$left } else { -1 }); phase = $phase
                  air = [math]::Round((Get-Var 'AirTemp'), 1); road = [math]::Round((Get-Var 'TrackTempCrew'), 1) }
    # las mías de SessionFlags: negra, avería, amarilla de sector (0x8 y 0x100), azul y última vuelta
    $flag = if ($flags -band 0x10000) { 'black' } elseif ($flags -band 0x100000) { 'repair' } elseif ($flags -band 0x108) { 'yellow' } elseif ($flags -band 0x20) { 'blue' } elseif ($flags -band 0x2) { 'last' } else { '' }
    if ($cars.Count) { Emit @{ type = 'standings'; flag = $flag; game = 'iRacing'; track = $track; session = $session; cars = $cars.ToArray() } }
  }

  # ruedas y gasolina, dos veces por segundo. Orden: DI, DD, TI, TD. iRacing solo refresca temperaturas y desgaste al parar en box.
  if ($sw.ElapsedMilliseconds -ge $carAt -and (Get-Var 'IsOnTrack') -and -not (Get-Var 'IsReplayPlaying')) {
    $carAt = $sw.ElapsedMilliseconds + 500
    $press = @(); $wear = @(); $inner = @(); $middle = @(); $outer = @(); $k = 0
    foreach ($w in 'LF', 'RF', 'LR', 'RR') {
      $press += [math]::Round((Get-Var "$($w)coldPressure") * 0.145038, 1) # kPa a psi
      $l = [math]::Round((Get-Var "$($w)tempCL"), 1); $r = [math]::Round((Get-Var "$($w)tempCR"), 1)
      $middle += [math]::Round((Get-Var "$($w)tempCM"), 1)
      if ($k % 2 -eq 0) { $outer += $l; $inner += $r } else { $outer += $r; $inner += $l }
      if ($vars["$($w)wearM"]) { $wear += [math]::Round(((Get-Var "$($w)wearL") + (Get-Var "$($w)wearM") + (Get-Var "$($w)wearR")) / 3 * 100, 1) } # 100 = nueva
      $k++
    }
    $my = [int](Get-Var 'PlayerCarIdx')
    Emit @{ type = 'car'; game = 'iRacing'; car = $car; track = $track; compound = [string]$tyres[[int](Get-Arr 'CarIdxTireCompound' ([int]))[$my]]; fuel = (Get-Var 'FuelLevel'); tank = [math]::Round($tank, 1); rpm = [int](Get-Var 'RPM')
      press = $press; wear = $wear; core = $middle; brakes = @(0, 0, 0, 0); inner = $inner; middle = $middle; outer = $outer; damage = @(0, 0, 0, 0, 0)
      air = (Get-Var 'AirTemp'); road = (Get-Var 'TrackTempCrew'); bias = [double](Get-Var 'dcBrakeBias') }
  }

  $laps = Get-Var 'LapCompleted'
  $ld = Get-Var 'LapDist'
  if ((Get-Var 'IsOnTrack') -and -not (Get-Var 'IsReplayPlaying') -and $null -ne $laps -and $null -ne $ld -and $ld -ge 0) {
    $time = [long]((Get-Var 'SessionTime') * 1000)
    # la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba. No depende del contador
    # de vueltas del juego, que no siempre cambia a la vez que la distancia
    $half = if ($trackLen -gt 0) { $trackLen / 2 } else { 500 }
    if ($null -ne $prevLd) { if ($ld -lt $prevLd - $half) { $base += $prevLd; $x = 0.0; $z = 0.0 } elseif ($ld -gt $prevLd + $half) { $base -= $ld } }
    $prevLd = $ld
    # iRacing no da latitud y longitud en directo: la posición sale de la velocidad y el rumbo, y vuelve a cero en cada paso por meta
    $dt = if ($null -ne $prevTime) { ($time - $prevTime) / 1000 } else { 0 }
    $prevTime = $time
    if ($dt -gt 0 -and $dt -lt 0.5) {
      $yaw = Get-Var 'Yaw'; $vx = Get-Var 'VelocityX'; $vy = Get-Var 'VelocityY'
      $x += ($vx * [math]::Cos($yaw) - $vy * [math]::Sin($yaw)) * $dt
      $z += ($vx * [math]::Sin($yaw) + $vy * [math]::Cos($yaw)) * $dt
    }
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
