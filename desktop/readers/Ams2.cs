// Automobilista 2: memoria «$pcars2$» (formato de Project CARS 2). En el juego: Options > System > Shared Memory = «Project CARS 2».
// Posiciones comprobadas con el SharedMemory.h (versión 14) que trae el juego; sin probar con el juego en marcha.
using System;
using System.Collections.Generic;
using System.Linq;

sealed class Ams2 : Reader
{
    const string Game = "Automobilista 2";
    const int Drivers = 28, DriverSize = 100; // ficha del piloto: activo, nombre, posición (68), distancia en la vuelta (80), vueltas (88)
    static readonly string[] Flags = { "", "green", "blue", "white", "last", "red", "yellow", "yellow", "", "repair", "black", "chequered" };

    Shared v;
    int? laps;
    double? lapDistance;
    double total;
    Every rivalsEvery, boardEvery, carEvery;
    readonly RivalLaps rivalLaps = new RivalLaps();
    readonly long[,] held = new long[64, 3]; // último tiempo de cada sector por piloto: el juego los borra al empezar la vuelta

    public override void Close()
    {
        if (v != null) v.Dispose();
        v = null;
        Restart();
    }
    void Restart() { laps = null; lapDistance = null; total = 0; Array.Clear(held, 0, held.Length); }

    string Text(int o) { return v.Utf8(o, 64); }
    string Track() { return (Text(6576) + " " + Text(6640)).Trim(); }

    public override int Step(string game)
    {
        if (v == null && (v = Shared.Open("$pcars2$")) == null) return 1000;
        if (v.U32(8) != 2) return 200; // solo conduciendo: ni menús, ni pausa, ni repetición
        int me = v.I32(20), count = Math.Min(v.I32(24), 64);
        if (me < 0 || me >= 64 || count < 1) return 200;
        var p = Drivers + me * DriverSize;
        double x = v.F32(p + 68), z = v.F32(p + 76), ld = v.F32(p + 80), length = v.F32(6704);
        var done = (int)v.U32(p + 88);

        // la distancia en la vuelta vuelve a cero en la meta: se suma el largo del circuito para que la de la sesión siga creciendo
        if (laps != null && done < laps) Restart(); // sesión nueva
        if (lapDistance != null && length > 0 && ld < lapDistance - length / 2) total += length;
        lapDistance = ld;
        double tank = v.F32(6844), fuel = v.F32(6840) * tank;
        Out.Emit("type", "sample", "game", Game, "ts", Out.Clock.ElapsedMilliseconds, "dist", total + ld, "x", x, "z", z, "kmh", v.F32(6848) * 3.6, "gas", v.F32(6428), "brake", v.F32(6432), "steer", v.F32(6436),
            "gear", v.I32(6876), "fuel", fuel, "tank", tank, "rpm", Num.Whole(v.F32(6852)));

        if (carEvery.Due(300)) EmitCar(fuel);
        if (rivalsEvery.Due(100)) EmitRivals(me, count, x, z);
        if (boardEvery.Due(300)) EmitBoard(me, count);
        WatchRivals(me, count, length);
        if (laps != null && done > laps) EmitLap(me, done);
        laps = done;
        return 10;
    }

    void EmitCar(double fuel)
    {
        // el juego da cada banda por izquierda, centro y derecha: en las ruedas izquierdas (0 y 2) la de dentro es la derecha
        double[] left = v.Row(20584, 4), right = v.Row(20616, 4);
        Out.Emit("type", "car", "game", Game, "car", Text(6444), "track", Track(), "compound", Text(19388), "fuel", fuel, "rpm", Num.Whole(v.F32(6852)), "core", v.Row(7072, 4),
            "wear", v.Row(7136, 4).Select(w => Num.R((1 - w) * 100, 1)), // el juego da 0 = nueva
            "press", v.Row(7372, 4), "brakes", v.Row(7184, 4), "inner", new[] { right[0], left[1], right[2], left[3] }, "middle", v.Row(20600, 4), "outer", new[] { left[0], right[1], left[2], right[3] },
            "damage", new int[0], // no dice por dónde está el golpe: mejor «sin datos» que «sin daños»
            "air", v.F32(7292), "road", v.F32(7296), "bias", Math.Max(0, v.F32(19380)));
    }

    void EmitRivals(int me, int count, double x, double z)
    {
        var r = new List<double>();
        for (var i = 0; i < count; i++)
        {
            var o = Drivers + i * DriverSize;
            if (i == me || v.Byte(o) == 0) continue;
            r.Add(i); r.Add(Num.R(v.F32(o + 68), 1)); r.Add(Num.R(v.F32(o + 76), 1));
        }
        if (r.Count > 0) Out.Emit("type", "rivals", "game", Game, "ts", Out.Clock.ElapsedMilliseconds, "p", new[] { Num.R(x, 2), Num.R(z, 2) }, "r", r);
    }

