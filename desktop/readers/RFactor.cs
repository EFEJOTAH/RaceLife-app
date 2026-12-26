// rFactor 2 y Le Mans Ultimate. Posiciones de rF2State.h (empaquetado de 4 bytes, 64 bits); LMU, comprobado con el juego.
// rFactor 2 necesita el plugin «rF2 Shared Memory Map» activado; LMU trae su propia memoria («LMU_Data»), con las mismas estructuras en otras
// posiciones (cabecera oficial: Support\SharedMemoryInterface).
using System;
using System.Collections.Generic;

sealed class RFactor : Reader
{
    const int ScoringSize = 584, TelemetrySize = 1888, WheelSize = 260;

    Shared telemetry, scoring; // en LMU son la misma memoria
    int info, vehicles, cars; // dónde empieza cada bloque
    int telemetryCount;
    int? laps;
    double? time, lapDistance, sent, scored;
    double total;
    Every boardEvery, carEvery;
    readonly RivalLaps rivalLaps = new RivalLaps();
    readonly Dictionary<int, Meter> meters = new Dictionary<int, Meter>();

    /// <summary>
    /// Por dónde va un coche, en metros desde la meta. El juego lo dice 5 veces por segundo: entre medias se suma lo que avanza con su
    /// velocidad y, al llegar el dato bueno, se corrige la mitad de lo que falte. Así no da saltos ni al frenar.
    /// </summary>
    sealed class Meter
    {
        double d, at, seen;
        public double Step(double official, double officialAt, double mps, double now, double length)
        {
            double age = now - officialAt, dt = now - at, guess = official + mps * (age < 0 || age > 0.5 ? 0 : age), next = d + mps * dt, miss = guess - next;
            if (length > 0 && miss < -length / 2) { next -= length; miss += length; } // ha cruzado la meta
            var fresh = officialAt != seen;
            at = now; seen = officialAt;
            return d = dt < 0 || dt > 0.5 || Math.Abs(miss) > 20 ? guess : fresh ? next + miss / 2 : next;
        }
    }

    double Metres(int id, double official, double mps, double now)
    {
        Meter m;
        if (!meters.TryGetValue(id, out m)) meters[id] = m = new Meter();
        return m.Step(official, scoring.F64(info + 68), mps, now, scoring.F64(info + 88));
    }

    public override void Close()
    {
        if (telemetry != null) telemetry.Dispose();
        if (scoring != null && scoring != telemetry) scoring.Dispose();
        telemetry = scoring = null;
        laps = null; time = lapDistance = sent = scored = null; total = 0; meters.Clear();
    }

    /// <summary>En LMU, su propia memoria (el plugin de rF2 no da la energía ni los límites de pista); si no la hay, y en rFactor 2, las del plugin.</summary>
    bool Open(string game)
    {
        if (telemetry != null) return true;
        if (game == "Le Mans Ultimate") telemetry = scoring = Shared.Open("LMU_Data");
        if (telemetry != null) return true;
        var t = Shared.Open("$rFactor2SMMP_Telemetry$");
        var s = t == null ? null : Shared.Open("$rFactor2SMMP_Scoring$");
        if (s != null) { telemetry = t; scoring = s; return true; }
        if (t != null) t.Dispose();
        return false;
    }

    void Locate()
    {
        if (telemetry == scoring) { info = 1632; vehicles = info + 560; telemetryCount = telemetry.Byte(128464); cars = 128468; return; }
        // el bloque puede empezar con las dos palabras de versión (12 bytes de cabecera) o sin ellas (4): se distingue por dónde cae el número de coches
        var n = telemetry.I32(12);
        var shift = n >= 1 && n <= 128 ? 8 : 0;
        telemetryCount = telemetry.I32(4 + shift);
        info = 4 + shift; vehicles = info + 548; cars = 8 + shift;
    }

