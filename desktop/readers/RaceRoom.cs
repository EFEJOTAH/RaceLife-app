// RaceRoom («$R3E»). Posiciones de r3e.h, versión 3 (empaquetado de 1 byte). Sin verificar con el juego real.
using System;
using System.Collections.Generic;

sealed class RaceRoom : Reader
{
    const string Game = "RaceRoom";
    static readonly string[] Tyres = { "Principal", "Alternativo", "Blando", "Medio", "Duro" };
    static string Tyre(int i) { return i >= 0 && i < Tyres.Length ? Tyres[i] : ""; }

    Shared v;
    int? laps;
    double? time, lapDistance;
    double total;
    Every boardEvery;
    readonly RivalLaps rivalLaps = new RivalLaps();

    public override void Close()
    {
        if (v != null) v.Dispose();
        v = null; laps = null; time = lapDistance = null; total = 0;
    }

    string Track() { return (v.Utf8(600, 64) + " " + v.Utf8(664, 64)).Trim(); }

    public override int Step(string game)
    {
        if (v == null && (v = Shared.Open("$R3E")) == null) return 1000;
        // fuera de la pista (pausa, menús o repetición) no hay nada que registrar
        if (v.I32(0) != 3 || v.I32(20) > 0 || v.I32(24) > 0 || v.I32(28) > 0) { laps = null; return 500; }
        var now = v.F64(48);  // reloj de la simulación (s)
        double ld = v.F32(1040); // distancia dentro de la vuelta (m); -1 si no hay
        if (now == time || ld < 0) return 10; // el juego aún no ha escrito nada nuevo
        time = now;

        // la distancia de la sesión crece sin parar: al cruzar la meta se suma lo que medía la vuelta que acaba
        double length = v.F32(736), half = length > 0 ? length / 2 : 500;
        if (lapDistance != null) { if (ld < lapDistance - half) total += lapDistance.Value; else if (ld > lapDistance + half) total -= ld; }
        lapDistance = ld;

        var car = "RaceRoom modelo " + v.I32(1268);
        Out.Emit("type", "sample", "game", Game, "ts", Num.Ms(now), "dist", total + ld, "x", v.F64(56), "z", v.F64(72), "kmh", v.F32(1392) * 3.6, "gas", Math.Max(0, v.F32(1500)), "brake", Math.Max(0, v.F32(1508)),
            "steer", v.F32(1524), "gear", v.I32(1408) < -1 ? 0 : v.I32(1408), "fuel", v.F32(1456), "rpm", Num.Whole(v.F32(1396) * 9.5493));
        if (boardEvery.Due(300)) EmitBoard();
        WatchRivals(length, now * 1000);

        var done = v.I32(1028);
        if (laps != null && done > laps) EmitLap(done, car);
        laps = done;
        return 10;
    }

    void EmitLap(int done, string car)
    {
        var ms = Math.Max(0, Num.Ms(v.F32(1084))); // tiempo de la vuelta anterior; negativo si no es válido: se dice con 0
        var lap = Out.Obj("type", "lap", "game", Game, "lap", done, "ms", ms, "car", car, "track", Track());
        // r3e.h no aclara si los sectores vienen sueltos o acumulados desde la salida: se reconoce por cuál cuadra con el tiempo
        long a = Num.Ms(v.F32(1088)), b = Num.Ms(v.F32(1092)), c = Num.Ms(v.F32(1096));
        if (a > 0 && b > a && Math.Abs(c - ms) < 50) lap["sectors"] = new[] { a, b - a, ms - b };
        else if (a > 0 && b > 0 && c > 0 && Math.Abs(a + b + c - ms) < 50) lap["sectors"] = new[] { a, b, ms - a - b };
        Out.Emit(lap);
    }

