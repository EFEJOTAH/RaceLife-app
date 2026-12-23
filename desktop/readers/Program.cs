// Lector de los simuladores: mira qué juego está abierto, lee su memoria compartida y escribe una línea JSON por dato (UTF-8) para la app.
// Un solo programa pequeño para todos los juegos; con ninguno abierto solo mira la lista de procesos una vez por segundo.
// Se compila al empaquetar con el csc.exe que trae Windows (C# 5): node build-reader.mjs
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

/// <summary>Un juego (o familia) y cómo leerlo.</summary>
abstract class Reader
{
    /// <summary>Una lectura. Devuelve los milisegundos que se puede esperar hasta la siguiente.</summary>
    public abstract int Step(string game);
    /// <summary>El juego se ha cerrado: se suelta su memoria (abierta por nosotros, seguiría enseñando los últimos datos).</summary>
    public abstract void Close();
}

/// <summary>Una memoria compartida abierta por su nombre.</summary>
sealed class Shared : IDisposable
{
    readonly MemoryMappedFile file;
    readonly MemoryMappedViewAccessor view;
    Shared(MemoryMappedFile f) { file = f; view = f.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read); }

    /// <summary>Las pruebas usan memorias con otro nombre: con el de verdad, la app abierta leería sus datos falsos y los guardaría como tuyos.</summary>
    static readonly string fake = Environment.GetEnvironmentVariable("RACELIFE_FAKE");

    public static Shared Open(string name)
    {
        if (fake != null) name = fake + name.Replace(@"Local\", "");
        MemoryMappedFile f = null;
        try { f = MemoryMappedFile.OpenExisting(name, MemoryMappedFileRights.Read); return new Shared(f); }
        catch (Exception) { if (f != null) f.Dispose(); return null; }
    }
    public long Size { get { return view.Capacity; } }
    public int I32(long o) { return view.ReadInt32(o); }
    public uint U32(long o) { return view.ReadUInt32(o); }
    public long I64(long o) { return view.ReadInt64(o); }
    public short I16(long o) { return view.ReadInt16(o); }
    public byte Byte(long o) { return view.ReadByte(o); }
    public float F32(long o) { return view.ReadSingle(o); }
    public double F64(long o) { return view.ReadDouble(o); }
    public byte[] Bytes(long o, int n) { var b = new byte[n]; view.ReadArray(o, b, 0, n); return b; }
    public string Utf8(long o, int n) { return Text(Encoding.UTF8, o, n); }
    public string Utf16(long o, int n) { return Text(Encoding.Unicode, o, n); }
    string Text(Encoding e, long o, int n)
    {
        var s = e.GetString(Bytes(o, n));
        var end = s.IndexOf('\0');
        return (end < 0 ? s : s.Substring(0, end)).Trim();
    }
    /// <summary>`n` valores seguidos, redondeados; lo que no es un número vale 0.</summary>
    public double[] Row(long o, int n, int digits = 2)
    {
        var r = new double[n];
        for (var i = 0; i < n; i++) r[i] = Num.Clean(F32(o + 4 * i), digits);
        return r;
    }
    public void Dispose() { view.Dispose(); file.Dispose(); }
}

static class Num
{
    public static double R(double v, int digits) { return Math.Round(v, digits); }
    public static double Clean(double v, int digits) { return double.IsNaN(v) || double.IsInfinity(v) ? 0 : Math.Round(v, digits); }
    /// <summary>Al entero más cercano; lo que no es un número vale 0.</summary>
    public static long Whole(double v) { return double.IsNaN(v) || Math.Abs(v) > 9e15 ? 0 : (long)Math.Round(v); }
    /// <summary>Segundos a milisegundos.</summary>
    public static long Ms(double seconds) { return Whole(seconds * 1000); }
}

static class Out
{
    static readonly StreamWriter To = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
    static readonly StringBuilder line = new StringBuilder();
    public static readonly Stopwatch Clock = Stopwatch.StartNew(); // reloj propio: da el tiempo entre muestras con precisión

