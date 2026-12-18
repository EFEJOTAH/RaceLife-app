# Lee la memoria compartida del plugin de camiones que instala SimHub en ETS2 y ATS y escribe una línea JSON por muestra y por aviso
# (entrega, multa, peaje…). La memoria la interpreta el propio lector de SimHub (ETS2Reader.dll), así que aquí no hay posiciones a mano.
param(
  [string]$Map = 'Local\SHSCSTelemetry',
  [string[]]$Games = @('eurotrucks2', 'amtrucks'),
  [string]$Reader = "${env:ProgramFiles(x86)}\SimHub\ETS2Reader.dll"
)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Core
if (-not (Test-Path $Reader)) { exit } # sin SimHub no hay plugin que leer

function Emit($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress -Depth 4)); [Console]::Out.Flush() }
function Num($v) { $d = [double]$v; if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { 0 } else { [math]::Round($d, 3) } }

$convert = $null; $mmf = $null; $view = $null; $flags = $null; $on = $false
$sw = [Diagnostics.Stopwatch]::StartNew()
$sentAt = 0; $scanAt = 0; $running = $false
$EVENTS = 'JobDelivered', 'JobCancelled', 'CarJobDelivered', 'CarJobCancelled', 'BusJobCompleted', 'BusJobCancelled', 'Fined', 'Tollgate', 'Ferry', 'Train', 'RefuelPayed'

