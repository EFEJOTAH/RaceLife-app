// iRacing (irsdk): las variables se buscan por nombre en el directorio que trae el propio juego, no por posiciones fijas.
// Probado con una memoria falsa (test/readers.py); sin verificar con el juego real.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

sealed class IRacing : Reader
{
    const string Game = "iRacing";
    sealed class Var { public int Type, Offset, Count; }
    sealed class Driver { public string Name, Car, Number, Class; }
    sealed class Session { public string Kind = ""; public int Laps; }
    sealed class Finish { public int Lap; public long At; public double Was; }

    Shared v;
    readonly Dictionary<string, Var> vars = new Dictionary<string, Var>();
    int buffer, seen = -1;
    // lo que dice el texto de la sesión
    int? version;
    long versionAt;
    Dictionary<int, Driver> drivers = new Dictionary<int, Driver>();
    Dictionary<int, Session> sessions = new Dictionary<int, Session>();
    Dictionary<int, string> tyres = new Dictionary<int, string>();
    string car = "", track = "";
    double trackLength, tank;
    // la vuelta en marcha
    Finish finish;
    int? laps;
    double lapWas, total, x, z;
    double? distance;
    long? time;
    int[] atFlag;
    int flagSession = -1;
    Every boardEvery, carEvery;
    readonly RivalLaps rivalLaps = new RivalLaps();

    public override void Close()
    {
        if (v != null) v.Dispose();
        v = null;
        Forget();
        seen = -1; distance = null; time = null; total = 0;
    }

    void Forget() { vars.Clear(); version = null; versionAt = 0; laps = null; finish = null; drivers.Clear(); atFlag = null; }

    public override int Step(string game)
    {
        if (v == null && (v = Shared.Open(@"Local\IRSDKMemMapFileName")) == null) return 1000;
        if (v.I32(4) != 1) { Forget(); return 500; } // sin sesión
        if (vars.Count == 0) ReadDirectory();
        ReadInfo();

        // el búfer más reciente; si es el mismo que la vez anterior no hay nada nuevo (iRacing escribe 60 por segundo)
        var tick = -1;
        for (var i = 0; i < v.I32(32); i++) { var t = v.I32(48 + i * 16); if (t > tick) { tick = t; buffer = v.I32(52 + i * 16); } }
        if (tick == seen) return 5;
        seen = tick;

        var driving = Bool("IsOnTrack") && !Bool("IsReplayPlaying");
        // la tabla, también desde el garaje; en una repetición no, falsearía los resultados
        if (drivers.Count > 0 && !Bool("IsReplayPlaying") && boardEvery.Due(300)) EmitBoard();
        if (drivers.Count > 0 && !Bool("IsReplayPlaying")) WatchRivals();
        if (driving && carEvery.Due(300)) EmitCar();
        if (driving && vars.ContainsKey("LapCompleted") && vars.ContainsKey("LapDist") && D("LapDist") >= 0) EmitSample();
        return 10;
    }

    void ReadDirectory()
    {
        int n = v.I32(24), at = v.I32(28);
        for (var i = 0; i < n; i++)
        {
            var p = at + i * 144;
            vars[Encoding.ASCII.GetString(v.Bytes(p + 16, 32)).Split('\0')[0]] = new Var { Type = v.I32(p), Offset = v.I32(p + 4), Count = v.I32(p + 8) };
        }
    }

    double At(Var d, int i)
    {
        var p = buffer + d.Offset;
        switch (d.Type)
        {
            case 1: return v.Byte(p + i);
            case 2: return v.I32(p + i * 4);
            case 3: return v.U32(p + i * 4);
            case 4: return v.F32(p + i * 4);
            case 5: return v.F64(p + i * 8);
            default: return 0;
        }
    }
    double D(string name) { Var d; return vars.TryGetValue(name, out d) ? At(d, 0) : 0; }
    int I(string name) { return (int)D(name); }
    bool Bool(string name) { return D(name) != 0; }
    /// <summary>Una variable con un valor por coche (CarIdx…); a cero si el juego no la da.</summary>
    double[] All(string name)
    {
        Var d;
        if (!vars.TryGetValue(name, out d)) return new double[64];
        var a = new double[d.Count];
        for (var i = 0; i < a.Length; i++) a[i] = At(d, i);
        return a;
    }

