# Lee la memoria compartida de Windows de AC, ACC y AC Rally (acpmf_*): una línea JSON por muestra (velocidad, distancia, posición)
# y por vuelta (o tramo, en Rally) completada. Los desplazamientos de Rally están comprobados con el juego real; los de AC y ACC salen
# de su documentación, sin verificar con el juego.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # la app lee UTF-8: con la página de códigos de la consola, «ä» llegaba como «�»
Add-Type -AssemblyName System.Core

function Open-Map($name) { try { [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($name) } catch { $null } }
# cada mapa se abre una sola vez por juego: abrirlo en cada lectura limitaba las muestras por segundo
$maps = @{}
function Get-View($name) {
  if (-not $maps[$name]) { $m = Open-Map $name; if ($m) { $maps[$name] = @($m, $m.CreateViewAccessor()) } }
  if ($maps[$name]) { return $maps[$name][1] }
}
function Close-Maps { foreach ($m in $maps.Values) { $m[1].Dispose(); $m[0].Dispose() }; $maps.Clear() }
function Get-Game {
  $n = (Get-Process).ProcessName
  if ($n -match '(?i)^AC2-Win64') { return 'Assetto Corsa Competizione' }
  if ($n -match '(?i)^acr$|assetto.*rally') { return 'Assetto Corsa Rally' }
  if ($n -match '(?i)assetto.*evo|^acevo') { return 'Assetto Corsa EVO' }
  if ($n -match '(?i)^acs(_x86)?$') { return 'Assetto Corsa' }
  # el resto de juegos se anuncian aquí; sus datos llegan por UDP (BeamNG) o por sus propios lectores
  if ($n -match '(?i)^BeamNG\.drive') { return 'BeamNG.drive' }
  if ($n -match '(?i)^iRacingSim') { return 'iRacing' }
  if ($n -match '(?i)^RRRE') { return 'RaceRoom' }
  if ($n -match '(?i)^AMS2(AVX)?$') { return 'Automobilista 2' }
  if ($n -match '(?i)^Le Mans Ultimate|^LMU$') { return 'Le Mans Ultimate' }
  if ($n -match '(?i)^rFactor2') { return 'rFactor 2' }
  return $null
}
# El juego puede estar escribiendo mientras leemos y saldría medio dato viejo y medio nuevo: la física vale cuando dos lecturas seguidas coinciden.
# Si tras 4 intentos no coinciden, se usa la última.
$phys = New-Object byte[] 32; $physCheck = New-Object byte[] 32
function Read-Physics($view) {
  for ($t = 0; $t -lt 4; $t++) {
    [void]$view.ReadArray(0, $phys, 0, 32); [void]$view.ReadArray(0, $physCheck, 0, 32)
    if ([BitConverter]::ToString($phys) -ceq [BitConverter]::ToString($physCheck)) { break }
  }
  # temperatura media del núcleo de los cuatro neumáticos, en grados
  $tyre = ($view.ReadSingle(152) + $view.ReadSingle(156) + $view.ReadSingle(160) + $view.ReadSingle(164)) / 4
  # la física que explica un trompo, un bloqueo o un golpe: giro de las 4 ruedas, ángulo entre hacia dónde mira el coche y hacia dónde va, y daños
  $w = @(for ($i = 0; $i -lt 4; $i++) { [math]::Round($view.ReadSingle(104 + 4 * $i), 1) })
  $beta = 0.0
  $vx = $view.ReadSingle(32); $vz = $view.ReadSingle(40)
  if ([math]::Abs($vx) + [math]::Abs($vz) -gt 1) {
    $beta = ($view.ReadSingle(208) + [math]::Atan2($vx, $vz)) * 180 / [math]::PI
    if ($beta -gt 180) { $beta -= 360 } elseif ($beta -lt -180) { $beta += 360 }
  }
  $dmg = @(for ($i = 0; $i -lt 5; $i++) { [math]::Round($view.ReadSingle(224 + 4 * $i), 1) })
  @{ w = $w; beta = [math]::Round($beta, 1); dmg = $dmg; tyre = $tyre; gas = [BitConverter]::ToSingle($phys, 4); brake = [BitConverter]::ToSingle($phys, 8); fuel = [BitConverter]::ToSingle($phys, 12); gear = [BitConverter]::ToInt32($phys, 16) - 1; rpm = [BitConverter]::ToInt32($phys, 20); steer = [BitConverter]::ToSingle($phys, 24); kmh = [BitConverter]::ToSingle($phys, 28) }
}
# Ruedas, frenos, temperaturas y daños, para que la radio pueda contestar: dos veces por segundo bastan.
$carAt = 0
function Emit-Car($view, $game) {
  if ($sw.ElapsedMilliseconds -lt $script:carAt) { return }
  $script:carAt = $sw.ElapsedMilliseconds + 500
  $f = { param($o, $n) ,@(for ($i = 0; $i -lt $n; $i++) { $x = $view.ReadSingle($o + 4 * $i); if ([single]::IsNaN($x) -or [single]::IsInfinity($x)) { 0 } else { [math]::Round($x, 2) } }) }
  $who = $null; $where = $null; $comp = $null
  if ($game -eq 'Assetto Corsa EVO') {
    $g = Get-View 'acevo_pmf_graphics'; $s = Get-View 'acevo_pmf_static'
    $txt = { param($v, $o) $b = New-Object byte[] 33; [void]$v.ReadArray($o, $b, 0, 33); ([Text.Encoding]::UTF8.GetString($b) -split "`0")[0].Trim() }
    if ($g) {
      $who = & $txt $g 3086
      # compuesto de cada rueda: un texto cada 256 bytes desde el 256 (delantera izquierda, delantera derecha, trasera izquierda, trasera derecha)
      $fr = & $txt $g 256; $re = & $txt $g 768
      if ($fr -and $re) { $comp = if ($fr -eq $re) { $fr } else { "delante $fr, detrás $re" } }
    }
    if ($s) { $where = ("$(& $txt $s 136) $(& $txt $s 169)").Trim() }
  } else {
    $s = Get-View 'acpmf_static'
    if ($s) { $who = Read-Text $s 68; $where = Read-Text $s 134 }
    $gg = Get-View 'acpmf_graphics'
    if ($gg) { $comp = Read-Text $gg 176 66 }
    # la bandera que me enseñan: AC en el byte 268; ACC en el 1224, más sus banderas de pista (roja, a cuadros, amarilla...). Rally no la documenta
    $flag = ''
    $names = @{ 1 = 'blue'; 2 = 'yellow'; 3 = 'black'; 4 = 'white'; 5 = 'chequered'; 7 = 'green'; 8 = 'repair' }
    if ($gg -and $game -eq 'Assetto Corsa') { $flag = [string]$names[$gg.ReadInt32(268)] }
    if ($gg -and $game -eq 'Assetto Corsa Competizione') {
      $flag = if ($gg.ReadInt32(1528) -eq 1) { 'red' } elseif ($gg.ReadInt32(1524) -eq 1) { 'chequered' } elseif ($names[$gg.ReadInt32(1224)]) { $names[$gg.ReadInt32(1224)] }
              elseif ($gg.ReadInt32(1500) -eq 1) { 'yellow' } elseif ($gg.ReadInt32(1516) -eq 1) { 'white' } elseif ($gg.ReadInt32(1520) -eq 1) { 'green' } else { '' }
    }
  }
  Emit @{ type = 'car'; game = $game; flag = $flag; car = $who; track = $where; compound = $comp; fuel = (& $f 12 1)[0]; rpm = $view.ReadInt32(20); press = (& $f 88 4); wear = (& $f 120 4); core = (& $f 152 4); damage = (& $f 224 5); air = (& $f 288 1)[0]; road = (& $f 292 1)[0]; brakes = (& $f 348 4); inner = (& $f 368 4); middle = (& $f 384 4); outer = (& $f 400 4); bias = (& $f 564 1)[0] }
}
# Los demás coches de la pista como casilla, x, z, seguidos (dos veces por segundo): con ellos la app calcula los huecos y su tendencia.
$rivalAt = 0
function Emit-Rivals($view, $game, $base, $me) {
  if ($sw.ElapsedMilliseconds -lt $script:rivalAt) { return }
  $script:rivalAt = $sw.ElapsedMilliseconds + 100 # el spotter necesita la parrilla a 10 Hz
  $r = New-Object Collections.Generic.List[object]
  for ($i = 0; $i -lt 60; $i++) {
    if ($i -eq $me) { continue }
    $x = $view.ReadSingle($base + $i * 12); $z = $view.ReadSingle($base + $i * 12 + 8)
    if ([single]::IsNaN($x) -or [single]::IsNaN($z) -or ($x -eq 0 -and $z -eq 0)) { continue }
    $r.Add($i); $r.Add([math]::Round($x, 1)); $r.Add([math]::Round($z, 1))
  }
  $px = $view.ReadSingle($base + $me * 12); $pz = $view.ReadSingle($base + $me * 12 + 8)
  if ($r.Count -and -not [single]::IsNaN($px) -and -not [single]::IsNaN($pz)) { Emit @{ type = 'rivals'; game = $game; ts = $sw.ElapsedMilliseconds; p = @([math]::Round($px, 2), [math]::Round($pz, 2)); r = $r.ToArray() } }
}
function Read-Text($view, $offset, $bytes = 66) {
  $b = New-Object byte[] $bytes
  [void]$view.ReadArray($offset, $b, 0, $bytes)
  ([Text.Encoding]::Unicode.GetString($b) -split "`0")[0].Trim()
}
# «01:00.878» o «1:02:03.456» -> milisegundos
function Parse-Time($t) {
  if ($t -match '^(?:(\d+):)?(\d+):(\d+)\.(\d+)$') { return [int](([int]$Matches[1] * 3600 + [int]$Matches[2] * 60 + [int]$Matches[3]) * 1000 + [int]($Matches[4].PadRight(3, '0').Substring(0, 3))) }
  return 0
}
function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }

