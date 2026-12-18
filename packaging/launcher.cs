// "Start Ground Control.exe": what people double-click in the download. It does what "Start Ground Control.cmd"
// did: runs the bundled Node.js with program\app\server.js in this console window, so closing the window stops it.
// packaging/build.js compiles it with the C# compiler that comes with Windows (or Mono's mcs elsewhere).
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

[assembly: AssemblyTitle("Ground Control")]
[assembly: AssemblyProduct("Ground Control")]
[assembly: AssemblyDescription("Control Windows with your voice. No AI.")]
[assembly: AssemblyCopyright("MIT licence")]

static class Launcher {
  static int Wait(int code) {
    Console.WriteLine();
    Console.WriteLine("Press any key to close this window.");
    try { Console.ReadKey(true); } catch (InvalidOperationException) { } // no keyboard (started from a script)
    return code;
  }

  static int Main(string[] args) {
    Console.Title = "Ground Control";
    string dir = AppDomain.CurrentDomain.BaseDirectory;
    string node = Path.Combine(dir, "node", "node.exe"), server = Path.Combine(dir, "program", "app", "server.js");
    if (!File.Exists(server) || !File.Exists(node)) {
      Console.WriteLine("Unzip the whole folder first: right-click the zip and choose Extract all.");
      return Wait(1);
    }
    Console.WriteLine("Starting Ground Control. The first start takes about a minute.");
    var start = new ProcessStartInfo(node) { UseShellExecute = false, WorkingDirectory = dir };
    start.Arguments = Quote(server);
    foreach (string a in args) start.Arguments += " " + Quote(a); // for example "edge" to use Edge instead of Chrome
    Console.CancelKeyPress += (s, e) => { e.Cancel = true; }; // Ctrl+C goes to Ground Control, which then stops
    try {
      using (Process p = Process.Start(start)) {
        p.WaitForExit();
        return p.ExitCode == 0 ? 0 : Wait(p.ExitCode);
      }
    } catch (Exception e) {
      Console.WriteLine("Could not start Ground Control: " + e.Message);
      return Wait(1);
    }
  }

  static string Quote(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }
}
