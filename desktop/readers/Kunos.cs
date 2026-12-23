// Assetto Corsa, Competizione y Rally (acpmf_*) y EVO (acevo_pmf_*). Los desplazamientos de Rally están comprobados con el juego real;
// los de AC y ACC salen de su documentación y los de EVO, de su estructura publicada: sin verificar con el juego.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

sealed class Kunos : Reader
{
    const string AC = "Assetto Corsa", ACC = "Assetto Corsa Competizione", Rally = "Assetto Corsa Rally", Evo = "Assetto Corsa EVO";
    static readonly Dictionary<int, string> Flags = new Dictionary<int, string> { { 1, "blue" }, { 2, "yellow" }, { 3, "black" }, { 4, "white" }, { 5, "chequered" }, { 7, "green" }, { 8, "repair" } };

    sealed class Physics { public double Kmh, Fuel, Gas, Brake, Steer, Tyre, Beta; public int Gear, Rpm; public double[] Wheels, Damage; }

    // cada memoria se abre una sola vez por partida: abrirla en cada lectura limitaba las muestras por segundo
    readonly Dictionary<string, Shared> maps = new Dictionary<string, Shared>();
    string current;
    Every carEvery, rivalsEvery;
    int me; // mi casilla entre los coches de la carrera (ACC)
    int? laps;
    // tramo de Rally en marcha
    int clock, stages, pending;
    long frozenAt = -1, pendingAt;
    bool frozenSent, finished;
    string lastText, car, track;
    // EVO no da la distancia: se suma lo recorrido
    double travelled, evoX, evoZ;
    bool evoStarted;

    Shared Map(string name)
    {
        Shared m;
        if (!maps.TryGetValue(name, out m) && (m = Shared.Open(name)) != null) maps[name] = m;
        return m;
    }

    public override void Close()
    {
        // se cerró Rally a mitad de tramo, o justo tras reiniciarlo: ese intento también cuenta
        if (current == Rally && pending > 0) StageEnd(pending, false);
        else if (current == Rally && clock > 5000 && !finished) StageEnd(clock, false);
        foreach (var m in maps.Values) m.Dispose();
        maps.Clear();
        current = null; me = 0; laps = null;
        clock = stages = pending = 0; frozenAt = -1; frozenSent = finished = false; lastText = car = track = null;
        travelled = 0; evoStarted = false;
    }

    public override int Step(string game)
    {
        if (current != null && current != game) Close();
        current = game;
        if (pending > 0 && Out.Clock.ElapsedMilliseconds - pendingAt > 3000) { StageEnd(pending, false); pending = 0; }
        if (game == Evo) StepEvo(); else StepClassic(game);
        return 10;
    }

    void StageEnd(int ms, bool frozen)
    {
        var o = Out.Obj("type", "stageEnd", "game", Rally, "ms", ms, "car", car, "track", track);
        if (frozen) o["reason"] = "frozen";
        Out.Emit(o);
    }

    void StepClassic(string game)
    {
        var g = Map("acpmf_graphics");
        if (g == null) return;
        var rally = game == Rally;
        // en AC y ACC solo cuenta lo que se conduce: ni repetición, ni pausa, ni menús (2 = en marcha)
        var live = rally || g.I32(4) == 2;
        // x, altura y z del coche: en AC desde el byte 252; en Rally, desde el 256; ACC guarda ahí los 60 coches de la carrera
        var at = game == AC ? 252 : 256;
        if (game == ACC)
        {
            var id = g.I32(1216); // identificador del coche del jugador
            if (g.I32(976 + me * 4) != id) for (var i = 0; i < 60; i++) if (g.I32(976 + i * 4) == id) { me = i; break; }
            at += me * 12;
        }
        var pv = Map("acpmf_physics");
        var p = pv == null ? new Physics() : ReadPhysics(pv);
        if (pv != null && live) EmitCar(pv, game);
        // cronómetro del tramo que enseña Rally: cronometra la traza igual que el juego (sin la espera de salida ni lo rodado tras la meta)
        var now = rally ? ParseTime(g.Utf16(12, 30)) : 0;
        if (live)
        {
            var o = Sample(game, p, g.F32(156), g.F32(at), g.F32(at + 8));
            o["sector"] = g.I32(164); o["lastSector"] = g.I32(168); o["clock"] = now;
            Out.Emit(o);
            if (game == ACC) EmitRivals(g, game, 256, me);
        }
        if (rally) StepStage(g, now, p.Kmh);
        else if (live)
        {
            var done = g.I32(132); // vueltas completadas
            // AC clásico da sus vueltas por UDP
            if (game == ACC && laps != null && done > laps && g.I32(144) > 0) EmitLap(game, done, g.I32(144));
            laps = done;
        }
    }