    public override int Step(string game)
    {
        if (!Open(game)) return 1000;
        Locate();
        var t = telemetry; var s = scoring;
        var count = s.I32(info + 104);
        if (telemetryCount < 1 || count < 1 || telemetryCount > 128 || count > 128) return 500;
        // mi coche en la puntuación y su pareja en la telemetría (mismo número)
        var mine = -1;
        for (var i = 0; i < count && mine < 0; i++) if (s.Byte(vehicles + i * ScoringSize + 196) != 0) mine = vehicles + i * ScoringSize;
        var telemetryOf = new Dictionary<int, int>();
        for (var j = 0; j < telemetryCount; j++) telemetryOf[t.I32(cars + j * TelemetrySize)] = cars + j * TelemetrySize;
        WatchRivals(game, count, mine, telemetryOf); // también desde el box: los demás siguen dando vueltas
        if (mine < 0) return 40;
        if (s.Byte(info + 115) == 0) return 40; // en el monitor del box no se conduce

        if (boardEvery.Due(300)) EmitBoard(game, count, mine, telemetryOf);
        EmitRivals(game, count, mine);

        int T;
        if (!telemetryOf.TryGetValue(s.I32(mine), out T)) return 200;
        var now = t.F64(T + 12); // reloj de la sesión (s) de esta lectura
        if (now == time) return 10; // nada nuevo (o el juego en pausa)
        time = now;
        EmitSample(game, T, mine, now);
        if (carEvery.Due(300)) EmitCar(game, T);

        var done = (int)s.I16(mine + 100);
        if (laps != null && done > laps) EmitLap(game, T, mine, done, now);
        laps = done;
        return 10;
    }

    static double[] Sectors(double s1, double s2, double lap)
    {
        // el juego da el 2.º sumado al 1.º; 0 = sin dato
        return new[] { s1 > 0 ? Num.Ms(s1) : 0.0, s1 > 0 && s2 > s1 ? Num.Ms(s2 - s1) : 0, s2 > 0 && lap > s2 ? Num.Ms(lap - s2) : 0 };
    }

    void EmitBoard(string game, int count, int mine, Dictionary<int, int> telemetryOf)
    {
        var s = scoring; var t = telemetry;
        var rows = new List<object>();
        for (var i = 0; i < count; i++)
        {
            var o = vehicles + i * ScoringSize;
            int id = s.I32(o), c;
            string tyre = "", model = "";
            double fuel = -1;
            double[] wear = null;
            if (telemetryOf.TryGetValue(id, out c))
            {
                string front = t.Utf8(c + 620, 18), rear = t.Utf8(c + 638, 18);
                tyre = front == rear ? front : front + " / " + rear;
                model = t.Utf8(c + 796, 30); // el modelo («Ferrari 499P»): de ahí sale la marca
                if (t.F64(c + 608) > 0) // gasolina (litros) y goma que queda (%): el juego las da de todos
                {
                    fuel = Num.R(t.F64(c + 524), 1);
                    wear = new double[4];
                    for (var k = 0; k < 4; k++) wear[k] = Num.Whole(t.F64(c + 848 + k * WheelSize + 152) * 100);
                }
            }
            double best = s.F64(o + 144), last = s.F64(o + 168);
            rows.Add(Out.Obj("gap", Num.R(s.F64(o + 244), 3), "gapLaps", s.I32(o + 252), "int", Num.R(s.F64(o + 232), 3), "intLaps", s.I32(o + 240), "stops", s.I16(o + 192),
                "sec", Sectors(s.F64(o + 152), s.F64(o + 160), last), "own", Own(s.F64(o + 128), s.F64(o + 136), s.F32(o + 532), best),
                "id", id, "model", model, "place", s.Byte(o + 199), "name", o == mine ? "RaceLife" : s.Utf8(o + 4, 32), "car", s.Utf8(o + 36, 64), "cls", s.Utf8(o + 200, 32),
                "laps", s.I16(o + 100), "best", Num.Ms(best), "last", Num.Ms(last), "pit", s.Byte(o + 198) != 0, "tyre", tyre, "fuel", fuel, "wear", wear, "me", o == mine, "fin", s.Byte(o + 103),
                "x", Num.R(s.F64(o + 264), 1), "z", Num.R(s.F64(o + 280), 1), "on", On(o), "est", Num.Ms(s.F64(o + 472)), "start", Num.R(s.F64(o + 256), 3)));
        }
        int T;
        var lmu = telemetry == scoring; // lo que rFactor 2 no tiene
        double end = s.F64(info + 76), cur = s.F64(info + 68);
        int max = s.I32(info + 84), num = s.I32(info + 64); // 1-4 prácticas, 5-8 qualy, 9 warmup, 10-13 carrera
        var session = Out.Obj("race", num >= 10, "kind", num >= 10 ? "race" : num == 9 ? "warmup" : num >= 5 ? "quali" : "practice", "laps", max > 0 && max < 10000 ? max : 0,
            "left", end > 0 && end < 200000 ? Math.Max(0, Num.Whole(end - cur)) : -1, "phase", s.Byte(info + 108), "air", Num.R(s.F64(info + 228), 1), "road", Num.R(s.F64(info + 236), 1),
            "rain", Num.Whole(s.F64(info + 220) * 100), "wet", Num.Whole((lmu ? s.F64(info + 332) : (s.F64(info + 268) + s.F64(info + 276)) / 2) * 100), "pen", s.I16(mine + 194));
        // límites de pista: el juego cuenta pasos; se dicen en puntos, como en su marcador
        double step = lmu ? s.Byte(info + 352) : 0;
        if (step > 0 && telemetryOf.TryGetValue(s.I32(mine), out T)) { session["cuts"] = Num.R(t.Byte(T + 765) / step, 2); session["cutsMax"] = Num.R(s.Byte(info + 351) / step, 2); }
        // amarilla: 1 en el sector con amarilla y 11 con la pista limpia (visto en LMU). Solo es para mí si el coche parado lo tengo cerca. La de mi coche: 6 = azul
        var yellow = s.Byte(info + 110) == 1 || s.Byte(info + 111) == 1 || s.Byte(info + 112) == 1;
        if (yellow) session["yellow"] = true;
        Out.Emit("type", "standings", "flag", yellow && Hazard(count, mine, telemetryOf) ? "yellow" : s.Byte(mine + 504) == 6 ? "blue" : "", "game", game, "track", s.Utf8(info, 64), "session", session, "cars", rows);
    }