    /// <summary>La vuelta de cada rival: el juego da dónde está y a qué velocidad va, no sus pedales.</summary>
    void WatchRivals(int me, int count, double length)
    {
        rivalLaps.Session(Track() + "|" + v.U32(12));
        for (var i = 0; i < count; i++)
        {
            var o = Drivers + i * DriverSize;
            if (i == me || v.Byte(o) == 0) continue;
            var lap = rivalLaps.Add(i, (int)v.U32(o + 88), Num.Ms(v.F32(9200 + i * 4)), length, 0, v.F32(o + 80), Out.Clock.ElapsedMilliseconds, v.F32(10800 + i * 4) * 3.6, 0, 0, 0, 0, v.F32(o + 68), v.F32(o + 76), 0);
            if (lap == null) continue;
            lap["game"] = Game; lap["track"] = Track(); lap["driver"] = Text(o + 1); lap["car"] = Text(11056 + i * 64); lap["cls"] = Text(15152 + i * 64); lap["mine"] = Text(15152 + me * 64);
            Out.Emit(lap);
        }
    }

    /// <summary>La clasificación. El juego solo dice el compuesto de tu coche, no el de los rivales.</summary>
    void EmitBoard(int me, int count)
    {
        // sesión (1 prácticas, 3 qualy, 4 formación, 5 carrera) y cómo acabé (3 en meta, 4 descalificado, 5 y 6 abandono)
        uint session = v.U32(12), state = v.U32(16), highest = v.U32(6800);
        var kind = session == 3 ? "quali" : session == 4 || session == 5 ? "race" : "";
        var cars = new List<object>();
        for (var i = 0; i < count; i++)
        {
            var o = Drivers + i * DriverSize;
            if (v.Byte(o) == 0) continue;
            long[] sec = new long[3], own = new long[3];
            for (var k = 0; k < 3; k++)
            {
                double t = v.F32(7408 + k * 256 + i * 4);
                if (t > 0) held[i, k] = Num.Ms(t);
                sec[k] = held[i, k];
                own[k] = Math.Max(0, Num.Ms(v.F32(8176 + k * 256 + i * 4)));
            }
            cars.Add(Out.Obj("id", i, "place", v.U32(o + 84), "name", i == me ? "RaceLife" : Text(o + 1), "car", Text(11056 + i * 64), "cls", Text(15152 + i * 64), "laps", v.U32(o + 88),
                "best", Num.Ms(v.F32(8944 + i * 4)), "last", Num.Ms(v.F32(9200 + i * 4)), "pit", v.U32(9776 + i * 4) != 0, "sec", sec, "own", own, "tyre", i == me ? Text(19388) : "", "me", i == me,
                "fin", i != me ? 0 : state == 3 ? 1 : state == 4 ? 3 : state >= 5 ? 2 : 0, "x", Num.R(v.F32(o + 68), 1), "z", Num.R(v.F32(o + 76), 1), "on", v.F32(6704) > 0 ? (object)Num.R(v.F32(o + 80) / v.F32(6704), 5) : null));
        }
        // por tiempo quedan milisegundos; a vueltas, el juego dice cuántas son
        var timed = v.F32(20576) > 0;
        double left = v.F32(6740);
        var info = Out.Obj("race", kind == "race", "kind", kind == "" ? "practice" : kind, "laps", timed ? 0 : v.U32(6572), "left", timed && left >= 0 ? Num.Whole(left / 1000) : -1, "phase", session == 4 ? 3 : 5,
            "air", Num.R(v.F32(7292), 1), "road", Num.R(v.F32(7296), 1));
        Out.Emit("type", "standings", "flag", highest < Flags.Length ? Flags[highest] : "", "game", Game, "kind", kind, "session", info, "track", Track(), "cars", cars);
    }

    void EmitLap(int me, int done)
    {
        var ms = Math.Max(0, Num.Ms(v.F32(6720))); // última vuelta, en segundos; -1 si no vale: se dice con 0
        var lap = Out.Obj("type", "lap", "game", Game, "lap", done, "ms", ms, "car", Text(6444), "track", Track());
        long s1 = held[me, 0], s2 = held[me, 1];
        if (s1 > 0 && s2 > 0 && ms > s1 + s2) lap["sectors"] = new[] { s1, s2, ms - s1 - s2 };
        Out.Emit(lap);
    }
}