    void StepStage(Shared g, int now, double kmh)
    {
        var s = Map("acpmf_static");
        if (s != null) { var name = s.Utf16(68, 66); if (name != "") { car = name; track = s.Utf16(134, 66); } }
        // el cronómetro vuelve a cero: se reinició o se abandonó. Se espera 3 s por si era el final del tramo, que se registra aparte
        if (clock > 5000 && now < clock - 2000)
        {
            if (finished) finished = false; else { pending = clock; pendingAt = Out.Clock.ElapsedMilliseconds; }
        }
        // cronómetro quieto 3 s con el coche parado: ha terminado el tramo (o hay una pausa; la app lo decide por la distancia recorrida)
        if (!finished && now > 5000 && now == clock && kmh < 1)
        {
            if (frozenAt < 0) frozenAt = Out.Clock.ElapsedMilliseconds;
            else if (!frozenSent && Out.Clock.ElapsedMilliseconds - frozenAt >= 3000) { StageEnd(now, true); frozenSent = true; }
        }
        else { frozenAt = -1; frozenSent = false; }
        clock = now;
        // en un tramo no hay vueltas: al terminarlo el juego rellena el texto «último tiempo»
        var text = g.Utf16(42, 30);
        if (lastText != null && text != "" && text != lastText)
        {
            stages++;
            var ms = ParseTime(text);
            if (ms > 0) { finished = true; pending = 0; EmitLap(Rally, stages, ms); }
        }
        lastText = text;
    }

    void EmitLap(string game, int lap, int ms)
    {
        var s = Map("acpmf_static");
        Out.Emit("type", "lap", "game", game, "lap", lap, "ms", ms, "car", s == null ? null : s.Utf16(68, 66), "track", s == null ? null : s.Utf16(134, 66));
    }

    void StepEvo()
    {
        var g = Map("acevo_pmf_graphics"); var pv = Map("acevo_pmf_physics");
        if (g == null || pv == null) return;
        // el coche del jugador entre los 60: el que tiene su mismo identificador
        long a = g.I64(24), b = g.I64(32);
        var ix = 0;
        for (var i = 0; i < 60; i++) if (g.I64(3944 + i * 16) == a && g.I64(3952 + i * 16) == b) { ix = i; break; }
        double x = g.F32(3124 + ix * 12), z = g.F32(3132 + ix * 12);
        if (evoStarted) { var d = Math.Sqrt((x - evoX) * (x - evoX) + (z - evoZ) * (z - evoZ)); if (d < 100) travelled += d; }
        evoX = x; evoZ = z; evoStarted = true;
        EmitCar(pv, Evo);
        Out.Emit(Sample(Evo, ReadPhysics(pv), travelled, x, z));
        EmitRivals(g, Evo, 3124, ix);
        var done = g.I32(2384);
        if (laps != null && done > laps && g.I32(2396) > 0) Out.Emit("type", "lap", "game", Evo, "lap", done, "ms", g.I32(2396), "car", g.Utf8(3086, 33), "track", EvoTrack() ?? "");
        laps = done;
    }

    string EvoTrack()
    {
        var s = Map("acevo_pmf_static");
        return s == null ? null : (s.Utf8(136, 33) + " " + s.Utf8(169, 33)).Trim();
    }

    static Dictionary<string, object> Sample(string game, Physics p, double dist, double x, double z)
    {
        return Out.Obj("type", "sample", "game", game, "ts", Out.Clock.ElapsedMilliseconds, "dist", dist, "x", x, "z", z, "kmh", p.Kmh, "gas", p.Gas, "brake", p.Brake,
            "gear", p.Gear, "steer", p.Steer, "fuel", p.Fuel, "rpm", p.Rpm, "tyre", p.Tyre, "w", p.Wheels, "beta", p.Beta, "dmg", p.Damage);
    }

    /// <summary>El juego puede estar escribiendo mientras leemos: vale cuando dos lecturas seguidas coinciden (si en 4 intentos no, la última).</summary>
    static Physics ReadPhysics(Shared v)
    {
        byte[] b = v.Bytes(0, 32);
        for (var t = 0; t < 4; t++) { var again = v.Bytes(0, 32); var same = b.SequenceEqual(again); b = again; if (same) break; }
        var p = new Physics
        {
            Gas = BitConverter.ToSingle(b, 4), Brake = BitConverter.ToSingle(b, 8), Fuel = BitConverter.ToSingle(b, 12), Gear = BitConverter.ToInt32(b, 16) - 1,
            Rpm = BitConverter.ToInt32(b, 20), Steer = BitConverter.ToSingle(b, 24), Kmh = BitConverter.ToSingle(b, 28),
            Tyre = (v.F32(152) + v.F32(156) + v.F32(160) + v.F32(164)) / 4, // temperatura media del núcleo de los cuatro neumáticos
            // lo que explica un trompo, un bloqueo o un golpe: giro de las ruedas, ángulo entre hacia dónde mira el coche y hacia dónde va, y daños
            Wheels = v.Row(104, 4, 1), Damage = v.Row(224, 5, 1),
        };
        double vx = v.F32(32), vz = v.F32(40);
        if (Math.Abs(vx) + Math.Abs(vz) > 1)
        {
            var beta = (v.F32(208) + Math.Atan2(vx, vz)) * 180 / Math.PI;
            p.Beta = Num.R(beta > 180 ? beta - 360 : beta < -180 ? beta + 360 : beta, 1);
        }
        return p;
    }