    /// <summary>Hay un coche parado o casi en pista, de 50 m por detrás de mí a 800 por delante: unos diez segundos a fondo.</summary>
    bool Hazard(int count, int mine, Dictionary<int, int> telemetryOf)
    {
        var s = scoring; var t = telemetry;
        double length = s.F64(info + 88), me = s.F64(mine + 104);
        if (length <= 0) return true; // sin saber dónde va cada uno, mejor avisar
        for (var i = 0; i < count; i++)
        {
            int o = vehicles + i * ScoringSize, T;
            if (o == mine || s.Byte(o + 198) != 0 || !telemetryOf.TryGetValue(s.I32(o), out T)) continue;
            double vx = t.F64(T + 184), vy = t.F64(T + 192), vz = t.F64(T + 200);
            if (vx * vx + vy * vy + vz * vz > 64) continue; // más de 8 m/s
            var ahead = ((s.F64(o + 104) - me) % length + length) % length;
            if (ahead < 800 || ahead > length - 50) return true;
        }
        return false;
    }

    /// <summary>Por qué parte de la vuelta va un coche (0 a 1), en tiempo: en metros, las curvas lentas falsearían los segundos. En la parrilla es negativo.</summary>
    double On(int o)
    {
        double est = scoring.F64(o + 472), length = scoring.F64(info + 88);
        return Num.R(est > 0 ? scoring.F64(o + 464) / est : length > 0 ? scoring.F64(o + 104) / length : 0, 5);
    }

    /// <summary>Los mejores sectores sueltos: el último sale de la mejor vuelta y sus dos primeros sumados.</summary>
    static double[] Own(double s1, double s2, double firstTwo, double best)
    {
        return new[] { s1 > 0 ? Num.Ms(s1) : 0.0, s1 > 0 && s2 > s1 ? Num.Ms(s2 - s1) : 0, firstTwo > 0 && best > firstTwo ? Num.Ms(best - firstTwo) : 0 };
    }

    /// <summary>Los demás coches, cada vez que se refresca la puntuación (5 por segundo): mi posición y las suyas del mismo instante.</summary>
    void EmitRivals(string game, int count, int mine)
    {
        var s = scoring;
        var at = s.F64(info + 68);
        if (at == scored) return;
        scored = at;
        var r = new List<double>();
        for (var i = 0; i < count; i++)
        {
            var o = vehicles + i * ScoringSize;
            if (o == mine) continue;
            r.Add(i); r.Add(Num.R(s.F64(o + 264), 1)); r.Add(Num.R(s.F64(o + 280), 1));
        }
        if (r.Count > 0) Out.Emit("type", "rivals", "game", game, "ts", Num.Ms(at), "p", new[] { Num.R(s.F64(mine + 264), 2), Num.R(s.F64(mine + 280), 2) }, "r", r);
    }

