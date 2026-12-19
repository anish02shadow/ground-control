// Local Windows speech input. Diagnostics contain counts and audio levels only.
using System;
using System.Globalization;
using System.Linq;
using System.Speech.Recognition;
using System.Speech.AudioFormat;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
using System.IO;

class NoodleSpeech {
  static readonly object Gate = new object();
  static volatile bool stopping;
  static int peak, detected, recognized, rejected, accepted, best, addressed;
  static void Send(string line) { lock (Gate) { Console.WriteLine(line); Console.Out.Flush(); } }
  static void Level(int n) {
    int old; do { old = peak; if (n <= old) return; } while (Interlocked.CompareExchange(ref peak, n, old) != old);
  }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Caps {
    public ushort mid, pid; public uint version; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string name;
    public uint formats; public ushort channels, reserved; public uint support;
  }
  [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
  [DllImport("winmm.dll", EntryPoint="waveInGetDevCapsW", CharSet=CharSet.Unicode)] static extern uint waveInGetDevCaps(UIntPtr id, out Caps caps, uint size);
  static int Devices() {
    for (uint i=0; i<waveInGetNumDevs(); i++) {
      Caps c; if (waveInGetDevCaps(new UIntPtr(i), out c, (uint)Marshal.SizeOf(typeof(Caps))) == 0)
        Send("M " + i + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(c.name ?? ("Microphone " + i))));
    }
    return 0;
  }
  static int Main(string[] args) {
    try {
      if (args.Length == 1 && args[0] == "--devices") return Devices();
      if (args.Length == 3 && args[0] == "--pcm" && args[1] == "--device") {
        int inputDevice; if (!Int32.TryParse(args[2], out inputDevice)) return 1;
        using (var input = new GainInput(inputDevice)) using (var output = Console.OpenStandardOutput()) {
          byte[] frame = new byte[640]; int n;
          while ((n = input.Read(frame, 0, frame.Length)) > 0) { output.Write(frame, 0, n); output.Flush(); }
        }
        return 0;
      }
      int device = -1;
      if (args.Length == 2 && args[0] == "--device" && !Int32.TryParse(args[1], out device)) return 1;
      var installed = SpeechRecognitionEngine.InstalledRecognizers();
      var recognizer = installed.FirstOrDefault(r => r.Culture.Name == CultureInfo.CurrentUICulture.Name)
        ?? installed.FirstOrDefault(r => r.Culture.Name == "en-US") ?? installed.FirstOrDefault();
      if (recognizer == null) { Send("S unavailable"); return 1; }
      using (var engine = new SpeechRecognitionEngine(recognizer)) {
        var dictation = new DictationGrammar(); dictation.Weight = 0.5f; engine.LoadGrammar(dictation);
        if (recognizer.Culture.TwoLetterISOLanguageName == "en") {
          var b = new GrammarBuilder { Culture = recognizer.Culture };
          b.Append(new Choices("Noodle hide", "Noodle show", "Noodle come here", "Noodle sleep", "Noodle wake up",
            "Noodle what is it", "Noodle open it", "Noodle later", "Noodle shush", "Noodle focus",
            "Noodle focus for 25 minutes", "Noodle watch this", "Noodle open Notepad", "Noodle find Spotify",
            "Noodle stop listening", "Noodle yes", "Noodle cancel"));
          engine.LoadGrammar(new Grammar(b) { Name = "Noodle commands" });
        }
        GainInput input = null;
        try {
          input = new GainInput(device);
          engine.SetInputToAudioStream(input, new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
        } catch {
          if (input != null) input.Dispose(); input = null;
          if (device >= 0) throw;
          engine.SetInputToDefaultAudioDevice();
        }
        engine.AudioLevelUpdated += (s, e) => Level(e.AudioLevel);
        engine.SpeechDetected += (s, e) => Interlocked.Increment(ref detected);
        engine.SpeechRecognitionRejected += (s, e) => Interlocked.Increment(ref rejected);
        engine.SpeechRecognized += (s, e) => {
          Interlocked.Increment(ref recognized);
          if (e.Result != null) {
            int score = (int)(e.Result.Confidence * 100), old;
            do { old = best; if (score <= old) break; } while (Interlocked.CompareExchange(ref best, score, old) != old);
            if (System.Text.RegularExpressions.Regex.IsMatch(e.Result.Text, @"^(?:(?:hey|okay|ok)\s+)?noodle\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase)) Interlocked.Increment(ref addressed);
          }
          if (!stopping && e.Result != null && e.Result.Confidence >= (e.Result.Grammar.Name == "Noodle commands" ? 0.45f : 0.55f)) {
            Interlocked.Increment(ref accepted);
            Send("T " + Convert.ToBase64String(Encoding.UTF8.GetBytes(e.Result.Text)));
          }
        };
        engine.RecognizeCompleted += (s, e) => { if (!stopping) { Send("S interrupted"); Environment.Exit(2); } };
        using (var timer = new Timer(_ => {
          Send("D " + Interlocked.Exchange(ref peak, 0) + " " + Interlocked.Exchange(ref detected, 0) + " " +
            Interlocked.Exchange(ref recognized, 0) + " " + Interlocked.Exchange(ref rejected, 0) + " " + Interlocked.Exchange(ref accepted, 0) + " " +
            Interlocked.Exchange(ref best, 0) + " " + Interlocked.Exchange(ref addressed, 0) + " " +
            (input == null ? -1 : input.TakePeak()));
        }, null, 500, 500)) {
          engine.RecognizeAsync(RecognizeMode.Multiple); Send("S ready");
          Console.ReadLine(); stopping = true; engine.RecognizeAsyncCancel();
        }
        if (input != null) input.Dispose();
      }
      return 0;
    } catch { Send("S unavailable"); return 1; }
  }
}