while ($true) {
  if ($sw.ElapsedMilliseconds -ge $scanAt) { $running = [bool](Get-Process -Name $Games); $scanAt = $sw.ElapsedMilliseconds + 3000 }
  $data = $null
  if ($running) {
    if (-not $view) {
      try { $mmf = [IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting($Map); $view = $mmf.CreateViewAccessor() } catch { $view = $null }
    }
    if ($view) {
      if (-not $convert) {
        $asm = [Reflection.Assembly]::LoadFrom($Reader)
        $convert = [Activator]::CreateInstance($asm.GetType('SCSSdkClient.SCSSdkConvert'), $true)
      }
      [byte[]]$bytes = [byte[]]::new([math]::Max(65536, $view.Capacity))
      [void]$view.ReadArray(0, $bytes, 0, [int]$view.Capacity)
      try { $data = $convert.Convert($bytes) } catch { $data = $null }
    }
  } elseif ($view) { $view.Dispose(); $mmf.Dispose(); $view = $null }

  if (-not ($data -and $data.SdkActive)) {
    if ($on) { Emit @{ type = 'truckStatus'; game = $null }; $on = $false; $flags = $null }
    Start-Sleep -Milliseconds 1000
    continue
  }
  $game = if ("$($data.Game)" -match '(?i)ats') { 'ATS' } else { 'ETS2' }
  if (-not $on) { Emit @{ type = 'truckStatus'; game = $game }; $on = $true }

  # ── Avisos: cada uno es una marca que el plugin enciende un momento ──
  $special = $data.SpecialEventsValues
  $now = @{}
  foreach ($e in $EVENTS) { $now[$e] = [bool]$special.$e }
  if ($flags) {
    $gp = $data.GamePlay
    foreach ($e in $EVENTS) {
      if (-not $now[$e] -or $flags[$e]) { continue }
      $mode = if ($e -like 'Car*') { 'coche' } elseif ($e -like 'Bus*') { 'bus' } else { 'camion' }
      if ($e -like '*Delivered' -or $e -eq 'BusJobCompleted') {
        $d = $gp.$e
        Emit @{ type = 'truckEvent'; kind = 'delivered'; game = $game; mode = $mode; revenue = Num $d.Revenue; xp = Num $d.EarnedXp; km = Num $d.DistanceKm; cargoDamage = Num $d.CargoDamage; autoPark = [bool]$d.AutoParked; autoLoad = [bool]$d.AutoLoaded }
      } elseif ($e -like '*Cancelled') {
        Emit @{ type = 'truckEvent'; kind = 'cancelled'; game = $game; mode = $mode; penalty = Num $gp.$e.Penalty }
      } elseif ($e -eq 'Fined') { Emit @{ type = 'truckEvent'; kind = 'fine'; game = $game; amount = Num $gp.FinedEvent.Amount; offence = "$($gp.FinedEvent.Offence)" } }
      elseif ($e -eq 'Tollgate') { Emit @{ type = 'truckEvent'; kind = 'toll'; game = $game; amount = Num $gp.TollgateEvent.PayAmount } }
      elseif ($e -eq 'Ferry') { Emit @{ type = 'truckEvent'; kind = 'ferry'; game = $game; amount = Num $gp.FerryEvent.PayAmount } }
      elseif ($e -eq 'Train') { Emit @{ type = 'truckEvent'; kind = 'train'; game = $game; amount = Num $gp.TrainEvent.PayAmount } }
      else { Emit @{ type = 'truckEvent'; kind = 'refuel'; game = $game; amount = Num $gp.RefuelEvent.Amount } }
    }
  }
  $flags = $now

  # ── Muestra, unas 5 por segundo (los avisos se miran 20 veces) ──
  if ($sw.ElapsedMilliseconds - $sentAt -ge 200) {
    $sentAt = $sw.ElapsedMilliseconds
    $truck = $data.TruckValues; $cur = $truck.CurrentValues; $dash = $cur.DashboardValues
    $job = $null
    $kind = if ($special.OnJob) { 'camion' } elseif ($special.OnCarJob) { 'coche' } elseif ($special.OnBusJob) { 'bus' }
    if ($kind -eq 'camion' -or $kind -eq 'coche') {
      $j = if ($kind -eq 'camion') { $data.JobValues } else { $data.CarJobValues }
      $job = @{
        mode = $kind; from = "$($j.CitySource)"; fromCompany = "$($j.CompanySource)"; to = "$($j.CityDestination)"; toCompany = "$($j.CompanyDestination)"
        cargo = "$($j.CargoValues.Name)"; cargoId = "$($j.CargoValues.Id)"; loaded = $(if ($kind -eq 'camion') { [bool]$j.CargoLoaded } else { $true }); massKg = Num $j.CargoValues.Mass; plannedKm = Num $j.PlannedDistanceKm; income = Num $j.Income; market = "$($j.Market)"
      }
    } elseif ($kind -eq 'bus') {
      $j = $data.BusJobValues; $stages = $j.Stages
      $job = @{
        mode = 'bus'; from = "$($stages[0].SourceStopName)"; fromCompany = ''; to = "$($stages[[math]::Max(0, [int]$j.StagesCount - 1)].DestinationStopName)"; toCompany = ''
        cargo = 'Pasajeros'; massKg = 0; plannedKm = Num $j.PlannedDistanceKm; income = Num $j.Income; market = "$($j.Market)"
      }
    }
    $dmg = $cur.DamageValues
    $worst = 0.0
    foreach ($p in $dmg.PSObject.Properties) { if ($p.Value -is [single] -and $p.Value -gt $worst) { $worst = $p.Value } }
    $pos = $cur.PositionValue.Position
    # cuadro de instrumentos: lo que el SDK no dé se queda en 0 / apagado
    $li = $cur.LightsValues; $br = $cur.MotorValues.BrakeValues; $k = $truck.ConstantsValues
    $ind = @{
      rpm = Num $dash.RPM; rpmMax = Num $k.MotorValues.EngineRpmMax; gear = [int]$dash.GearDashboards; cruise = [bool]$dash.CruiseControl; cruiseKmh = Num $dash.CruiseControlSpeed.Kph
      wipers = [bool]$dash.Wipers; left = [bool]$li.BlinkerLeftActive; right = [bool]$li.BlinkerRightActive; low = [bool]$li.BeamLow; high = [bool]$li.BeamHigh
      park = [bool]$li.Parking; beacon = [bool]$li.Beacon; handbrake = [bool]$br.ParkingBrake; retarder = [int]$br.RetarderLevel; hazard = [bool]$li.HazardWarningLights; reverse = [bool]$li.Reverse
      fuelMax = Num $k.CapacityValues.Fuel; adblue = Num $dash.AdBlue; adblueMax = Num $k.CapacityValues.AdBlue; oilTemp = Num $dash.OilTemperature; water = Num $dash.WaterTemperature; oil = Num $dash.OilPressure; range = Num $dash.FuelValue.Range; battery = Num $dash.BatteryVoltage; air = Num $br.AirPressure
      warnAir = [bool]($dash.WarningValues.AirPressure -or $dash.WarningValues.AirPressureEmergency); warnFuel = [bool]$dash.WarningValues.FuelW; warnAdblue = [bool]$dash.WarningValues.AdBlue; warnOil = [bool]$dash.WarningValues.OilPressure; warnWater = [bool]$dash.WarningValues.WaterTemperature; warnBattery = [bool]$dash.WarningValues.BatteryVoltage
      navKm = (Num $data.NavigationValues.NavigationDistance) / 1000; navMin = (Num $data.NavigationValues.NavigationTimeSeconds) / 60
    }
    Emit @{
      type = 'truck'; game = $game; paused = [bool]$data.Paused
      kmh = Num ([math]::Abs($dash.Speed.Kph)); limit = Num ([math]::Max(0, $data.NavigationValues.SpeedLimit.Kph))
      odo = Num $dash.Odometer; fuel = Num $dash.FuelValue.Amount; x = Num $pos.X; z = Num $pos.Z; heading = Num $cur.PositionValue.Orientation.Heading; ind = $ind
      trailer = $(if ($data.TrailerValues) { $t0 = @($data.TrailerValues)[0]; "$($t0.BodyType) $($t0.Name) $($t0.Id)".Trim() } else { '' })
      brand = "$($truck.ConstantsValues.Brand)"; model = "$($truck.ConstantsValues.Name)"; plate = "$($truck.ConstantsValues.LicensePlate)"
      cargoDamage = Num $(if ($job) { $data.JobValues.CargoValues.CargoDamage } else { 0 }); truckDamage = Num $worst
      job = $job
    }
  }
  Start-Sleep -Milliseconds 50
}