    /// <summary>La vuelta de cada rival: el juego da su velocidad y sus pedales como los míos.</summary>
    void WatchRivals(string game, int count, int mine, Dictionary<int, int> telemetryOf)
    {
        var s = scoring; var t = telemetry;
        var track = s.Utf8(info, 64);
        rivalLaps.Session(track + "|" + s.I32(info + 64));
        var length = s.F64(info + 88);
        for (var i = 0; i < count; i++)
        {
            int o = vehicles + i * ScoringSize, T;
            if (o == mine || !telemetryOf.TryGetValue(s.I32(o), out T)) continue;
            double vx = t.F64(T + 184), vy = t.F64(T + 192), vz = t.F64(T + 200), mps = Math.Sqrt(vx * vx + vy * vy + vz * vz), now = t.F64(T + 12);
            var lap = rivalLaps.Add(s.I32(o), s.I16(o + 100), Num.Ms(s.F64(o + 168)), length, Num.Ms(s.F64(o + 256)), Metres(s.I32(o), s.F64(o + 104), mps, now), now * 1000, mps * 3.6,
                t.F64(T + 388), t.F64(T + 396), t.F64(T + 404), t.I32(T + 352), t.F64(T + 160), t.F64(T + 176), t.F64(T + 356));
            if (lap == null) continue;
            lap["game"] = game; lap["track"] = track; lap["driver"] = s.Utf8(o + 4, 32); lap["car"] = Name(T); lap["cls"] = s.Utf8(o + 200, 32); lap["mine"] = mine < 0 ? "" : s.Utf8(mine + 200, 32);
            lap["cond"] = Conditions(T);
            Out.Emit(lap);
        }
    }

    /// <summary>Con qué se hizo la vuelta: litros, goma que queda (%), compuesto y temperaturas del aire y de la pista. Sin ello no se sabe si dos vueltas se pueden comparar.</summary>
    Dictionary<string, object> Conditions(int T)
    {
        var t = telemetry; var s = scoring;
        double wear = 0;
        for (var k = 0; k < 4; k++) wear += t.F64(T + 848 + k * WheelSize + 152) * 25;
        string front = t.Utf8(T + 620, 18), rear = t.Utf8(T + 638, 18);
        return Out.Obj("fuel", Num.R(t.F64(T + 524), 1), "wear", Num.R(wear, 1), "tyre", front == rear ? front : front + " / " + rear, "air", Num.R(s.F64(info + 228), 1), "road", Num.R(s.F64(info + 236), 1));
    }

    void EmitSample(string game, int T, int mine, double now)
    {
        var t = telemetry; var s = scoring;
        double vx = t.F64(T + 184), vy = t.F64(T + 192), vz = t.F64(T + 200), mps = Math.Sqrt(vx * vx + vy * vy + vz * vz);
        var length = s.F64(info + 88);
        var ld = Metres(s.I32(mine), s.F64(mine + 104), mps, now);
        // la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba. La estimación puede
        // haberse pasado ya de la línea, y esos metros no se suman dos veces: como mucho, el largo del circuito
        var half = length > 0 ? length / 2 : 500;
        if (lapDistance != null)
        {
            if (ld < lapDistance - half) total += length > 0 ? Math.Min(lapDistance.Value, length) : lapDistance.Value;
            else if (ld > lapDistance + half) total -= ld;
        }
        lapDistance = ld;
        var dist = total + ld;
        if (sent != null && dist < sent && sent - dist < 20) dist = sent.Value; // frenando, la estimación puede pasarse unos metros
        sent = dist;
        // lo que explica dónde se va el tiempo: giro de cada rueda (rad/s), grados que va cruzado y ruedas en la hierba, la tierra o la grava
        var w = new double[4];
        var off = 0;
        for (var k = 0; k < 4; k++)
        {
            var o = T + 848 + k * WheelSize;
            w[k] = Num.R(Math.Abs(t.F64(o + 40)), 1);
            var ground = t.Byte(o + 176);
            if (ground >= 2 && ground <= 4) off++;
        }
        Out.Emit("type", "sample", "game", game, "ts", Num.Ms(now), "dist", dist, "x", t.F64(T + 160), "z", t.F64(T + 176), "kmh", mps * 3.6, "gas", t.F64(T + 388), "brake", t.F64(T + 396),
            "steer", t.F64(T + 404), "gear", t.I32(T + 352), "fuel", t.F64(T + 524), "tank", t.F64(T + 608), "rpm", Num.Whole(t.F64(T + 356)),
            "w", w, "off", off, "beta", mps > 1 ? Num.R(Math.Atan2(vx, Math.Abs(vz)) * 180 / Math.PI, 1) : 0);
    }

