// "GroundControl.exe": what people double-click in the download. It runs the bundled Node.js with
// program\app\server.js without a console window, so the app window is the only thing on the taskbar;
// closing that window stops Ground Control. Anything that would have been printed for the user to read
// (a failed start, "already running") comes up as a message box instead.
// packaging/build.js compiles it with the C# compiler that comes with Windows (or Mono's mcs elsewhere).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Ground Control")]
[assembly: AssemblyProduct("Ground Control")]
[assembly: AssemblyDescription("Control Windows with your voice. No AI.")]
[assembly: AssemblyCopyright("MIT licence")]

static class Launcher {
  static void Tell(string text) { MessageBox.Show(text, "Ground Control", MessageBoxButtons.OK, MessageBoxIcon.Information); }

  [STAThread]
  static int Main(string[] args) {
    string dir = AppDomain.CurrentDomain.BaseDirectory;
    string node = Path.Combine(dir, "node", "node.exe"), server = Path.Combine(dir, "program", "app", "server.js");
    if (!File.Exists(server) || !File.Exists(node)) {
      Tell("Unzip the whole folder first: right-click the zip and choose Extract all.");
      return 1;
    }
    var start = new ProcessStartInfo(node) {
      UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = dir,
      RedirectStandardOutput = true, RedirectStandardError = true,
      StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
    };
    start.EnvironmentVariables["GC_WINDOW"] = "1"; // there is no console to close, so closing the window stops it
    start.Arguments = Quote(server);
    foreach (string a in args) start.Arguments += " " + Quote(a); // for example "edge" to use Edge instead of Chrome
    try {
      var errors = new Queue<string>(); // the last few lines, for the message if it stops with an error
      string manual = null;
      var ready = new ManualResetEvent(false);
      using (var p = new Process { StartInfo = start }) {
        p.OutputDataReceived += (s, e) => {
          if (e.Data == null) return;
          if (e.Data.Contains("is ready")) ready.Set();
          if (e.Data.Contains("in Chrome or Edge")) manual = e.Data; // no browser found to open
        };
        p.ErrorDataReceived += (s, e) => {
          if (string.IsNullOrEmpty(e.Data)) return;
          lock (errors) { errors.Enqueue(e.Data); if (errors.Count > 8) errors.Dequeue(); }
        };
        p.Start();
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        WaitUntilReady(p, ready);
        if (manual != null) Tell(manual);
        p.WaitForExit();
        if (p.ExitCode != 0) {
          string why; lock (errors) why = string.Join("\n", errors.ToArray());
          Tell(why.Length > 0 ? why : "Ground Control stopped unexpectedly.");
        }
        return p.ExitCode;
      }
    } catch (Exception e) {
      Tell("Could not start Ground Control: " + e.Message);
      return 1;
    }
  }

  // The first start takes about a minute, so say so: a small note, not on the taskbar, only if it isn't quick.
  static void WaitUntilReady(Process p, ManualResetEvent ready) {
    Form note = null;
    var clock = Stopwatch.StartNew();
    while (!ready.WaitOne(0) && !p.HasExited) {
      if (note == null && clock.ElapsedMilliseconds > 1500) {
        note = new Form {
          Text = "Ground Control", FormBorderStyle = FormBorderStyle.FixedSingle, ControlBox = false, ShowInTaskbar = false,
          StartPosition = FormStartPosition.CenterScreen, ClientSize = new Size(360, 90), AutoScaleMode = AutoScaleMode.Dpi
        };
        note.Controls.Add(new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = SystemFonts.MessageBoxFont, Text = "Starting Ground Control\u2026\nThe first start takes about a minute." });
        note.Show();
      }
      Application.DoEvents();
      Thread.Sleep(50);
    }
    if (note != null) note.Close();
  }

  static string Quote(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }
}