    static string Field(string block, string name)
    {
        var m = Regex.Match(block, @"(?m)^\s*" + name + @":[ \t]*""?([^""\r\n]*)");
        return m.Success ? m.Groups[1].Value.Trim() : "";
    }
    static double Number(string s) { double d; return double.TryParse(Regex.Match(s, @"[\d.]+").Value, NumberStyles.Float, CultureInfo.InvariantCulture, out d) ? d : 0; }
    static IEnumerable<KeyValuePair<int, string>> Blocks(string yaml, string key)
    {
        foreach (var b in Regex.Split(yaml, @"(?m)^\s*- " + key + @":[ \t]*").Skip(1))
        {
            var m = Regex.Match(b, @"^\d+");
            if (m.Success) yield return new KeyValuePair<int, string>(int.Parse(m.Value), b);
        }
    }

    /// <summary>Coche, circuito, pilotos y sesiones. iRacing sube un contador cuando cambian (se relee cada 10 s como mucho: el texto es largo).</summary>
    void ReadInfo()
    {
        var now = v.I32(12);
        if (now == version || Out.Clock.ElapsedMilliseconds < versionAt) return;
        version = now; versionAt = Out.Clock.ElapsedMilliseconds + 10000;
        var yaml = Encoding.GetEncoding(28591).GetString(v.Bytes(v.I32(20), v.I32(16)));
        track = (Field(yaml, "TrackDisplayName") + " " + Field(yaml, "TrackConfigName")).Trim();
        trackLength = Number(Field(yaml, "TrackLength")) * 1000;
        var mine = Field(yaml, "DriverCarIdx");
        drivers = new Dictionary<int, Driver>();
        foreach (var b in Blocks(yaml, "CarIdx"))
        {
            if (b.Key.ToString() == mine) car = Field(b.Value, "CarScreenName");
            if (Field(b.Value, "CarIsPaceCar") == "1" || Field(b.Value, "IsSpectator") == "1") continue;
            drivers[b.Key] = new Driver { Name = Field(b.Value, "UserName"), Car = Field(b.Value, "CarScreenName"), Number = Field(b.Value, "CarNumber"), Class = Field(b.Value, "CarClassShortName") };
        }
        sessions = new Dictionary<int, Session>();
        foreach (var b in Blocks(yaml, "SessionNum"))
        {
            string type = Field(b.Value, "SessionType"), n = Field(b.Value, "SessionLaps");
            sessions[b.Key] = new Session
            {
                Kind = type.Contains("Race") ? "race" : type.Contains("Qual") ? "quali" : type.Contains("Warm") ? "warmup" : "practice",
                Laps = Regex.IsMatch(n, @"^\d{1,6}$") ? int.Parse(n) : 0,
            };
        }
        tyres = new Dictionary<int, string>();
        foreach (Match m in Regex.Matches(yaml, @"TireIndex:\s*(\d+)\s*TireCompoundType:\s*""?([^""\r\n]+)")) tyres[int.Parse(m.Groups[1].Value)] = m.Groups[2].Value.Trim();
        tank = Number(Field(yaml, "DriverCarFuelMaxLtr")) * Number(Field(yaml, "DriverCarMaxFuelPct"));
    }

    string Tyre(double compound) { string t; return tyres.TryGetValue((int)compound, out t) ? t : ""; }