    /// <summary>El modelo («Ferrari 499P») y no el equipo («AF Corse #50:LM»), para que todas las decoraciones sean el mismo coche. Solo LMU lo da; en rFactor 2 queda el equipo.</summary>
    string Name(int T)
    {
        var model = telemetry == scoring ? telemetry.Utf8(T + 796, 30).Trim() : "";
        return model != "" ? model : telemetry.Utf8(T + 32, 64);
    }

    /// <summary>Ruedas, frenos y combustible. Orden: DI, DD, TI, TD. Las temperaturas vienen en kelvin.</summary>
    void EmitCar(string game, int T)
    {
        var t = telemetry; var s = scoring;
        double[] press = new double[4], wear = new double[4], core = new double[4], brakes = new double[4], inner = new double[4], middle = new double[4], outer = new double[4];
        double[] deepIn = new double[4], deepMid = new double[4], deepOut = new double[4]; // la goma por debajo de la superficie: no sube y baja en cada curva
        var flat = new int[4];
        for (var k = 0; k < 4; k++)
        {
            var w = T + 848 + k * WheelSize;
            press[k] = Num.R(t.F64(w + 120) * 0.145038, 1); // kPa a psi
            wear[k] = Num.R(t.F64(w + 152) * 100, 1); // 100 = nueva
            core[k] = Num.R((t.F64(w + 212) + t.F64(w + 220) + t.F64(w + 228)) / 3 - 273.15, 1); // la media que enseña el juego; la carcasa (w + 204) va unos 2° por encima
            brakes[k] = Num.R(t.F64(w + 24) - 273.15, 0); // también vienen en Kelvin
            double l = Num.R(t.F64(w + 128) - 273.15, 1), r = Num.R(t.F64(w + 144) - 273.15, 1);
            middle[k] = Num.R(t.F64(w + 136) - 273.15, 1);
            outer[k] = k % 2 == 0 ? l : r; inner[k] = k % 2 == 0 ? r : l;
            double dl = Num.R(t.F64(w + 212) - 273.15, 1), dr = Num.R(t.F64(w + 228) - 273.15, 1);
            deepMid[k] = Num.R(t.F64(w + 220) - 273.15, 1);
            deepOut[k] = k % 2 == 0 ? dl : dr; deepIn[k] = k % 2 == 0 ? dr : dl;
            flat[k] = t.Byte(w + 178) != 0 ? 2 : t.Byte(w + 177) != 0 ? 1 : 0; // rueda arrancada o pinchada
        }
        var energy = t == s ? t.F32(T + 776) : 0; // la energía virtual de Hypercar y GT3, de 0 a 1; los demás no la llevan
        Out.Emit("type", "car", "energy", energy > 0 ? (object)Num.R(energy * 100, 2) : null, "hot", t.Byte(T + 541) != 0, "game", game, "car", Name(T), "track", s.Utf8(info, 64), "compound", t.Utf8(T + 620, 18), "fuel", t.F64(T + 524), "tank", t.F64(T + 608), "rpm", Num.Whole(t.F64(T + 356)),
            "press", press, "wear", wear, "core", core, "brakes", brakes, "inner", inner, "middle", middle, "outer", outer, "deepIn", deepIn, "deepMid", deepMid, "deepOut", deepOut, "flat", flat, "damage", new[] { 0, 0, 0, 0, 0 },
            "air", s.F64(info + 228), "road", s.F64(info + 236), "bias", 0);
    }

    void EmitLap(string game, int T, int mine, int done, double now)
    {
        var s = scoring;
        var ms = Math.Max(0, Num.Ms(s.F64(mine + 168))); // 0: anulada por salirse de la pista; hay que decirlo igual, que ha gastado
        var lap = Out.Obj("type", "lap", "game", game, "lap", done, "ms", ms, "car", Name(T), "track", s.Utf8(info, 64));
        // los sectores 1 y 2 vienen acumulados: S1, S2 − S1 y lo que falta hasta el total
        long s1 = Num.Ms(s.F64(mine + 152)), s2 = Num.Ms(s.F64(mine + 160));
        if (s1 > 0 && s2 > s1 && ms > s2) lap["sectors"] = new[] { s1, s2 - s1, ms - s2 };
        // el aviso llega con hasta 0,2 s de retraso: se dice cuándo empezó la vuelta nueva para cortar la anterior justo ahí
        var start = telemetry.F64(T + 24);
        if (start > 0 && start <= now && now - start < 2) lap["at"] = Num.Ms(start);
        Out.Emit(lap);
    }
}