    /// <summary>Ruedas, frenos, temperaturas y daños, para que la radio pueda contestar: dos veces por segundo bastan.</summary>
    void EmitCar(Shared v, string game)
    {
        if (!carEvery.Due(500)) return;
        string who = null, where = null, compound = null, flag = "";
        if (game == Evo)
        {
            var g = Map("acevo_pmf_graphics");
            if (g != null)
            {
                who = g.Utf8(3086, 33);
                // compuesto de cada rueda: un texto cada 256 bytes desde el 256 (delantera izquierda, delantera derecha, trasera izquierda, trasera derecha)
                string front = g.Utf8(256, 33), rear = g.Utf8(768, 33);
                if (front != "" && rear != "") compound = front == rear ? front : "delante " + front + ", detrás " + rear;
            }
            where = EvoTrack();
        }
        else
        {
            var s = Map("acpmf_static"); var g = Map("acpmf_graphics");
            if (s != null) { who = s.Utf16(68, 66); where = s.Utf16(134, 66); }
            if (g != null) { compound = g.Utf16(176, 66); flag = Flag(g, game); }
        }
        Out.Emit("type", "car", "game", game, "flag", flag, "car", who, "track", where, "compound", compound, "fuel", v.Row(12, 1)[0], "rpm", v.I32(20), "press", v.Row(88, 4),
            "wear", v.Row(120, 4), "core", v.Row(152, 4), "damage", v.Row(224, 5), "air", v.Row(288, 1)[0], "road", v.Row(292, 1)[0], "brakes", v.Row(348, 4),
            "inner", v.Row(368, 4), "middle", v.Row(384, 4), "outer", v.Row(400, 4), "bias", v.Row(564, 1)[0]);
    }

    /// <summary>La bandera que me enseñan: AC en el byte 268; ACC en el 1224, más sus banderas de pista. Rally no la documenta.</summary>
    static string Flag(Shared g, string game)
    {
        string own;
        if (game == AC) return Flags.TryGetValue(g.I32(268), out own) ? own : "";
        if (game != ACC) return "";
        if (g.I32(1528) == 1) return "red";
        if (g.I32(1524) == 1) return "chequered";
        if (Flags.TryGetValue(g.I32(1224), out own)) return own;
        return g.I32(1500) == 1 ? "yellow" : g.I32(1516) == 1 ? "white" : g.I32(1520) == 1 ? "green" : "";
    }

    /// <summary>Los demás coches como casilla, x, z, seguidos: el aviso de coche al lado los necesita a 10 Hz.</summary>
    void EmitRivals(Shared v, string game, int first, int mine)
    {
        if (!rivalsEvery.Due(100)) return;
        double px = v.F32(first + mine * 12), pz = v.F32(first + mine * 12 + 8);
        if (double.IsNaN(px) || double.IsNaN(pz)) return;
        var r = new List<double>();
        for (var i = 0; i < 60; i++)
        {
            double x = v.F32(first + i * 12), z = v.F32(first + i * 12 + 8);
            if (i == mine || double.IsNaN(x) || double.IsNaN(z) || (x == 0 && z == 0)) continue;
            r.Add(i); r.Add(Num.R(x, 1)); r.Add(Num.R(z, 1));
        }
        if (r.Count > 0) Out.Emit("type", "rivals", "game", game, "ts", Out.Clock.ElapsedMilliseconds, "p", new[] { Num.R(px, 2), Num.R(pz, 2) }, "r", r);
    }

    /// <summary>«01:00.878» o «1:02:03.456» a milisegundos.</summary>
    static int ParseTime(string t)
    {
        var m = Regex.Match(t, @"^(?:(\d+):)?(\d+):(\d+)\.(\d+)$");
        if (!m.Success) return 0;
        int h;
        int.TryParse(m.Groups[1].Value, out h);
        return (h * 3600 + int.Parse(m.Groups[2].Value) * 60 + int.Parse(m.Groups[3].Value)) * 1000 + int.Parse(m.Groups[4].Value.PadRight(3, '0').Substring(0, 3));
    }
}
