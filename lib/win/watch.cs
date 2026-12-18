// Teach by watching: records what the user does, as UI events, not pixels.
// Started by lib/win/watch.ps1 and read line by line by lib/watch.js.
//
// One JSON object per line on stdout:
//   {"e":"fg","app":"chrome","title":"Inbox - Gmail"}           foreground window changed
//   {"e":"click","b":"left","x":0.41,"y":0.22,"name":"Send","type":"Button","aid":"send","app":"outlook","win":"...","t":123}
//   {"e":"ch","c":"a"}  or  {"e":"ch","masked":true}            a typed character (never the character in a password field)
//   {"e":"key","combo":"ctrl+s"}                                  hotkeys and enter, tab, arrows, backspace...
// Input the agent itself sends (marked injected by Windows) is ignored.
// Ends on "stop" or end of stdin. C# 5 so PowerShell 5's Add-Type compiles it.
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;

namespace LaptopAgent {
  public static class Watch {
    delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
    delegate void WinEventProc(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)] struct KBD { public uint vk, scan, flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct MSLL { public int x, y; public uint data, flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint msg; public IntPtr w, l; public uint time; public int x, y; }

    [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc fn, IntPtr mod, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc fn, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] static extern bool UnhookWinEvent(IntPtr h);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint min, uint max);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint tid, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern short GetKeyState(int vk);
    [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint tid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ToUnicodeEx(uint vk, uint scan, byte[] state, StringBuilder buf, int n, uint flags, IntPtr layout);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }

    // Kept in fields so the garbage collector never frees a callback Windows still holds.
    static HookProc kbProc = OnKeyboard, msProc = OnMouse;
    static WinEventProc fgProc = OnForeground;
    static readonly BlockingCollection<Action> work = new BlockingCollection<Action>();
    static readonly object outLock = new object();
    static readonly Stopwatch clock = Stopwatch.StartNew();
    static volatile bool secret;
    static int sw, sh;

    static readonly Regex SecretName = new Regex(@"password|passcode|passwort|contrase|\bpin\b|security code|cvv|cvc", RegexOptions.IgnoreCase);

    public static void Run() {
      SetProcessDPIAware();
      sw = GetSystemMetrics(0); sh = GetSystemMetrics(1);
      var worker = new Thread(delegate () { foreach (var a in work.GetConsumingEnumerable()) { try { a(); } catch { } } });
      worker.IsBackground = true; worker.Start();
      try { Automation.AddAutomationFocusChangedEventHandler(OnFocus); } catch { }

      uint tid = GetCurrentThreadId();
      var reader = new Thread(delegate () {
        try { string l; while ((l = Console.In.ReadLine()) != null && l.Trim() != "stop") { } } catch { }
        PostThreadMessage(tid, 0x0012, IntPtr.Zero, IntPtr.Zero); // WM_QUIT
      });
      reader.IsBackground = true; reader.Start();

      IntPtr mod = GetModuleHandle(null);
      IntPtr kb = SetWindowsHookEx(13, kbProc, mod, 0);   // WH_KEYBOARD_LL
      IntPtr ms = SetWindowsHookEx(14, msProc, mod, 0);   // WH_MOUSE_LL
      IntPtr fg = SetWinEventHook(3, 3, IntPtr.Zero, fgProc, 0, 0, 0); // EVENT_SYSTEM_FOREGROUND, out of context
      if (kb == IntPtr.Zero || ms == IntPtr.Zero) { Emit("{\"e\":\"error\",\"message\":\"Windows refused the input hooks.\"}"); return; }
      ReportForeground(GetForegroundWindow());
      Emit("{\"e\":\"ready\"}");

      MSG m;
      while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { }

      UnhookWindowsHookEx(kb); UnhookWindowsHookEx(ms); UnhookWinEvent(fg);
      try { Automation.RemoveAllEventHandlers(); } catch { }
      work.CompleteAdding();
      worker.Join(3000);
      Emit("{\"e\":\"end\"}");
    }

    static void Emit(string json) { lock (outLock) { Console.Out.WriteLine(json); Console.Out.Flush(); } }

    static string J(string s) {
      if (s == null) return "\"\"";
      var b = new StringBuilder("\"");
      foreach (char c in s) {
        if (c == '"' || c == '\\') b.Append('\\').Append(c);
        else if (c < 0x20) b.AppendFormat("\\u{0:x4}", (int)c);
        else b.Append(c);
      }
      return b.Append('"').ToString();
    }