    void EmitBoard()
    {
        Session s;
        var num = I("SessionNum");
        if (!sessions.TryGetValue(num, out s)) s = new Session();
        var race = s.Kind == "race";
        int state = I("SessionState"), my = I("PlayerCarIdx");
        var flags = (uint)D("SessionFlags");
        double[] pos = All("CarIdxPosition"), pct = All("CarIdxLapDistPct"), best = All("CarIdxBestLapTime"), last = All("CarIdxLastLapTime"), f2 = All("CarIdxF2Time"),
            pit = All("CarIdxOnPitRoad"), surface = All("CarIdxTrackSurface"), compound = All("CarIdxTireCompound");
        var done = All("CarIdxLapCompleted").Select(l => (int)l).ToArray();
        // quién ha visto ya la bandera: el que suma una vuelta después de que caiga
        if (state < 5) { atFlag = done; flagSession = num; }
        var flagged = state >= 5 && atFlag != null && flagSession == num;
        Func<int, double> run = i => done[i] + Math.Max(0.0, pct[i]);
        var order = drivers.Keys.Where(i => i < done.Length && (pos[i] > 0 || done[i] >= 0 || surface[i] >= 0)) // inscrito pero sin salir a pista
            .OrderBy(i => pos[i] > 0 ? pos[i] : 1000).ThenByDescending(run).ToArray();
        if (order.Length == 0) return;
        var cars = new List<object>();
        for (var k = 0; k < order.Length; k++)
        {
            var i = order[k]; var d = drivers[i];
            var c = Out.Obj("id", i, "place", k + 1, "name", i == my ? "RaceLife" : d.Name, // iRacing da el nombre real de la cuenta: el mío no sale del lector
                "car", d.Car + " #" + d.Number, "model", d.Car, "cls", d.Class, "laps", Math.Max(0, done[i]), "best", Math.Max(0, Num.Ms(best[i])), "last", Math.Max(0, Num.Ms(last[i])),
                "pit", pit[i] != 0, "tyre", Tyre(compound[i]), "me", i == my, "x", 0, "z", 0, "fin", flagged && done[i] > atFlag[i] ? 1 : 0, "on", pct[i] >= 0 ? (object)Num.R(pct[i], 5) : null);
            if (race)
            {
                int first = order[0], ahead = order[Math.Max(0, k - 1)];
                c["gap"] = Num.R(Math.Max(0.0, f2[i] - f2[first]), 3); c["gapLaps"] = (int)Math.Max(0.0, run(first) - run(i));
                c["int"] = Num.R(Math.Max(0.0, f2[i] - f2[ahead]), 3); c["intLaps"] = (int)Math.Max(0.0, run(ahead) - run(i));
            }
            cars.Add(c);
        }
        var left = vars.ContainsKey("SessionTimeRemain") ? D("SessionTimeRemain") : -1;
        var finished = flagged && my < done.Length && done[my] > atFlag[my];
        var phase = state >= 6 || finished ? 8 : (flags & 0x10) != 0 ? 7 : (flags & 0xC000) != 0 ? 6 : state >= 4 ? 5 : state == 3 ? 3 : state == 2 ? 1 : 0;
        // las mías de SessionFlags: negra, avería, amarilla de sector (0x8 y 0x100), azul y última vuelta
        var flag = (flags & 0x10000) != 0 ? "black" : (flags & 0x100000) != 0 ? "repair" : (flags & 0x108) != 0 ? "yellow" : (flags & 0x20) != 0 ? "blue" : (flags & 0x2) != 0 ? "last" : "";
        Out.Emit("type", "standings", "flag", flag, "game", Game, "track", track, "session", Out.Obj("race", race, "kind", s.Kind, "laps", s.Laps, "left", left >= 0 && left < 200000 ? Num.Whole(left) : -1,
            "phase", phase, "air", Num.R(D("AirTemp"), 1), "road", Num.R(D("TrackTempCrew"), 1)), "cars", cars);
    }

    /// <summary>La vuelta de cada rival: iRacing solo dice por qué parte de la vuelta va y en qué marcha; la velocidad la saca la app de ahí.</summary>
    void WatchRivals()
    {
        rivalLaps.Session(track + "|" + I("SessionNum"));
        double[] pct = All("CarIdxLapDistPct"), done = All("CarIdxLapCompleted"), last = All("CarIdxLastLapTime"), gear = All("CarIdxGear"), rpm = All("CarIdxRPM");
        int my = I("PlayerCarIdx");
        Driver me;
        drivers.TryGetValue(my, out me);
        var now = D("SessionTime") * 1000;
        foreach (var d in drivers)
        {
            var i = d.Key;
            if (i == my || i >= pct.Length || i >= done.Length || done[i] < 0) continue;
            var lap = rivalLaps.Add(i, (int)done[i], Num.Ms(last[i]), trackLength, 0, pct[i] * trackLength, now, 0, 0, 0, 0, i < gear.Length ? gear[i] : 0, 0, 0, i < rpm.Length ? rpm[i] : 0);
            if (lap == null) continue;
            lap["game"] = Game; lap["track"] = track; lap["driver"] = d.Value.Name; lap["car"] = d.Value.Car; lap["cls"] = d.Value.Class; lap["mine"] = me == null ? "" : me.Class;
            Out.Emit(lap);
        }
    }

