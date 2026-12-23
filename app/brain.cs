// The optional AI helper: runs a Gemma model on this PC with Google's LiteRT-LM engine (litert-lm.dll, downloaded only if you
// ask for it). It answers three kinds of question for app/brain.js and does nothing else: it can't click, type or go online.
// C# 5, built with the compiler that comes with Windows, like helper.cs. One line in, one line out, parts split by tabs,
// text as base64:   id  command  args...   ->   id  ok  answer...   or   id  error  why
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;

static class Brain {
  const string Lib = "litert-lm";
  // ---- The engine's own functions (LiteRT-LM C API 1.2, c/engine.h and c/conversation.h) ----
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr litert_lm_get_last_error_message();
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_set_min_log_level(int level);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_settings_create(byte[] model, byte[] backend, byte[] vision, byte[] audio, out IntPtr settings);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_engine_settings_delete(IntPtr settings);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_settings_set_max_num_tokens(IntPtr settings, int n);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_settings_set_num_threads(IntPtr settings, int n);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_settings_set_cache_dir(IntPtr settings, byte[] dir);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_create(IntPtr settings, out IntPtr engine);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_engine_delete(IntPtr engine);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_sampler_params_create(int type, out IntPtr sampler);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_sampler_params_delete(IntPtr sampler);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_config_create(out IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_session_config_delete(IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_config_set_apply_prompt_template(IntPtr config, [MarshalAs(UnmanagedType.I1)] bool on);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_config_set_max_output_tokens(IntPtr config, int n);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_config_set_sampler_params(IntPtr config, IntPtr sampler);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_engine_create_session(IntPtr engine, IntPtr config, out IntPtr session);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_session_delete(IntPtr session);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_clone(IntPtr session, out IntPtr copy);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_input_data_create(int type, byte[] data, UIntPtr size, out IntPtr input);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_input_data_delete(IntPtr input);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_run_prefill(IntPtr session, IntPtr[] inputs, UIntPtr n);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_session_run_text_scoring(IntPtr session, IntPtr[] targets, UIntPtr n, [MarshalAs(UnmanagedType.I1)] bool lengths, out IntPtr responses);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_responses_delete(IntPtr responses);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_responses_get_num_candidates(IntPtr responses, out UIntPtr n);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_responses_get_score_at(IntPtr responses, UIntPtr i, out float score);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_thinking_config_create(out IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_thinking_config_delete(IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_thinking_config_set_enable_thinking(IntPtr config, [MarshalAs(UnmanagedType.I1)] bool on);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_conversation_config_create(out IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_conversation_config_delete(IntPtr config);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_conversation_config_set_session_config(IntPtr config, IntPtr session);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_conversation_config_set_thinking_config(IntPtr config, IntPtr thinking);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_conversation_create(IntPtr engine, IntPtr config, out IntPtr conversation);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_conversation_delete(IntPtr conversation);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_conversation_send_message(IntPtr conversation, byte[] message, byte[] context, IntPtr options, out IntPtr response);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern int litert_lm_json_response_get_string(IntPtr response, out IntPtr json);
  [DllImport(Lib, CallingConvention = CallingConvention.Cdecl)] static extern void litert_lm_json_response_delete(IntPtr response);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetDllDirectory(string dir);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibrary(string file);

  static byte[] U(string s) { return s == null ? null : Encoding.UTF8.GetBytes(s + "\0"); }
  static string S(IntPtr p) { if (p == IntPtr.Zero) return ""; int n = 0; while (Marshal.ReadByte(p, n) != 0) n++; var b = new byte[n]; Marshal.Copy(p, b, 0, n); return Encoding.UTF8.GetString(b); }
  static void Ok(int status, string what) { if (status != 0) throw new Exception(what + " failed (" + status + "): " + S(litert_lm_get_last_error_message())); }

  // ---- Loading ----
  static IntPtr engine = IntPtr.Zero; static bool eyes; // eyes: this model can also look at a picture
  static IntPtr Open(string model, string cache, string backend, int threads, bool see) {
    IntPtr settings, made; Ok(litert_lm_engine_settings_create(U(model), U(backend), see ? U(backend) : null, null, out settings), "Opening the model");
    try {
      Ok(litert_lm_engine_settings_set_max_num_tokens(settings, 4096), "Setting the length"); Ok(litert_lm_engine_settings_set_cache_dir(settings, U(cache)), "Setting the cache");
      if (backend == "cpu" && threads > 0) Ok(litert_lm_engine_settings_set_num_threads(settings, threads), "Setting the threads");
      Ok(litert_lm_engine_create(settings, out made), "Starting the model"); return made;
    } finally { litert_lm_engine_settings_delete(settings); }
  }
  static void Load(string libDir, string model, string cache, string backend, int threads) {
    if (engine != IntPtr.Zero) return;
    if (Environment.OSVersion.Platform == PlatformID.Win32NT) { // its graphics files (dxcompiler.dll) are in the same folder
      SetDllDirectory(libDir); if (LoadLibrary(Path.Combine(libDir, "litert-lm.dll")) == IntPtr.Zero) throw new Exception("litert-lm.dll could not be loaded (" + Marshal.GetLastWin32Error() + ")");
    }
    litert_lm_set_min_log_level(4); Directory.CreateDirectory(cache); Exception why = null;
    foreach (var see in new[] { true, false }) { // a first word is read here, so a graphics card that can't run it is found out now, not in the middle of a request
      IntPtr made = IntPtr.Zero; try { made = Open(model, cache, backend, threads, see); engine = made; litert_lm_session_delete(Fresh("Hello")); eyes = see; return; }
      catch (Exception e) { why = why ?? e; engine = IntPtr.Zero; if (made != IntPtr.Zero) litert_lm_engine_delete(made); }
    }
    throw why;
  }

  // ---- "Which of these comes next?": the chance of each answer, without writing any text ----
  static IntPtr SessionConfig(int most, bool template) {
    IntPtr sampler, config; Ok(litert_lm_sampler_params_create(3, out sampler), "Setting up"); // 3: always the likeliest word
    try { Ok(litert_lm_session_config_create(out config), "Setting up"); Ok(litert_lm_session_config_set_sampler_params(config, sampler), "Setting up"); Ok(litert_lm_session_config_set_max_output_tokens(config, most), "Setting up"); if (!template) Ok(litert_lm_session_config_set_apply_prompt_template(config, false), "Setting up"); return config; }
    finally { litert_lm_sampler_params_delete(sampler); }
  }
  static void Prefill(IntPtr session, string text) {
    var b = Encoding.UTF8.GetBytes(text); IntPtr input; Ok(litert_lm_input_data_create(0, b, new UIntPtr((uint)b.Length), out input), "Reading the words");
    try { Ok(litert_lm_session_run_prefill(session, new[] { input }, new UIntPtr(1)), "Reading the words"); } finally { litert_lm_input_data_delete(input); }
  }
  static IntPtr Fresh(string text) { IntPtr s, config = SessionConfig(1, false); try { Ok(litert_lm_engine_create_session(engine, config, out s), "Starting a turn"); } finally { litert_lm_session_config_delete(config); } try { Prefill(s, text); } catch { litert_lm_session_delete(s); throw; } return s; }
  // The part that stays the same (the list of what is on screen) is read once and copied for each question about it.
  static readonly List<KeyValuePair<string, IntPtr>> read = new List<KeyValuePair<string, IntPtr>>(); static bool canCopy = true;
  static void Forget() { foreach (var r in read) litert_lm_session_delete(r.Value); read.Clear(); }
  static IntPtr Ready(string prefix, string suffix) {
    if (canCopy) {
      int at = read.FindIndex(r => r.Key == prefix); IntPtr copy;
      if (at < 0) { if (read.Count >= 3) { litert_lm_session_delete(read[0].Value); read.RemoveAt(0); } read.Add(new KeyValuePair<string, IntPtr>(prefix, Fresh(prefix))); at = read.Count - 1; }
      if (litert_lm_session_clone(read[at].Value, out copy) == 0) { try { Prefill(copy, suffix); return copy; } catch { litert_lm_session_delete(copy); } }
      canCopy = false; Forget(); // this engine can't copy a turn: read everything again each time, slower but the same answer
    }
    return Fresh(prefix + suffix);
  }
  static double[] ScoreOnce(string prefix, string suffix, string[] targets) {
    IntPtr s = Ready(prefix, suffix), r = IntPtr.Zero; var held = targets.Select(t => Marshal.StringToHGlobalAnsi(t)).ToArray();
    try {
      Ok(litert_lm_session_run_text_scoring(s, held, new UIntPtr((uint)held.Length), false, out r), "Weighing the answers"); UIntPtr n; Ok(litert_lm_responses_get_num_candidates(r, out n), "Weighing the answers");
      if ((int)n.ToUInt32() != targets.Length) throw new Exception("Weighing the answers gave " + n + " of " + targets.Length);
      var o = new double[targets.Length]; for (int i = 0; i < o.Length; i++) { float f; Ok(litert_lm_responses_get_score_at(r, new UIntPtr((uint)i), out f), "Weighing the answers"); o[i] = f; } return o;
    } finally { if (r != IntPtr.Zero) litert_lm_responses_delete(r); foreach (var h in held) Marshal.FreeHGlobal(h); litert_lm_session_delete(s); }
  }
  static bool together = true;
  static double[] Score(string prefix, string suffix, string[] targets) {
    double[] raw = null; if (together) try { raw = ScoreOnce(prefix, suffix, targets); } catch { together = false; }
    if (raw == null) raw = targets.Select(t => ScoreOnce(prefix, suffix, new[] { t })[0]).ToArray();
    double top = raw.Max(), sum = raw.Sum(x => Math.Exp(x - top)); return raw.Select(x => Math.Exp(x - top) / sum).ToArray();
  }

  // ---- A short answer in words, about a text or a picture ----
  static string Quote(string s) { var o = new StringBuilder("\""); foreach (char c in s) { if (c == '"' || c == '\\') o.Append('\\').Append(c); else if (c < ' ') o.Append("\\u" + ((int)c).ToString("x4")); else o.Append(c); } return o.Append('"').ToString(); }
  static string Tell(string prompt, string picture, int most) {
    IntPtr thinking, session, config, talk, answer = IntPtr.Zero, json; Ok(litert_lm_thinking_config_create(out thinking), "Setting up");
    try {
      Ok(litert_lm_thinking_config_set_enable_thinking(thinking, false), "Setting up"); session = SessionConfig(most, true);
      try {
        Ok(litert_lm_conversation_config_create(out config), "Setting up");
        try { Ok(litert_lm_conversation_config_set_session_config(config, session), "Setting up"); Ok(litert_lm_conversation_config_set_thinking_config(config, thinking), "Setting up"); Ok(litert_lm_conversation_create(engine, config, out talk), "Starting a turn"); }
        finally { litert_lm_conversation_config_delete(config); }
      } finally { litert_lm_session_config_delete(session); }
    } finally { litert_lm_thinking_config_delete(thinking); }
    try {
      string msg = "{\"content\":[" + (picture == null ? "" : "{\"path\":" + Quote(picture) + ",\"type\":\"image\"},") + "{\"text\":" + Quote(prompt) + ",\"type\":\"text\"}],\"role\":\"user\"}";
      Ok(litert_lm_conversation_send_message(talk, U(msg), U("{}"), IntPtr.Zero, out answer), "Answering"); Ok(litert_lm_json_response_get_string(answer, out json), "Answering"); return S(json);
    } finally { if (answer != IntPtr.Zero) litert_lm_json_response_delete(answer); litert_lm_conversation_delete(talk); }
  }
  // The screen picture comes as raw pixels (helper.cs "see"). Only the window in front is cut out, made smaller and shown to
  // the model; the small picture is deleted right after.
  public static string Cut(string raw, int w, int h, Rectangle r, int widest) {
    var px = File.ReadAllBytes(raw); if (px.Length < (long)w * h * 4) throw new Exception("The screen picture is incomplete"); r = Rectangle.Intersect(r, new Rectangle(0, 0, w, h)); if (r.Width < 8 || r.Height < 8) throw new Exception("The window is not on this screen");
    double k = Math.Min(1.0, (double)widest / r.Width); int W = Math.Max(1, (int)Math.Round(r.Width * k)), H = Math.Max(1, (int)Math.Round(r.Height * k)); string file = Path.Combine(Path.GetTempPath(), "gc-look-" + Guid.NewGuid().ToString("N") + ".jpg");
    using (var all = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppRgb)) {
      var d = all.LockBits(new Rectangle(0, 0, r.Width, r.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb); for (int y = 0; y < r.Height; y++) Marshal.Copy(px, ((r.Y + y) * w + r.X) * 4, new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), r.Width * 4); all.UnlockBits(d);
      using (var small = new Bitmap(W, H, PixelFormat.Format24bppRgb)) { using (var g = Graphics.FromImage(small)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(all, new Rectangle(0, 0, W, H)); } var jpg = ImageCodecInfo.GetImageEncoders().First(c => c.MimeType == "image/jpeg"); using (var q = new EncoderParameters(1)) { q.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 90L); small.Save(file, jpg, q); } }
    }
    return file;
  }

  // ---- One line in, one line out ----
  static string T(string b64) { return Encoding.UTF8.GetString(Convert.FromBase64String(b64)); }
  static string B(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
  static string Do(string cmd, string[] a) {
    switch (cmd) {
      case "ping": return "";
      case "load": { var t = System.Diagnostics.Stopwatch.StartNew(); Load(T(a[0]), T(a[1]), T(a[2]), a[3], int.Parse(a[4])); return t.ElapsedMilliseconds + " " + (eyes ? 1 : 0); }
      case "score": return String.Join(" ", Score(T(a[0]), T(a[1]), T(a[2]).Split('\n')).Select(x => x.ToString("0.000000", CultureInfo.InvariantCulture)));
      case "tell": return B(Tell(T(a[0]), null, int.Parse(a[1])));
      case "look": { var n = a[2].Split(',').Select(int.Parse).ToArray(); string file = Cut(T(a[1]), n[0], n[1], new Rectangle(n[2], n[3], n[4], n[5]), 1440); try { return B(Tell(T(a[0]), file, int.Parse(a[3]))); } finally { try { File.Delete(file); } catch { } } }
      case "cut": { var n = a[1].Split(',').Select(int.Parse).ToArray(); return B(Cut(T(a[0]), n[0], n[1], new Rectangle(n[2], n[3], n[4], n[5]), int.Parse(a[2]))); }
    }
    throw new Exception("Unknown command");
  }
  static int Main() {
    var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); var output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); output.AutoFlush = true; string line;
    while ((line = input.ReadLine()) != null) {
      var q = line.Split('\t'); if (q.Length < 2) continue; string said;
      try { said = "ok\t" + Do(q[1], q.Skip(2).ToArray()); } catch (Exception e) { said = "error\t" + (e.Message ?? "").Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' '); }
      output.WriteLine(q[0] + "\t" + said);
    }
    Forget(); if (engine != IntPtr.Zero) litert_lm_engine_delete(engine); return 0;
  }
}