    static string F(double v) { return v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture); }

    // ---- Focus: is the caret in a password field? ------------------------------
    static void OnFocus(object sender, AutomationFocusChangedEventArgs e) {
      try {
        var el = sender as AutomationElement;
        if (el == null) { secret = false; return; }
        var c = el.Current;
        secret = c.IsPassword || ((c.ControlType == ControlType.Edit || c.ControlType == ControlType.Document) && SecretName.IsMatch(c.Name ?? ""));
      } catch { secret = false; }
    }

    // ---- Foreground window ----------------------------------------------------------
    static void OnForeground(IntPtr hook, uint ev, IntPtr hwnd, int obj, int child, uint thread, uint time) {
      ReportForeground(hwnd);
    }

    static string ProcName(uint pid) {
      try { return Process.GetProcessById((int)pid).ProcessName; } catch { return ""; }
    }

    static void ReportForeground(IntPtr hwnd) {
      if (hwnd == IntPtr.Zero) return;
      uint pid; GetWindowThreadProcessId(hwnd, out pid);
      var sb = new StringBuilder(512); GetWindowText(hwnd, sb, 512);
      string app = ProcName(pid), title = sb.ToString();
      work.Add(delegate () { Emit("{\"e\":\"fg\",\"app\":" + J(app) + ",\"title\":" + J(title) + ",\"t\":" + clock.ElapsedMilliseconds + "}"); });
    }

    // ---- Keyboard ---------------------------------------------------------------------
    static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

    static string KeyName(uint vk) {
      if (vk >= 0x70 && vk <= 0x87) return "f" + (vk - 0x6f);
      switch (vk) {
        case 0x0d: return "enter"; case 0x09: return "tab"; case 0x1b: return "esc"; case 0x08: return "backspace";
        case 0x2e: return "delete"; case 0x2d: return "insert"; case 0x24: return "home"; case 0x23: return "end";
        case 0x21: return "pageup"; case 0x22: return "pagedown"; case 0x25: return "left"; case 0x26: return "up";
        case 0x27: return "right"; case 0x28: return "down"; case 0x20: return "space"; case 0x2c: return "printscreen";
        case 0xbb: return "plus"; case 0xbd: return "minus"; case 0xbc: return "comma"; case 0xbe: return "period";
        case 0xba: return ";"; case 0xbf: return "/"; case 0xc0: return "`"; case 0xdb: return "["; case 0xdc: return "\\";
        case 0xdd: return "]"; case 0xde: return "'";
      }
      if ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a)) return ((char)vk).ToString().ToLowerInvariant();
      return null;
    }

    static bool IsModifier(uint vk) { return vk == 0x10 || vk == 0x11 || vk == 0x12 || (vk >= 0xa0 && vk <= 0xa5) || vk == 0x5b || vk == 0x5c || vk == 0x14; }
    // Keys that are actions on their own, not text.
    static bool IsAction(uint vk) { return vk == 0x0d || vk == 0x09 || vk == 0x1b || vk == 0x08 || vk == 0x2e || vk == 0x2d || (vk >= 0x21 && vk <= 0x28) || (vk >= 0x70 && vk <= 0x87) || vk == 0x2c; }

    static IntPtr OnKeyboard(int code, IntPtr w, IntPtr l) {
      try {
        int msg = w.ToInt32();
        if (code >= 0 && (msg == 0x100 || msg == 0x104)) {
          var k = (KBD)Marshal.PtrToStructure(l, typeof(KBD));
          if ((k.flags & 0x10) == 0 && !IsModifier(k.vk)) Key(k.vk, k.scan);
        }
      } catch { }
      return CallNextHookEx(IntPtr.Zero, code, w, l);
    }

    static void Key(uint vk, uint scan) {
      bool ctrl = Down(0x11), alt = Down(0x12), win = Down(0x5b) || Down(0x5c), shift = Down(0x10);
      string name = KeyName(vk);
      if (ctrl || alt || win) {
        // A password manager shortcut in a password field still names no characters.
        if (name == null) return;
        string combo = (ctrl ? "ctrl+" : "") + (alt ? "alt+" : "") + (shift ? "shift+" : "") + (win ? "win+" : "") + name;
        work.Add(delegate () { Emit("{\"e\":\"key\",\"combo\":" + J(combo) + "}"); });
        return;
      }
      if (IsAction(vk)) {
        string combo = (shift ? "shift+" : "") + name;
        work.Add(delegate () { Emit("{\"e\":\"key\",\"combo\":" + J(combo) + "}"); });
        return;
      }
      if (secret) { work.Add(delegate () { Emit("{\"e\":\"ch\",\"masked\":true}"); }); return; }
      var state = new byte[256];
      if (shift) state[0x10] = 0x80;
      if ((GetKeyState(0x14) & 1) != 0) state[0x14] = 0x01;
      uint pid; uint thread = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
      var sb = new StringBuilder(8);
      // Flag 4: don't change the keyboard state, so dead keys keep working for the user.
      int n = ToUnicodeEx(vk, scan, state, sb, sb.Capacity, 4, GetKeyboardLayout(thread));
      if (n <= 0) return;
      string s = sb.ToString(0, n);
      if (s.Length == 0 || char.IsControl(s[0])) return;
      work.Add(delegate () { Emit("{\"e\":\"ch\",\"c\":" + J(s) + "}"); });
    }

    // ---- Mouse: name the control under the click -----------------------------------------
    static IntPtr OnMouse(int code, IntPtr w, IntPtr l) {
      try {
        int msg = w.ToInt32();
        if (code >= 0 && (msg == 0x201 || msg == 0x204)) {
          var m = (MSLL)Marshal.PtrToStructure(l, typeof(MSLL));
          if ((m.flags & 1) == 0) {
            int x = m.x, y = m.y; string b = msg == 0x204 ? "right" : "left"; long t = clock.ElapsedMilliseconds;
            work.Add(delegate () { Describe(x, y, b, t); });
          }
        }
      } catch { }
      return CallNextHookEx(IntPtr.Zero, code, w, l);
    }

    static readonly ControlType[] Plain = { ControlType.Text, ControlType.Image, ControlType.Custom, ControlType.Group, ControlType.Pane };
    static readonly ControlType[] Clickable = { ControlType.Button, ControlType.Hyperlink, ControlType.MenuItem, ControlType.ListItem, ControlType.TabItem,
      ControlType.TreeItem, ControlType.CheckBox, ControlType.RadioButton, ControlType.ComboBox, ControlType.SplitButton, ControlType.DataItem };

    static void Describe(int x, int y, string b, long t) {
      string name = "", type = "", aid = "", app = "", win = "";
      bool pw = false;
      try {
        var el = AutomationElement.FromPoint(new System.Windows.Point(x, y));
        // A click on a button's label or icon: name the button, not the label.
        var walker = TreeWalker.ControlViewWalker;
        for (int i = 0; el != null && i < 2; i++) {
          if (Array.IndexOf(Plain, el.Current.ControlType) < 0) break;
          var parent = walker.GetParent(el);
          if (parent == null || Array.IndexOf(Clickable, parent.Current.ControlType) < 0) break;
          el = parent;
        }
        if (el != null) {
          var c = el.Current;
          pw = c.IsPassword;
          name = c.Name ?? "";
          if (name.Length > 120) name = "";
          type = c.ControlType.ProgrammaticName.Replace("ControlType.", "");
          aid = c.AutomationId ?? "";
          app = ProcName((uint)c.ProcessId);
        }
      } catch { }
      try {
        var p = new POINT(); p.x = x; p.y = y;
        IntPtr top = GetAncestor(WindowFromPoint(p), 2); // GA_ROOT
        var sb = new StringBuilder(512); GetWindowText(top, sb, 512); win = sb.ToString();
        if (app == "") { uint pid; GetWindowThreadProcessId(top, out pid); app = ProcName(pid); }
      } catch { }
      Emit("{\"e\":\"click\",\"b\":\"" + b + "\",\"x\":" + F(Clamp((double)x / sw)) + ",\"y\":" + F(Clamp((double)y / sh)) +
        ",\"name\":" + J(pw ? "" : name) + ",\"type\":" + J(type) + ",\"aid\":" + J(aid) + ",\"app\":" + J(app) + ",\"win\":" + J(win) +
        (pw ? ",\"pw\":true" : "") + ",\"t\":" + t + "}");
    }

    static double Clamp(double v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  }
}