    /// <summary>Ruedas y gasolina. Orden: DI, DD, TI, TD. iRacing solo refresca temperaturas y desgaste al parar en box.</summary>
    void EmitCar()
    {
        double[] press = new double[4], inner = new double[4], middle = new double[4], outer = new double[4];
        var wear = new List<double>();
        var wheels = new[] { "LF", "RF", "LR", "RR" };
        for (var k = 0; k < 4; k++)
        {
            var w = wheels[k];
            press[k] = Num.R(D(w + "coldPressure") * 0.145038, 1); // kPa a psi
            double l = Num.R(D(w + "tempCL"), 1), r = Num.R(D(w + "tempCR"), 1);
            middle[k] = Num.R(D(w + "tempCM"), 1);
            outer[k] = k % 2 == 0 ? l : r; inner[k] = k % 2 == 0 ? r : l;
            if (vars.ContainsKey(w + "wearM")) wear.Add(Num.R((D(w + "wearL") + D(w + "wearM") + D(w + "wearR")) / 3 * 100, 1)); // 100 = nueva
        }
        var compound = All("CarIdxTireCompound");
        var my = I("PlayerCarIdx");
        Out.Emit("type", "car", "game", Game, "car", car, "track", track, "compound", my < compound.Length ? Tyre(compound[my]) : "", "fuel", D("FuelLevel"), "tank", Num.R(tank, 1), "rpm", Num.Whole(D("RPM")),
            "press", press, "wear", wear, "core", middle, "brakes", new[] { 0, 0, 0, 0 }, "inner", inner, "middle", middle, "outer", outer, "damage", new[] { 0, 0, 0, 0, 0 },
            "air", D("AirTemp"), "road", D("TrackTempCrew"), "bias", D("dcBrakeBias"));
    }

    void EmitSample()
    {
        var now = (long)(D("SessionTime") * 1000);
        var ld = D("LapDist");
        // la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba. No depende del contador
        // de vueltas del juego, que no siempre cambia a la vez que la distancia
        var half = trackLength > 0 ? trackLength / 2 : 500;
        if (distance != null)
        {
            if (ld < distance - half) { total += distance.Value; x = z = 0; } else if (ld > distance + half) total -= ld;
        }
        distance = ld;
        // iRacing no da latitud y longitud en directo: la posición sale de la velocidad y el rumbo, y vuelve a cero en cada paso por meta
        var dt = time == null ? 0 : (now - time.Value) / 1000.0;
        time = now;
        if (dt > 0 && dt < 0.5)
        {
            double yaw = D("Yaw"), vx = D("VelocityX"), vy = D("VelocityY");
            x += (vx * Math.Cos(yaw) - vy * Math.Sin(yaw)) * dt;
            z += (vx * Math.Sin(yaw) + vy * Math.Cos(yaw)) * dt;
        }
        // el volante llega en radianes y positivo a la izquierda: se pasa al formato común (-1 izquierda, 1 derecha)
        var max = D("SteeringWheelAngleMax");
        Out.Emit("type", "sample", "game", Game, "ts", now, "dist", total + ld, "x", x, "z", z, "kmh", D("Speed") * 3.6, "gas", D("Throttle"), "brake", D("Brake"),
            "steer", max > 0 ? -D("SteeringWheelAngle") / max : 0, "gear", I("Gear"), "fuel", D("FuelLevel"), "rpm", Num.Whole(D("RPM")));

        var done = I("LapCompleted");
        var lapTime = D("LapLastLapTime");
        if (laps != null && done > laps) finish = new Finish { Lap = done, At = now, Was = lapWas };
        // el tiempo de la vuelta puede escribirse un poco después de cruzar la meta: se espera a que cambie (3 s como mucho)
        if (finish != null && (lapTime != finish.Was || now - finish.At >= 3000))
        {
            Out.Emit("type", "lap", "game", Game, "lap", finish.Lap, "ms", Math.Max(0, Num.Ms(lapTime)), "car", car, "track", track, "at", finish.At);
            finish = null;
        }
        lapWas = lapTime;
        laps = done;
    }
}