    /// <summary>La vuelta de cada rival: el juego da dónde está y a qué velocidad va, no sus pedales.</summary>
    void WatchRivals(double length, double now)
    {
        int at = v.I32(8), size = v.I32(12);
        if (at <= 0 || size < 272 || at + 4 > v.Size) return;
        var n = v.I32(at);
        if (n <= 0 || n > 128 || at + 4L + (long)n * size > v.Size) return;
        rivalLaps.Session(Track() + "|" + v.I32(780));
        double mx = v.F64(56), mz = v.F64(72);
        var mine = "";
        for (var i = 0; i < n; i++) if (Mine(at + 4 + i * size, mx, mz)) mine = v.I32(at + 4 + i * size + 68).ToString();
        for (var i = 0; i < n; i++)
        {
            var o = at + 4 + i * size;
            if (Mine(o, mx, mz)) continue;
            var lap = rivalLaps.Add(v.I32(o + 92), v.I32(o + 164), Num.Ms(v.F32(o + 196)), length, 0, v.F32(o + 140), now, v.F32(o + 252) * 3.6, 0, 0, 0, 0, v.F32(o + 148), v.F32(o + 156), 0);
            if (lap == null) continue;
            lap["game"] = Game; lap["track"] = Track(); lap["driver"] = v.Utf8(o, 64); lap["car"] = "RaceRoom modelo " + v.I32(o + 72); lap["cls"] = v.I32(o + 68).ToString(); lap["mine"] = mine;
            Out.Emit(lap);
        }
    }

    bool Mine(int o, double x, double z) { return Math.Abs(v.F32(o + 148) - x) < 3 && Math.Abs(v.F32(o + 156) - z) < 3; }

    /// <summary>La clasificación: el juego dice dónde empieza la parrilla y cuánto ocupa cada piloto.</summary>
    void EmitBoard()
    {
        int at = v.I32(8), size = v.I32(12);
        if (at <= 0 || size < 272 || at + 4 > v.Size) return;
        var n = v.I32(at);
        if (n <= 0 || n > 128 || at + 4L + (long)n * size > v.Size) return;
        var cars = new List<object>();
        double mx = v.F64(56), mz = v.F64(72), length = v.F32(736);
        for (var i = 0; i < n; i++)
        {
            var o = at + 4 + i * size;
            string front = Tyre(v.I32(o + 264)), rear = Tyre(v.I32(o + 268));
            double x = v.F32(o + 148), z = v.F32(o + 156);
            var status = v.I32(o + 128); // 1 en meta, 2 abandono, 4 no sale, 5 descalificado
            var me = Math.Abs(x - mx) < 3 && Math.Abs(z - mz) < 3;
            cars.Add(Out.Obj("id", v.I32(o + 92), "place", v.I32(o + 132), "name", me ? "RaceLife" : v.Utf8(o, 64), "car", "modelo " + v.I32(o + 72), "cls", "", "laps", v.I32(o + 164),
                "best", Num.Ms(v.F32(o + 208)), "last", Num.Ms(v.F32(o + 196)), "pit", v.I32(o + 224) == 1, "tyre", front == rear || rear == "" || front == "" ? front : front + " / " + rear,
                "me", me, "x", Num.R(x, 1), "z", Num.R(z, 1), "fin", status == 1 ? 1 : status == 2 || status == 4 ? 2 : status == 5 ? 3 : 0,
                "on", length > 0 ? (object)Num.R(v.F32(o + 140) / length, 5) : null));
        }
        Func<int, bool> waving = o => v.I32(o) == 1; // las banderas de r3e.h, desde el byte 932
        var flag = waving(968) ? "black" : waving(976) ? "chequered" : waving(932) ? "yellow" : waving(964) ? "blue" : waving(980) ? "white" : waving(972) ? "green" : "";
        var session = v.I32(780);
        Out.Emit("type", "standings", "flag", flag, "game", Game, "kind", session == 1 ? "quali" : session == 2 ? "race" : "", "over", v.I32(796) == 6, "track", Track(), "cars", cars);
    }
}
