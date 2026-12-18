// Voz Supertonic (neuronal, sin internet) en un proceso que se queda abierto: cargar el modelo en cada frase costaría casi un segundo.
// Se ejecuta con la carpeta del modelo como carpeta de trabajo. Entrada, una frase por línea: voz<TAB>archivo.wav<TAB>texto. Salida: ok o err.
// Compilar: csc /platform:x64 /optimize /out:voz\supertonic\racelife-voz.exe coach-voice.cs
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

static class Voz
{
    [StructLayout(LayoutKind.Sequential)] struct Vits { public IntPtr a, b, c, d; public float e, f, g; public IntPtr h; }
    [StructLayout(LayoutKind.Sequential)] struct Matcha { public IntPtr a, b, c, d, e; public float f, g; public IntPtr h; }
    [StructLayout(LayoutKind.Sequential)] struct Kokoro { public IntPtr a, b, c, d; public float e; public IntPtr f, g, h; }
    [StructLayout(LayoutKind.Sequential)] struct Kitten { public IntPtr a, b, c, d; public float e; public IntPtr f; }
    [StructLayout(LayoutKind.Sequential)] struct Zipvoice { public IntPtr a, b, c, d, e, f; public float g, h, i, j; }
    [StructLayout(LayoutKind.Sequential)] struct Pocket { public IntPtr a, b, c, d, e, f, g; public int h; }
    [StructLayout(LayoutKind.Sequential)] struct Super { public IntPtr duration, encoder, estimator, vocoder, json, indexer, style; }
    [StructLayout(LayoutKind.Sequential)] struct Model
    {
        public Vits vits; public int threads, debug; public IntPtr provider;
        public Matcha matcha; public Kokoro kokoro; public Kitten kitten; public Zipvoice zipvoice; public Pocket pocket; public Super super;
    }
    [StructLayout(LayoutKind.Sequential)] struct Config { public Model model; public IntPtr fsts; public int sentences; public IntPtr fars; public float silence; }
    [StructLayout(LayoutKind.Sequential)] struct Gen
    {
        public float silence, speed; public int sid;
        public IntPtr refAudio; public int refLen, refRate; public IntPtr refText;
        public int steps; public IntPtr extra;
        public IntPtr phonemes, phonemeLens; public int phonemeN;
        public IntPtr tokens, tokenLens; public int tokenN;
    }
    [StructLayout(LayoutKind.Sequential)] struct Audio { public IntPtr samples; public int n, rate; }

    const string DLL = "sherpa-onnx-c-api.dll";
    const CallingConvention C = CallingConvention.Cdecl;
    [DllImport(DLL, CallingConvention = C)] static extern IntPtr SherpaOnnxCreateOfflineTts(ref Config config);
    [DllImport(DLL, CallingConvention = C)] static extern IntPtr SherpaOnnxOfflineTtsGenerateWithConfig(IntPtr tts, byte[] text, ref Gen config, IntPtr callback, IntPtr arg);
    [DllImport(DLL, CallingConvention = C)] static extern void SherpaOnnxDestroyOfflineTtsGeneratedAudio(IntPtr audio);

    static byte[] Utf8(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
    static IntPtr Str(string s)
    {
        var b = Utf8(s);
        var p = Marshal.AllocHGlobal(b.Length);
        Marshal.Copy(b, 0, p, b.Length);
        return p;
    }

    static int Main()
    {
        var c = new Config();
        c.model.threads = Math.Max(2, Math.Min(4, Environment.ProcessorCount / 2)); // el juego necesita el resto
        c.model.provider = Str("cpu");
        c.model.super.duration = Str("duration_predictor.int8.onnx");
        c.model.super.encoder = Str("text_encoder.int8.onnx");
        c.model.super.estimator = Str("vector_estimator.int8.onnx");
        c.model.super.vocoder = Str("vocoder.int8.onnx");
        c.model.super.json = Str("tts.json");
        c.model.super.indexer = Str("unicode_indexer.bin");
        c.model.super.style = Str("voice.bin");
        c.sentences = 1;
        c.silence = 0.2f;
        var tts = SherpaOnnxCreateOfflineTts(ref c);
        if (tts == IntPtr.Zero) return 1;
        var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
        string line;
        while ((line = input.ReadLine()) != null)
        {
            var part = line.Split(new[] { '\t' }, 3);
            try
            {
                var g = new Gen { silence = 0.2f, speed = 1.12f, sid = int.Parse(part[0]), steps = 5, extra = Str("{\"lang\":\"es\"}") };
                var p = SherpaOnnxOfflineTtsGenerateWithConfig(tts, Utf8(part[2]), ref g, IntPtr.Zero, IntPtr.Zero);
                Marshal.FreeHGlobal(g.extra);
                if (p == IntPtr.Zero) { output.WriteLine("err"); continue; }
                var a = (Audio)Marshal.PtrToStructure(p, typeof(Audio));
                var f = new float[a.n];
                if (a.n > 0) Marshal.Copy(a.samples, f, 0, a.n);
                SherpaOnnxDestroyOfflineTtsGeneratedAudio(p);
                using (var w = new BinaryWriter(File.Create(part[1])))
                {
                    w.Write(Encoding.ASCII.GetBytes("RIFF")); w.Write(36 + a.n * 2);
                    w.Write(Encoding.ASCII.GetBytes("WAVEfmt ")); w.Write(16); w.Write((short)1); w.Write((short)1);
                    w.Write(a.rate); w.Write(a.rate * 2); w.Write((short)2); w.Write((short)16);
                    w.Write(Encoding.ASCII.GetBytes("data")); w.Write(a.n * 2);
                    foreach (var s in f) w.Write((short)(Math.Max(-1f, Math.Min(1f, s)) * 32767));
                }
                output.WriteLine(a.n > 0 ? "ok" : "err");
            }
            catch (Exception) { output.WriteLine("err"); }
        }
        return 0;
    }
}
