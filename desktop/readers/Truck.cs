// Euro Truck Simulator 2 y American Truck Simulator: la memoria del plugin que instala SimHub, una muestra 5 veces por segundo y cada aviso
// (entrega, multa, peaje…). La interpreta el propio lector de SimHub (ETS2Reader.dll), así que aquí no hay posiciones a mano. Sin SimHub no hay plugin que leer.
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Reflection;

sealed class Truck : Reader
{
    static readonly string[] Events = { "JobDelivered", "JobCancelled", "CarJobDelivered", "CarJobCancelled", "BusJobCompleted", "BusJobCancelled", "Fined", "Tollgate", "Ferry", "Train", "RefuelPayed" };

    readonly string dll;
    Shared v;
    object convert;
    MethodInfo read;
    Dictionary<string, bool> before;
    string told;
    Every sample;

    public Truck(string reader) { dll = reader ?? Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "", "SimHub", "ETS2Reader.dll"); }

    public override void Close()
    {
        if (v != null) v.Dispose();
        v = null;
        Stopped();
    }
    void Stopped()
    {
        if (told != null) Out.Emit("type", "truckStatus", "game", null);
        told = null; before = null;
    }

    public override int Step(string game)
    {
        if (convert == null)
        {
            if (!File.Exists(dll)) return 5000;
            var type = Assembly.LoadFrom(dll).GetType("SCSSdkClient.SCSSdkConvert", true);
            convert = Activator.CreateInstance(type, true);
            read = type.GetMethod("Convert", new[] { typeof(byte[]) }) ?? type.GetMethod("Convert");
        }
        if (v == null && (v = Shared.Open(@"Local\SHSCSTelemetry")) == null) return 1000;
        var bytes = v.Bytes(0, (int)v.Size);
        if (bytes.Length < 65536) Array.Resize(ref bytes, 65536);
        var data = Call(bytes);
        if (data == null || !Bool(data, "SdkActive")) { Stopped(); return 1000; }

        var name = Text(data, "Game").IndexOf("ats", StringComparison.OrdinalIgnoreCase) >= 0 ? "ATS" : "ETS2";
        if (name != told) { Out.Emit("type", "truckStatus", "game", name); told = name; }
        EmitEvents(data, name);
        if (sample.Due(200)) EmitTruck(data, name);
        return 50; // los avisos son marcas que el plugin enciende un momento: se miran 20 veces por segundo
    }

    object Call(byte[] bytes)
    {
        var p = read.GetParameters();
        var args = new object[p.Length];
        args[0] = bytes;
        for (var i = 1; i < p.Length; i++) args[i] = p[i].DefaultValue;
        return read.Invoke(convert, args);
    }

    // ── Lo que da SimHub, por el nombre de cada dato; lo que falte (otra versión) vale nada ──
    static readonly Dictionary<string, MemberInfo> members = new Dictionary<string, MemberInfo>();
    static object Get(object o, string path)
    {
        foreach (var name in path.Split('.'))
        {
            if (o == null) return null;
            var type = o.GetType();
            var key = type.FullName + "." + name;
            MemberInfo m;
            if (!members.TryGetValue(key, out m)) members[key] = m = (MemberInfo)type.GetProperty(name) ?? type.GetField(name);
            var prop = m as PropertyInfo; var field = m as FieldInfo;
            o = prop != null ? prop.GetValue(o, null) : field != null ? field.GetValue(o) : null;
        }
        return o;
    }
    static double N(object o, string path)
    {
        var x = Get(o, path);
        try { return x is IConvertible ? Num.Clean(Convert.ToDouble(x), 3) : 0; } catch (Exception) { return 0; }
    }
    static bool Bool(object o, string path) { var x = Get(o, path); return x is bool ? (bool)x : N(o, path) != 0; }
    static string Text(object o, string path) { var x = Get(o, path); return x == null ? "" : x.ToString(); }

    void EmitEvents(object data, string game)
    {
        var now = new Dictionary<string, bool>();
        foreach (var e in Events) now[e] = Bool(data, "SpecialEventsValues." + e);
        if (before != null)
        {
            var play = Get(data, "GamePlay");
            foreach (var e in Events) if (now[e] && !before[e]) EmitEvent(play, e, game);
        }
        before = now;
    }

    static void EmitEvent(object play, string e, string game)
    {
        var o = Out.Obj("type", "truckEvent", "game", game);
        if (e.EndsWith("Delivered") || e.EndsWith("Completed") || e.EndsWith("Cancelled"))
        {
            o["mode"] = e.StartsWith("Car") ? "coche" : e.StartsWith("Bus") ? "bus" : "camion";
            var d = Get(play, e);
            if (e.EndsWith("Cancelled")) { o["kind"] = "cancelled"; o["penalty"] = N(d, "Penalty"); }
            else
            {
                o["kind"] = "delivered"; o["revenue"] = N(d, "Revenue"); o["xp"] = N(d, "EarnedXp"); o["km"] = N(d, "DistanceKm"); o["cargoDamage"] = N(d, "CargoDamage");
                o["autoPark"] = Bool(d, "AutoParked"); o["autoLoad"] = Bool(d, "AutoLoaded");
            }
        }
        else if (e == "Fined") { o["kind"] = "fine"; o["amount"] = N(play, "FinedEvent.Amount"); o["offence"] = Text(play, "FinedEvent.Offence"); }
        else if (e == "RefuelPayed") { o["kind"] = "refuel"; o["amount"] = N(play, "RefuelEvent.Amount"); }
        else { o["kind"] = e == "Tollgate" ? "toll" : e.ToLowerInvariant(); o["amount"] = N(play, e + "Event.PayAmount"); }
        Out.Emit(o);
    }

    static Dictionary<string, object> Job(object data)
    {
        var special = Get(data, "SpecialEventsValues");
        var truck = Bool(special, "OnJob");
        if (truck || Bool(special, "OnCarJob"))
        {
            var j = Get(data, truck ? "JobValues" : "CarJobValues");
            return Out.Obj("mode", truck ? "camion" : "coche", "from", Text(j, "CitySource"), "fromCompany", Text(j, "CompanySource"), "to", Text(j, "CityDestination"), "toCompany", Text(j, "CompanyDestination"),
                "cargo", Text(j, "CargoValues.Name"), "cargoId", Text(j, "CargoValues.Id"), "loaded", !truck || Bool(j, "CargoLoaded"), "massKg", N(j, "CargoValues.Mass"), "plannedKm", N(j, "PlannedDistanceKm"),
                "income", N(j, "Income"), "market", Text(j, "Market"));
        }
        if (!Bool(special, "OnBusJob")) return null;
        var bus = Get(data, "BusJobValues");
        var stages = Get(bus, "Stages") as IList;
        var last = stages == null ? -1 : Math.Min(stages.Count, Math.Max(1, (int)N(bus, "StagesCount"))) - 1;
        return Out.Obj("mode", "bus", "from", last < 0 ? "" : Text(stages[0], "SourceStopName"), "fromCompany", "", "to", last < 0 ? "" : Text(stages[last], "DestinationStopName"), "toCompany", "",
            "cargo", "Pasajeros", "massKg", 0, "plannedKm", N(bus, "PlannedDistanceKm"), "income", N(bus, "Income"), "market", Text(bus, "Market"));
    }

    static void EmitTruck(object data, string game)
    {
        object truck = Get(data, "TruckValues"), cur = Get(truck, "CurrentValues"), dash = Get(cur, "DashboardValues"), k = Get(truck, "ConstantsValues"), damage = Get(cur, "DamageValues"),
            li = Get(cur, "LightsValues"), br = Get(cur, "MotorValues.BrakeValues"), warn = Get(dash, "WarningValues"), nav = Get(data, "NavigationValues"), place = Get(cur, "PositionValue");
        var worst = 0f;
        if (damage != null) foreach (var p in damage.GetType().GetProperties()) if (p.PropertyType == typeof(float)) worst = Math.Max(worst, (float)p.GetValue(damage, null));
        // cuadro de instrumentos: lo que el juego no dé se queda en 0 o apagado
        var ind = Out.Obj("rpm", N(dash, "RPM"), "rpmMax", N(k, "MotorValues.EngineRpmMax"), "gear", (int)N(dash, "GearDashboards"), "cruise", Bool(dash, "CruiseControl"), "cruiseKmh", N(dash, "CruiseControlSpeed.Kph"),
            "wipers", Bool(dash, "Wipers"), "left", Bool(li, "BlinkerLeftActive"), "right", Bool(li, "BlinkerRightActive"), "low", Bool(li, "BeamLow"), "high", Bool(li, "BeamHigh"), "park", Bool(li, "Parking"),
            "beacon", Bool(li, "Beacon"), "handbrake", Bool(br, "ParkingBrake"), "retarder", (int)N(br, "RetarderLevel"), "hazard", Bool(li, "HazardWarningLights"), "reverse", Bool(li, "Reverse"),
            "fuelMax", N(k, "CapacityValues.Fuel"), "adblue", N(dash, "AdBlue"), "adblueMax", N(k, "CapacityValues.AdBlue"), "oilTemp", N(dash, "OilTemperature"), "water", N(dash, "WaterTemperature"), "oil", N(dash, "OilPressure"),
            "range", N(dash, "FuelValue.Range"), "battery", N(dash, "BatteryVoltage"), "air", N(br, "AirPressure"), "warnAir", Bool(warn, "AirPressure") || Bool(warn, "AirPressureEmergency"), "warnFuel", Bool(warn, "FuelW"),
            "warnAdblue", Bool(warn, "AdBlue"), "warnOil", Bool(warn, "OilPressure"), "warnWater", Bool(warn, "WaterTemperature"), "warnBattery", Bool(warn, "BatteryVoltage"),
            "navKm", N(nav, "NavigationDistance") / 1000, "navMin", N(nav, "NavigationTimeSeconds") / 60);
        var trailers = Get(data, "TrailerValues") as IList;
        var trailer = trailers == null || trailers.Count == 0 ? "" : (Text(trailers[0], "BodyType") + " " + Text(trailers[0], "Name") + " " + Text(trailers[0], "Id")).Trim();
        var job = Job(data);
        Out.Emit("type", "truck", "game", game, "paused", Bool(data, "Paused"), "kmh", Math.Abs(N(dash, "Speed.Kph")), "limit", Math.Max(0, N(nav, "SpeedLimit.Kph")), "odo", N(dash, "Odometer"), "fuel", N(dash, "FuelValue.Amount"),
            "x", N(place, "Position.X"), "z", N(place, "Position.Z"), "heading", N(place, "Orientation.Heading"), "ind", ind, "trailer", trailer, "brand", Text(k, "Brand"), "model", Text(k, "Name"), "plate", Text(k, "LicensePlate"),
            "cargoDamage", job == null ? 0 : N(data, "JobValues.CargoValues.CargoDamage"), "truckDamage", Num.Clean(worst, 3), "job", job);
    }
}