    /// <summary>Un objeto JSON: clave, valor, clave, valor…</summary>
    public static Dictionary<string, object> Obj(params object[] pairs)
    {
        var d = new Dictionary<string, object>(pairs.Length / 2);
        for (var i = 0; i < pairs.Length; i += 2) d[(string)pairs[i]] = pairs[i + 1];
        return d;
    }
    public static void Emit(params object[] pairs) { Emit(Obj(pairs)); }
    public static void Emit(Dictionary<string, object> o)
    {
        line.Length = 0;
        Write(o);
        try { To.WriteLine(line.ToString()); }
        catch (IOException) { Environment.Exit(0); } // la app se ha cerrado
    }
    static void Write(object v)
    {
        if (v == null) { line.Append("null"); return; }
        var s = v as string;
        if (s != null) { Quote(s); return; }
        if (v is bool) { line.Append((bool)v ? "true" : "false"); return; }
        if (v is float || v is double)
        {
            var d = Convert.ToDouble(v);
            if (double.IsNaN(d) || double.IsInfinity(d)) line.Append("null"); // JSON no tiene NaN: con él se perdería la línea entera
            else line.Append(v is float ? ((float)v).ToString("R", CultureInfo.InvariantCulture) : d.ToString("R", CultureInfo.InvariantCulture));
            return;
        }
        var map = v as Dictionary<string, object>;
        if (map != null)
        {
            line.Append('{');
            var first = true;
            foreach (var p in map) { if (!first) line.Append(','); first = false; Quote(p.Key); line.Append(':'); Write(p.Value); }
            line.Append('}');
            return;
        }
        var list = v as IEnumerable;
        if (list != null)
        {
            line.Append('[');
            var first = true;
            foreach (var x in list) { if (!first) line.Append(','); first = false; Write(x); }
            line.Append(']');
            return;
        }
        line.Append(Convert.ToString(v, CultureInfo.InvariantCulture));
    }
    static void Quote(string s)
    {
        line.Append('"');
        foreach (var c in s)
        {
            if (c == '"' || c == '\\') line.Append('\\').Append(c);
            else if (c < ' ' || c == '\u2028' || c == '\u2029') line.Append("\\u").Append(((int)c).ToString("x4"));
            else line.Append(c);
        }
        line.Append('"');
    }
}

/// <summary>Cada cuánto toca algo.</summary>
struct Every
{
    long next;
    public bool Due(int ms)
    {
        var now = Out.Clock.ElapsedMilliseconds;
        if (now < next) return false;
        next = now + ms;
        return true;
    }
}

sealed class Source
{
    public string Game;
    public Regex Process;
    public Reader Reader; // null: solo se anuncia el juego, sus datos llegan por UDP
    public bool Truck;
    public Source(string game, string process, Reader reader) { Game = game; Process = new Regex(process, RegexOptions.IgnoreCase | RegexOptions.Compiled); Reader = reader; }
}

static class Program
{
    static void Main(string[] args)
    {
        var kunos = new Kunos();
        var rf2 = new RFactor();
        var sources = new[]
        {
            new Source("Assetto Corsa Competizione", "^AC2-Win64", kunos),
            new Source("Assetto Corsa Rally", "^acr$|assetto.*rally", kunos),
            new Source("Assetto Corsa EVO", "assetto.*evo|^acevo", kunos),
            new Source("Assetto Corsa", "^acs(_x86)?$", kunos),
            new Source("BeamNG.drive", @"^BeamNG\.drive", null),
            new Source("iRacing", "^iRacingSim", new IRacing()),
            new Source("RaceRoom", "^RRRE", new RaceRoom()),
            new Source("Automobilista 2", "^AMS2(AVX)?$", new Ams2()),
            new Source("Le Mans Ultimate", "^Le Mans Ultimate|^LMU$", rf2),
            new Source("rFactor 2", "^rFactor2", rf2),
            new Source("ETS2", "^(eurotrucks2|amtrucks)$", new Truck(args.Length > 0 ? args[0] : null)) { Truck = true },
        };
        // la app deja abierta nuestra entrada: cuando se cierra (o se cae), el lector termina con ella
        new Thread(() => { try { while (Console.In.Read() >= 0) { } } catch (IOException) { } Environment.Exit(0); }) { IsBackground = true }.Start();
        // las pruebas dan por abierto un juego (y solo ese) sin tener su proceso
        var pretend = Environment.GetEnvironmentVariable("RACELIFE_GAME");

        var scan = new Every();
        var open = new List<Source>();
        var told = "?";
        while (true)
        {
            if (scan.Due(1000))
            {
                var names = Names();
                var now = sources.Where(s => pretend != null ? s.Game == pretend : names.Any(n => s.Process.IsMatch(n))).GroupBy(s => (object)s.Reader ?? s).Select(g => g.First()).ToList();
                foreach (var gone in open.Where(s => !now.Contains(s))) if (gone.Reader != null) Guard(() => { gone.Reader.Close(); return 0; });
                open = now;
                var playing = open.Where(s => !s.Truck).Select(s => s.Game).FirstOrDefault();
                if (playing != told) { Out.Emit("type", "status", "game", playing); told = playing; }
            }
            var wait = 1000;
            foreach (var s in open) if (s.Reader != null) wait = Math.Min(wait, Guard(() => s.Reader.Step(s.Game)));
            Thread.Sleep(wait);
        }
    }

    /// <summary>Una lectura que falla (el juego cerrándose, una versión nueva con otra memoria) no tumba el lector.</summary>
    static int Guard(Func<int> read)
    {
        try { return read(); }
        catch (Exception e) { Console.Error.WriteLine(e.Message); return 500; }
    }

    static List<string> Names()
    {
        var names = new List<string>();
        foreach (var p in Process.GetProcesses()) { try { names.Add(p.ProcessName); } catch (Exception) { /* acaba de cerrarse */ } finally { p.Dispose(); } }
        return names;
    }
}
