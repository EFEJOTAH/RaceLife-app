// Las vueltas de los rivales, muestra a muestra. Cuando uno mejora su tiempo en la sesión, su vuelta entera va a la app, que guarda las más rápidas.
using System;
using System.Collections.Generic;

sealed class RivalLaps
{
    const int GapMs = 45; // unas 20 muestras por segundo bastan para comparar
    const int WaitMs = 3000; // algunos juegos escriben el tiempo de la vuelta un poco después de la meta

    sealed class Car
    {
        public List<double[]> Lap = new List<double[]>(), Done;
        public int Laps;
        public long Last, Was, Best;
        public double DoneAt;
        public bool Counted;
    }

    readonly Dictionary<int, Car> cars = new Dictionary<int, Car>();
    string key;
    long session;

    /// <summary>Otra sesión u otro circuito: se empieza de cero.</summary>
    public void Session(string now)
    {
        if (now == key) return;
        key = now;
        cars.Clear();
        session = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
    }

    /// <summary>
    /// Una muestra: metros dentro de la vuelta, reloj de la sesión (ms), km/h, gas, freno, volante, marcha, x, z y vueltas del motor (0 = el juego no lo da).
    /// Devuelve el aviso, a falta de decir de quién es, si con ella se cierra la mejor vuelta de ese coche.
    /// </summary>
    public Dictionary<string, object> Add(int id, int laps, long last, double length, params double[] f)
    {
        Car c;
        if (length <= 0 || f[0] < 0) return null;
        if (!cars.TryGetValue(id, out c)) cars[id] = c = new Car { Laps = laps, Last = last };
        var n = c.Lap.Count;
        var before = n > 0 ? c.Lap[n - 1] : null;
        if (laps < c.Laps || (before != null && f[1] < before[1])) { cars.Remove(id); return null; } // la sesión se ha reiniciado
        if (laps > c.Laps) { c.Counted = true; c.Was = c.Last; c.Laps = laps; }
        c.Last = last;
        if (before != null && f[1] - before[1] < GapMs) return null;

        if (before != null && f[0] < before[0] - length / 2)
        {
            // ha cruzado la meta entre estas dos muestras: con su velocidad se sabe cuándo, y las dos vueltas acaban y empiezan justo en la línea
            double left = Math.Max(0, length - before[0]), cross = before[1] + (f[1] - before[1]) * (left + f[0] > 0 ? left / (left + f[0]) : 0);
            c.Lap.Add(At(before, length, cross));
            c.Done = Math.Abs(c.Lap[0][0]) < length * 0.03 && before[0] > length * 0.97 ? c.Lap : null; // solo si la hemos visto entera
            c.DoneAt = f[1];
            c.Lap = new List<double[]> { At(f, 0, cross) };
        }
        if (c.Lap.Count == 0 || f[0] > c.Lap[c.Lap.Count - 1][0]) c.Lap.Add(f);

        Dictionary<string, object> lap = null;
        var late = f[1] - c.DoneAt > WaitMs;
        if (c.Done != null && c.Counted && (last != c.Was || late))
        {
            if (last > 0 && (c.Best == 0 || last < c.Best)) { c.Best = last; lap = Out.Obj("type", "rivalLap", "session", session, "id", id, "ms", last, "f", Flat(c.Done)); }
            c.Done = null; c.Counted = false;
        }
        else if (late) { c.Done = null; c.Counted = false; }
        return lap;
    }

    static double[] At(double[] f, double dist, double time) { var a = (double[])f.Clone(); a[0] = dist; a[1] = time; return a; }

    static List<double> Flat(List<double[]> lap)
    {
        var digits = new[] { 1, 0, 1, 2, 2, 3, 0, 2, 2, 0 };
        var flat = new List<double>(lap.Count * digits.Length);
        foreach (var f in lap) for (var k = 0; k < digits.Length; k++) flat.Add(Num.Clean(f[k], digits[k]));
        return flat;
    }
}