$sw = [Diagnostics.Stopwatch]::StartNew() # reloj propio: da el tiempo entre muestras con precisión
$last = $null; $lastGame = $null; $lastStr = $null; $stages = 0
$evoLaps = $null; $evoPrev = $null; $evoDist = 0.0
$scanAt = 0; $me = 0; $frozenAt = $null; $frozenSent = $false; $prevCur = 0; $finished = $false; $pendingMs = 0; $pendingAt = $null; $car = $null; $track = $null
while ($true) {
  # qué juego está abierto se mira una vez por segundo; las muestras, tan seguido como deja Windows (de 30 a 60 por segundo)
  if ($sw.ElapsedMilliseconds -ge $scanAt) { $game = Get-Game; $scanAt = $sw.ElapsedMilliseconds + 1000 }
  if ($game -ne $lastGame) {
    # Se cerró Rally a mitad de tramo: ese intento también cuenta
    if ($lastGame -eq 'Assetto Corsa Rally' -and $prevCur -gt 5000 -and -not $finished) { Emit @{ type = 'stageEnd'; game = $lastGame; ms = $prevCur; car = $car; track = $track } }
    Emit @{ type = 'status'; game = $game }; $lastGame = $game; $last = $null; $lastStr = $null; $stages = 0; $frozenAt = $null; $frozenSent = $false; $prevCur = 0; $finished = $false; $pendingMs = 0
    $evoLaps = $null; $evoPrev = $null; $evoDist = 0.0
    Close-Maps; $me = 0
  }
  if ($pendingMs -gt 0 -and ((Get-Date) - $pendingAt).TotalSeconds -gt 3) { Emit @{ type = 'stageEnd'; game = 'Assetto Corsa Rally'; ms = $pendingMs; car = $car; track = $track }; $pendingMs = 0 }
  if ($game -in 'Assetto Corsa', 'Assetto Corsa Competizione', 'Assetto Corsa Rally') {
    $gv = Get-View 'acpmf_graphics'
    if ($gv) {
      $rally = $game -eq 'Assetto Corsa Rally'
      # en AC y ACC solo cuenta lo que se conduce: ni repetición, ni pausa, ni menús (2 = en marcha)
      $live = $rally -or $gv.ReadInt32(4) -eq 2
      # x, altura y z del coche: en AC desde el byte 252; en Rally, desde el 256; ACC guarda ahí los 60 coches de la carrera
      if ($game -eq 'Assetto Corsa') { $ox = 252 }
      elseif ($rally) { $ox = 256 }
      else {
        $id = $gv.ReadInt32(1216) # identificador del coche del jugador
        if ($gv.ReadInt32(976 + $me * 4) -ne $id) { for ($i = 0; $i -lt 60; $i++) { if ($gv.ReadInt32(976 + $i * 4) -eq $id) { $me = $i; break } } }
        $ox = 256 + $me * 12
      }
      $pv = Get-View 'acpmf_physics'
      $kmh = 0.0; $tyre = 0.0; $fuel = 0.0; $gas = 0.0; $brake = 0.0; $gear = 0; $steer = 0.0; $rpm = 0
      if ($pv -and $live) { Emit-Car $pv $game }
      $p = $null
      if ($pv) { $p = Read-Physics $pv; $kmh = $p.kmh; $fuel = $p.fuel; $gas = $p.gas; $brake = $p.brake; $gear = $p.gear; $steer = $p.steer; $rpm = $p.rpm; $tyre = $p.tyre }
      # muestra completa en el formato común, con pedales, marcha, volante, sector y combustible (en Rally el sector vale 0)
      # cronómetro del tramo que enseña Rally: cronometra la traza igual que el juego (sin la espera de salida ni lo rodado tras la meta)
      $cur = if ($rally) { Parse-Time (Read-Text $gv 12 30) } else { 0 }
      if ($live) { Emit @{ type = 'sample'; game = $game; ts = $sw.ElapsedMilliseconds; dist = $gv.ReadSingle(156); x = $gv.ReadSingle($ox); z = $gv.ReadSingle($ox + 8); kmh = $kmh; gas = $gas; brake = $brake; gear = $gear; steer = $steer; sector = $gv.ReadInt32(164); lastSector = $gv.ReadInt32(168); fuel = $fuel; rpm = $rpm; tyre = $tyre; clock = $cur; w = $p.w; beta = $p.beta; dmg = $p.dmg } }

      if ($live -and $game -eq 'Assetto Corsa Competizione') { Emit-Rivals $gv $game 256 $me }
      $laps = $gv.ReadInt32(132)   # completedLaps
      $lastMs = $gv.ReadInt32(144) # iLastTime
      $done = $false
      if ($rally) {
        $sv0 = Get-View 'acpmf_static'
        if ($sv0) { $c0 = Read-Text $sv0 68; if ($c0) { $car = $c0; $track = Read-Text $sv0 134 } }
        # El cronómetro del tramo vuelve a cero: se reinició o se abandonó. Se espera 3 s por si era el final del tramo, que se registra aparte.
        if ($prevCur -gt 5000 -and $cur -lt $prevCur - 2000) {
          if ($finished) { $finished = $false } else { $pendingMs = $prevCur; $pendingAt = Get-Date }
        }
        # Cronómetro quieto 3 s con el coche parado: ha terminado el tramo (o hay una pausa; la app lo decide por la distancia recorrida)
        if (-not $finished -and $cur -gt 5000 -and $cur -eq $prevCur -and $kmh -lt 1) {
          if ($null -eq $frozenAt) { $frozenAt = Get-Date }
          elseif (-not $frozenSent -and ((Get-Date) - $frozenAt).TotalSeconds -ge 3) { Emit @{ type = 'stageEnd'; reason = 'frozen'; game = $game; ms = $cur; car = $car; track = $track }; $frozenSent = $true }
        } else { $frozenAt = $null; $frozenSent = $false }
        $prevCur = $cur
        # En un tramo no hay vueltas: al terminarlo el juego rellena el texto «último tiempo» (offset 42)
        $str = Read-Text $gv 42 30
        if ($null -ne $lastStr -and $str -and $str -ne $lastStr) { $stages++; $laps = $stages; $lastMs = Parse-Time $str; $done = $lastMs -gt 0; if ($done) { $finished = $true; $pendingMs = 0 } }
        $lastStr = $str
      } elseif ($game -ne 'Assetto Corsa' -and $live -and $null -ne $last -and $laps -gt $last -and $lastMs -gt 0) { $done = $true } # AC clásico da sus vueltas por UDP
      if ($done) {
        $sv = Get-View 'acpmf_static'
        Emit @{ type = 'lap'; game = $game; lap = $laps; ms = $lastMs; car = $(if ($sv) { Read-Text $sv 68 }); track = $(if ($sv) { Read-Text $sv 134 }) }
      }
      if ($live) { $last = $laps }
    }
  }
  # Assetto Corsa EVO: memoria compartida propia (acevo_pmf_*); la física coincide con la de AC y las vueltas y la posición salen de sus gráficos.
  # Las posiciones salen del código fuente de su estructura (repr(C)), sin verificar con el juego real.
  if ($game -eq 'Assetto Corsa EVO') {
    $gv = Get-View 'acevo_pmf_graphics'; $pv = Get-View 'acevo_pmf_physics'
    if ($gv -and $pv) {
      # el coche del jugador entre los 60: el que tiene su mismo identificador
      $pa = $gv.ReadInt64(24); $pb = $gv.ReadInt64(32); $ix = 0
      for ($i = 0; $i -lt 60; $i++) { if ($gv.ReadInt64(3944 + $i * 16) -eq $pa -and $gv.ReadInt64(3944 + $i * 16 + 8) -eq $pb) { $ix = $i; break } }
      $cx = $gv.ReadSingle(3124 + $ix * 12); $cz = $gv.ReadSingle(3124 + $ix * 12 + 8)
      if ($null -ne $evoPrev) { $dd = [math]::Sqrt(($cx - $evoPrev[0]) * ($cx - $evoPrev[0]) + ($cz - $evoPrev[1]) * ($cz - $evoPrev[1])); if ($dd -lt 100) { $evoDist += $dd } }
      $evoPrev = @($cx, $cz)
      $p = Read-Physics $pv
      Emit-Car $pv $game
      Emit @{ type = 'sample'; game = $game; ts = $sw.ElapsedMilliseconds; dist = $evoDist; x = $cx; z = $cz; kmh = $p.kmh; gas = $p.gas; brake = $p.brake; steer = $p.steer; gear = $p.gear; fuel = $p.fuel; rpm = $p.rpm; tyre = $p.tyre; w = $p.w; beta = $p.beta; dmg = $p.dmg }
      Emit-Rivals $gv $game 3124 $ix
      $laps = $gv.ReadInt32(2384)
      if ($null -ne $evoLaps -and $laps -gt $evoLaps) {
        $ms = $gv.ReadInt32(2396)
        $cb = New-Object byte[] 33; [void]$gv.ReadArray(3086, $cb, 0, 33); $carName = ([Text.Encoding]::UTF8.GetString($cb) -split "`0")[0].Trim()
        $trackName = ''
        $sv2 = Get-View 'acevo_pmf_static'
        if ($sv2) {
          $tb = New-Object byte[] 33; [void]$sv2.ReadArray(136, $tb, 0, 33); $trackName = ([Text.Encoding]::UTF8.GetString($tb) -split "`0")[0].Trim()
          $kb = New-Object byte[] 33; [void]$sv2.ReadArray(169, $kb, 0, 33); $cfg = ([Text.Encoding]::UTF8.GetString($kb) -split "`0")[0].Trim()
          if ($cfg) { $trackName = "$trackName $cfg" }
        }
        if ($ms -gt 0) { Emit @{ type = 'lap'; game = $game; lap = $laps; ms = $ms; car = $carName; track = $trackName } }
      }
      $evoLaps = $laps
    }
  }
  Start-Sleep -Milliseconds $(if ($game -like 'Assetto*') { 10 } else { 250 })
}
