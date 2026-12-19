// Stays running and does everything that touches Windows: lists what is on screen
// (UI Automation through FlaUI, for every visible window and the taskbar), reads text
// (Windows' own OCR), takes the picture for the icon detector, and moves the mouse
// and keys. It decides nothing: the Node side picks what to do.
//
// In : "<number>\t<command>\t<args...>" one per line.
// Out: "<number>" line, rows, then a line "end". Slow reads run side by side.
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.IO; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Threading.Tasks; using System.Windows.Forms;
using FlaUI.Core; using FlaUI.Core.AutomationElements; using FlaUI.Core.Definitions; using FlaUI.UIA3;
using Ocr = global::Windows.Media.Ocr; using Wgi = global::Windows.Graphics.Imaging; using Smtc = global::Windows.Media.Control;

// The two see-through windows the person sees: the caption bar near the bottom of the screen and the orange
// number tags. Same look as the app window and the launch film: a charcoal strip with an orange edge,
// "phrase" -> result, and orange number tags.
// Drawn with per-pixel alpha (UpdateLayeredWindow) so rounded corners and shadows are smooth.
class Overlay : Form {
  public string Message = ""; public List<KeyValuePair<Point, string>> Marks = new List<KeyValuePair<Point, string>>(); public List<Rectangle> Cells = new List<Rectangle>(); readonly bool numbers;
  static readonly Color Slate = Color.FromArgb(17, 17, 19), Edge = Color.FromArgb(255, 91, 20), Ink = Color.FromArgb(255, 255, 255), Soft = Color.FromArgb(190, 190, 196),
    Tag = Color.FromArgb(255, 91, 20), TagInk = Color.FromArgb(255, 255, 255), Done = Color.FromArgb(76, 201, 131), Fail = Color.FromArgb(255, 143, 102);
  public static float S = 1; // screen scale (1 at 96 dpi)
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  public Overlay(bool numbers) {
    this.numbers = numbers; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = "Ground Control overlay";
    using (var g = Graphics.FromHwnd(IntPtr.Zero)) S = Math.Max(1f, g.DpiX / 96f);
    Bounds = numbers ? SystemInformation.VirtualScreen : new Rectangle(0, 0, 10, 10);
  }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x20 | 0x80 | 0x80000 | 0x08000000; return p; } }
  protected override void OnPaintBackground(PaintEventArgs e) { }
  protected override void OnPaint(PaintEventArgs e) { }

  static FontFamily Family(params string[] names) { foreach (var n in names) { try { return new FontFamily(n); } catch (ArgumentException) { } } return FontFamily.GenericSansSerif; }
  static readonly FontFamily Face = Family("Segoe UI Variable Text", "Segoe UI");
  static readonly FontFamily Sign = Family("Segoe UI Variable Display", "Segoe UI"); // Windows' own face closest to Inter, the window's letters
  static Font SignFont(float px) { foreach (var st in new[] { FontStyle.Bold, FontStyle.Regular }) if (Sign.IsStyleAvailable(st)) return new Font(Sign, px, st, GraphicsUnit.Pixel); return new Font(Face, px, FontStyle.Bold, GraphicsUnit.Pixel); }
  static GraphicsPath Round(RectangleF r, float rad) {
    var p = new GraphicsPath(); float d = rad * 2; p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
  }
  static void Shadow(Graphics g, RectangleF r, float rad, float spread, float dy, int alpha) { // a soft drop shadow from a few widening layers
    for (int i = 12; i >= 1; i--) { float k = spread * i / 12; var q = new RectangleF(r.X - k, r.Y - k + dy, r.Width + 2 * k, r.Height + 2 * k); using (var p = Round(q, rad + k)) using (var b = new SolidBrush(Color.FromArgb(Math.Max(1, alpha / 12), 0, 0, 0))) g.FillPath(b, p); }
  }

  // The caption bar. Each line is plain text, or "said \x1d result \x1d ok|bad|" for what was heard and what happened.
  public void ShowBar(string[] lines) {
    var scr = Screen.FromHandle(GetForegroundWindow()).Bounds; // the screen the person is working on, not always the main one
    using (var bmp = Bar(lines, (int)Math.Min(980 * S, scr.Width * 0.7f))) {
      Bounds = new Rectangle(scr.X + (scr.Width - bmp.Width) / 2, scr.Bottom - bmp.Height - (int)(66 * S), bmp.Width, bmp.Height);
      Push(bmp);
    }
    Show();
  }
  // One piece of a caption line: text in a font and colour, or (when Text is null) a status dot or a divider.
  class Run { public string Text; public Font Font; public Color Color; public float Width; public int Kind; } // Kind 0 text, 1 dot, 2 divider
  static float Ascent(Font f) { var st = f.Style; return f.Size * f.FontFamily.GetCellAscent(st) / f.FontFamily.GetEmHeight(st); }
  // The caption: a dark strip sized to what it says, with orange down its left edge.
  // A heard line reads: “what was said”  |  ● what happened. Every piece sits on one shared baseline.
  public static Bitmap Bar(string[] lines, int maxW) {
    float s = S, padX = 24 * s, padY = 14 * s, edge = 6 * s, lineH = 34 * s, margin = 24 * s, gap = 14 * s, dot = 9 * s;
    var fmt = (StringFormat)StringFormat.GenericTypographic.Clone(); fmt.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
    using (var bold = SignFont(22 * s)) using (var reg = new Font(Sign, 19 * s, Sign.IsStyleAvailable(FontStyle.Regular) ? FontStyle.Regular : FontStyle.Bold, GraphicsUnit.Pixel))
    using (var probe = new Bitmap(1, 1)) using (var m = Graphics.FromImage(probe)) {
      m.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
      float room = maxW - 2 * padX - edge, widest = 0; var rows = new List<List<Run>>();
      for (int i = 0; i < lines.Length; i++) {
        var q = lines[i].Split('\x1d'); var row = new List<Run>();
        if (q.Length >= 2) {
          var tone = q.Length > 2 ? q[2] : ""; var c = tone == "ok" ? Done : tone == "bad" ? Fail : Soft;
          row.Add(new Run { Text = "\u201C" + q[0] + "\u201D", Font = bold, Color = Ink });
          row.Add(new Run { Kind = 2, Width = 2 * gap + 1.5f * s, Color = Color.FromArgb(120, Soft) });
          row.Add(new Run { Kind = 1, Width = dot + 9 * s, Color = c });
          row.Add(new Run { Text = q[1], Font = reg, Color = c });
        } else row.Add(new Run { Text = lines[i], Font = i == 0 ? bold : reg, Color = i == 0 ? Ink : Soft });
        float total = 0; foreach (var r in row) { if (r.Kind == 0) r.Width = m.MeasureString(r.Text, r.Font, PointF.Empty, fmt).Width; total += r.Width; }
        if (row.Count > 1) { var said = row[0]; // a long phrase gives way first, so what happened stays readable
          while (total > room && said.Width > room * 0.55f && said.Text.Length > 5) { said.Text = said.Text.Substring(0, said.Text.Length - 3).TrimEnd() + "\u2026\u201D"; float w2 = m.MeasureString(said.Text, said.Font, PointF.Empty, fmt).Width; total += w2 - said.Width; said.Width = w2; } }
        var last = row[row.Count - 1];
        while (total > room && last.Text.Length > 3) { // then the end of the line, until it fits
          last.Text = last.Text.Substring(0, last.Text.Length - 2).TrimEnd() + "\u2026"; float w2 = m.MeasureString(last.Text, last.Font, PointF.Empty, fmt).Width; total += w2 - last.Width; last.Width = w2;
        }
        widest = Math.Max(widest, total); rows.Add(row);
      }
      int w = (int)Math.Ceiling(Math.Max(240 * s, widest + 2 * padX + edge)), h = (int)Math.Ceiling(2 * padY + lineH * rows.Count);
      var bmp = new Bitmap(w + 2 * (int)margin, h + 2 * (int)margin, PixelFormat.Format32bppArgb);
      using (var g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; g.Clear(Color.Transparent);
        var box = new RectangleF(margin, margin, w, h); float rad = 12 * s;
        Shadow(g, box, rad, 16 * s, 6 * s, 70);
        using (var p = Round(box, rad)) {
          using (var b = new SolidBrush(Color.FromArgb(250, Slate))) g.FillPath(b, p);
          g.SetClip(p); using (var lit = new SolidBrush(Tag)) g.FillRectangle(lit, box.X, box.Y, edge, box.Height); g.ResetClip();
          using (var pen = new Pen(Color.FromArgb(220, Edge), 1.5f * s)) g.DrawPath(pen, p);
        }
        float cap = bold.Size * 0.7f, inner = w - 2 * padX - edge;
        for (int i = 0; i < rows.Count; i++) {
          var row = rows[i]; float total = 0; foreach (var r in row) total += r.Width;
          float top = margin + padY + i * lineH, baseline = top + (lineH + cap) / 2;
          float x = margin + edge + padX + (rows.Count == 1 ? Math.Max(0, (inner - total) / 2) : 0); // one line sits in the middle; a list lines up on the left
          foreach (var r in row) {
            if (r.Kind == 0) { using (var b = new SolidBrush(r.Color)) g.DrawString(r.Text, r.Font, b, x, baseline - Ascent(r.Font), fmt); }
            else if (r.Kind == 1) { using (var b = new SolidBrush(r.Color)) g.FillEllipse(b, x, baseline - cap / 2 - dot / 2, dot, dot); }
            else { using (var pen = new Pen(r.Color, 1.5f * s)) g.DrawLine(pen, x + r.Width / 2, baseline - cap - 3 * s, x + r.Width / 2, baseline + 4 * s); }
            x += r.Width;
          }
        }
      }
      return bmp;
    }
  }

  // The numbers: orange tags where things can be said, and outlines for the 3 x 3 grid.
  public void ShowMarks() {
    Bounds = SystemInformation.VirtualScreen;
    using (var bmp = Tags(Marks, Cells, Bounds)) Push(bmp);
    Show();
  }
  public static Bitmap Tags(List<KeyValuePair<Point, string>> Marks, List<Rectangle> Cells, Rectangle at) {
    int Left = at.X, Top = at.Y; var bmp = new Bitmap(at.Width, at.Height, PixelFormat.Format32bppArgb);
    using (var g = Graphics.FromImage(bmp)) {
      g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; g.Clear(Color.Transparent); float s = S;
      using (var pen = new Pen(Tag, 2 * s)) foreach (var c in Cells) g.DrawRectangle(pen, c.X - Left, c.Y - Top, c.Width, c.Height);
      using (var f = SignFont(16 * s)) using (var fill = new SolidBrush(Tag)) using (var ink = new SolidBrush(TagInk)) using (var line = new Pen(TagInk, 2 * s)) {
        var fmt = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        foreach (var m in Marks) {
          float th = 26 * s, tw = Math.Max(th, g.MeasureString(m.Value, f).Width + 8 * s);
          var r = new RectangleF(m.Key.X - Left - tw / 2, m.Key.Y - Top - th / 2, tw, th);
          Shadow(g, r, 6 * s, 4 * s, 3 * s, 90);
          using (var p = Round(r, 6 * s)) { g.FillPath(fill, p); g.DrawPath(line, p); }
          g.DrawString(m.Value, f, ink, new RectangleF(r.X, r.Y + 1 * s, r.Width, r.Height), fmt);
        }
      }
    }
    return bmp;
  }

  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Blend { public byte Op, Flags, Alpha, Format; }
  [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref Point at, ref Size size, IntPtr src, ref Point from, int key, ref Blend blend, int flags);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  void Push(Bitmap bmp) {
    IntPtr screen = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(screen), hb = bmp.GetHbitmap(Color.FromArgb(0)), old = SelectObject(mem, hb);
    try { var at = new Point(Left, Top); var size = new Size(bmp.Width, bmp.Height); var from = Point.Empty; var b = new Blend { Op = 0, Flags = 0, Alpha = 255, Format = 1 }; UpdateLayeredWindow(Handle, screen, ref at, ref size, mem, ref from, 0, ref b, 2); }
    finally { SelectObject(mem, old); DeleteObject(hb); DeleteDC(mem); ReleaseDC(IntPtr.Zero, screen); }
  }
}

static class P {
  const string OURS = "Live Voice Test";
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint c, uint t);
  [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr h, uint a);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmRect(IntPtr h, int a, out RECT v, int s);
  [DllImport("dwmapi.dll")] static extern int DwmFlush();
  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h, out uint key, out byte alpha, out uint flags);
  delegate bool EnumCb(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(EnumCb c, IntPtr l);
  struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSE { public int dx, dy, data; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYB { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSE m; [FieldOffset(0)] public KEYB k; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

  // ---- Mouse and keys --------------------------------------------------------
  static void Mouse(uint flags, int data) { var i = new INPUT[1]; i[0].type = 0; i[0].u.m.flags = flags; i[0].u.m.data = data; SendInput(1, i, Marshal.SizeOf(typeof(INPUT))); }
  static void Key(ushort vk, bool up) { // arrows and friends need the "extended" flag, or Shift+arrow won't select
    bool x = (vk >= 0x21 && vk <= 0x28) || vk == 0x2d || vk == 0x2e || vk == 0x5b || vk == 0x5c || vk == 0x5d || vk == 0x2c || vk == 0x90 || (vk >= 0xa6 && vk <= 0xb7);
    var i = new INPUT[1]; i[0].type = 1; i[0].u.k.vk = vk; i[0].u.k.scan = (ushort)MapVirtualKey(vk, 0); i[0].u.k.flags = (up ? 2u : 0u) | (x ? 1u : 0u); SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
  static void Keys(ushort[] v, int times) { for (int n = 0; n < times; n++) { foreach (var k in v) { Key(k, false); if (v.Length > 1) Thread.Sleep(8); } foreach (var k in v.Reverse()) Key(k, true); Thread.Sleep(times > 1 ? 18 : 5); } }
  static void Type(string s) { // real characters, so no keyboard layout, Caps Lock or shortcut can change them
    int n = 0; foreach (char c in s) {
      if (c == '\n' || c == '\t') { ushort k = (ushort)(c == '\n' ? 0x0d : 0x09); Key(k, false); Key(k, true); Thread.Sleep(4); continue; }
      var i = new INPUT[2]; for (int j = 0; j < 2; j++) { i[j].type = 1; i[j].u.k.scan = c; i[j].u.k.flags = 4u | (j == 1 ? 2u : 0u); } SendInput(2, i, Marshal.SizeOf(typeof(INPUT))); if (++n % 8 == 0) Thread.Sleep(3);
    }
  }
  static void Move(int x, int y) { SetCursorPos(x, y); Mouse(1, 0); }
  static void Glide(int x1, int y1, int x2, int y2) { for (int i = 1; i <= 24; i++) { Move(x1 + (x2 - x1) * i / 24, y1 + (y2 - y1) * i / 24); Thread.Sleep(10); } }
  static void Click(string button, int count) { uint d = button == "right" ? 8u : button == "middle" ? 0x20u : 2u; for (int i = 0; i < count; i++) { Mouse(d, 0); Thread.Sleep(12); Mouse(d * 2, 0); if (count > 1) Thread.Sleep(45); } }

  // ---- Windows ---------------------------------------------------------------
  static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  static string Class(IntPtr h) { var s = new StringBuilder(128); GetClassName(h, s, 128); return s.ToString(); }
  static string Proc(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { return ""; } }
  static bool Cloaked(IntPtr h) { int c; return DwmGetWindowAttribute(h, 14, out c, 4) == 0 && c != 0; }
  static bool Tray(string c) { return c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd"; }
  static bool Real(IntPtr h) { if (h == IntPtr.Zero || Title(h).Contains(OURS)) return false; var n = Class(h); return n != "Progman" && n != "WorkerW" && !Tray(n); }
  static Rectangle Rect(IntPtr h) { RECT r; if (DwmRect(h, 9, out r, 16) != 0 || r.R <= r.L) GetWindowRect(h, out r); return Rectangle.FromLTRB(r.L, r.T, r.R, r.B); }
  // An empty mouse event is enough for Windows to let us change the front window. (Tapping Alt,
  // as before, could open a menu: the next letter then acted as Alt+letter.)
  static void Focus(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    for (int t = 0; t < 3 && GetForegroundWindow() != h; t++) { Mouse(0, 0); if (t < 2) SetForegroundWindow(h); else SwitchToThisWindow(h, true); for (int i = 0; i < 12 && GetForegroundWindow() != h; i++) Thread.Sleep(20); }
  }
  static IntPtr last = IntPtr.Zero, woken = IntPtr.Zero;
  static IntPtr Top() { // the uppermost app window
    var top = IntPtr.Zero; EnumWindows(delegate(IntPtr h, IntPtr l) { if (!IsWindowVisible(h) || IsIconic(h) || !Real(h) || Title(h).Length == 0 || (GetWindowLong(h, -20) & 0x80) != 0 || Cloaked(h)) return true; top = h; return false; }, IntPtr.Zero); return top;
  }
  static bool Solid(IntPtr h) { // hides what is behind it (some see-through windows don't)
    if ((GetWindowLong(h, -20) & 0x80000) == 0) return true; uint key, flags; byte alpha; return GetLayeredWindowAttributes(h, out key, out alpha, out flags) && (flags & 1) == 0 && ((flags & 2) == 0 || alpha > 250);
  }
  static IntPtr Target(bool bring) { // the window the person means: the front one, or the last real one if our page is in front
    var f = GetForegroundWindow(); if (Real(f) && Title(f).Length == 0) { var own = GetAncestor(f, 3); if (own != f && Real(own) && Title(own).Length > 0) f = own; } if (Real(f) && Title(f).Length > 0) return f; // a nameless bubble belongs to the window that opened it
    if (last == IntPtr.Zero || !IsWindow(last) || IsIconic(last)) last = Top(); if (last == IntPtr.Zero) return last;
    if (bring) Focus(last); return last;
  }
  static void ListWindows(StringBuilder o) { // every open app window, front one first
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || !Real(h)) return true; var t = Title(h); if (t.Length == 0 || (GetWindowLong(h, -20) & 0x80) != 0 || Cloaked(h)) return true;
      var n = Proc(h); if (n == "TextInputHost") return true; o.Append("win\t" + h.ToInt64() + "\t" + n + "\t" + Clean(t) + "\n"); return true;
    }, IntPtr.Zero);
  }
  static string Clean(string s) { return s == null ? "" : s.Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' '); }

  // ---- What is on screen -----------------------------------------------------
  static UIA3Automation au; static List<AutomationElement> seen = new List<AutomationElement>(); static readonly object seenLock = new object(), shotLock = new object(), outLock = new object();
  class Win { public IntPtr h; public string kind, title; public Rectangle r; public StringBuilder o = new StringBuilder(); public volatile bool done; }
  static List<Win> Visible() { // top to bottom, leaving out windows completely behind others
    var list = new List<Win>(); var left = new Region(SystemInformation.VirtualScreen); var front = Target(false); bool below = false;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || IsIconic(h) || Cloaked(h)) return true; int ex = GetWindowLong(h, -20); if ((ex & 0x20) != 0 && (ex & 0x80000) != 0) return true;
      var r = Rectangle.Intersect(Rect(h), SystemInformation.VirtualScreen); if (r.Width < 8 || r.Height < 8) return true; var c = Class(h); var t = Title(h);
      using (var mine = left.Clone()) { mine.Intersect(r); double area = 0; using (var m = new Matrix()) foreach (var s in mine.GetRegionScans(m)) area += s.Width * s.Height; if (area < 400) return true; }
      if (t.Contains(OURS)) { left.Exclude(r); return true; }
      list.Add(new Win { h = h, title = t, r = r, kind = h == front ? "front" : Tray(c) ? "taskbar" : c == "Progman" || c == "WorkerW" ? "desktop" : !below ? "popup" : "back" });
      if (h == front) below = true; if (Solid(h)) left.Exclude(r); return list.Count < 24;
    }, IntPtr.Zero);
    return list;
  }
  static bool Ours(Point p) { var h = GetAncestor(WindowFromPoint(p), 2); return h != IntPtr.Zero && Title(h).Contains(OURS); }
  static readonly int[][] SPOTS = { new[] { 50, 50 }, new[] { 25, 50 }, new[] { 75, 50 }, new[] { 10, 50 }, new[] { 90, 50 }, new[] { 50, 15 }, new[] { 50, 85 } };
  static Point? Spot(Rectangle r, IntPtr root) { // a point of the element that no other window covers
    foreach (var f in SPOTS) { var p = new Point(r.X + r.Width * f[0] / 100, r.Y + r.Height * f[1] / 100); if (GetAncestor(WindowFromPoint(p), 2) == root) return p; } return null;
  }
  static readonly HashSet<ControlType> ACTS = new HashSet<ControlType> { ControlType.Button, ControlType.Hyperlink, ControlType.Edit, ControlType.ComboBox, ControlType.CheckBox, ControlType.RadioButton, ControlType.Slider, ControlType.Spinner, ControlType.SplitButton, ControlType.MenuItem, ControlType.TabItem, ControlType.ListItem, ControlType.Image };
  static void ReadWindow(Win w, int wi, bool hidden, bool dry = false) {
    var p = au.PropertyLibrary; var e0 = p.Element; var cr = new CacheRequest(); cr.AutomationElementMode = AutomationElementMode.Full; cr.TreeScope = TreeScope.Element;
    foreach (var x in new[] { e0.Name, e0.BoundingRectangle, e0.ControlType, e0.IsOffscreen, e0.HelpText, e0.AutomationId, e0.IsEnabled, e0.HasKeyboardFocus, p.Toggle.ToggleState, p.ExpandCollapse.ExpandCollapseState, p.SelectionItem.IsSelected, p.Value.IsReadOnly }) cr.Add(x);
    var root = au.FromHandle(w.h); AutomationElement[] all;
    using (cr.Activate()) {
      all = hidden ? root.FindAllDescendants() : root.FindAllDescendants(new FlaUI.Core.Conditions.PropertyCondition(e0.IsOffscreen, false)); if (dry) return;
      int n = 0; foreach (var e in all) {
        if (n > 5000) break; var q = e.Properties; var type = q.ControlType.ValueOrDefault; var name = q.Name.ValueOrDefault ?? ""; bool off = q.IsOffscreen.ValueOrDefault; if (String.IsNullOrWhiteSpace(name) && !ACTS.Contains(type)) continue;
        var full = q.BoundingRectangle.ValueOrDefault; var r = Rectangle.Intersect(full, w.r); Point? spot = null;
        if (!off) { if (r.Width < 4 || r.Height < 4) { if (!hidden) continue; off = true; } else { spot = Spot(r, w.h); if (spot == null) continue; } }
        if (off && (!hidden || name == "")) continue; if (off) r = full;
        var f = (q.IsEnabled.ValueOrDefault ? "e" : "") + (q.HasKeyboardFocus.ValueOrDefault ? "f" : "") + (off ? "o" : "");
        if (type != ControlType.Text) {
          ToggleState ts; if (e.FrameworkAutomationElement.TryGetPropertyValue(p.Toggle.ToggleState, out ts)) f += ts == ToggleState.On ? "T" : "t";
          bool b; if (e.FrameworkAutomationElement.TryGetPropertyValue(p.SelectionItem.IsSelected, out b)) f += b ? "S" : "s";
          ExpandCollapseState xs; if (e.FrameworkAutomationElement.TryGetPropertyValue(p.ExpandCollapse.ExpandCollapseState, out xs)) f += xs == ExpandCollapseState.Expanded ? "X" : xs == ExpandCollapseState.Collapsed ? "x" : "";
          if (type == ControlType.Edit || type == ControlType.ComboBox || type == ControlType.Document) { bool ro; bool has = e.FrameworkAutomationElement.TryGetPropertyValue(p.Value.IsReadOnly, out ro); if (has && !ro || type == ControlType.Edit && !has) f += "v"; }
        }
        int id; lock (seenLock) { id = seen.Count; seen.Add(e); } n++;
        var c = spot ?? new Point(r.X + r.Width / 2, r.Y + r.Height / 2); if (name.Length > 200) name = name.Substring(0, 200); var help = q.HelpText.ValueOrDefault ?? ""; if (help.Length > 120) help = help.Substring(0, 120);
        w.o.Append("el\t" + id + "\t" + wi + "\t" + type + "\t" + r.X + "\t" + r.Y + "\t" + r.Width + "\t" + r.Height + "\t" + c.X + "\t" + c.Y + "\t" + f + "\t" + Clean(name) + "\t" + Clean(help) + "\t" + Clean(q.AutomationId.ValueOrDefault) + "\n");
      }
    }
    w.done = true;
  }
  // scan front|all|hidden : the front window with what is on top of it and the taskbar, the whole screen, or what is scrolled away
  static void Scan(StringBuilder o, string mode) {
    if (mode != "hidden") lock (seenLock) seen = new List<AutomationElement>();
    var use = Visible().Where(w => mode == "all" || (mode == "hidden" ? w.kind == "front" : w.kind != "back" && w.kind != "desktop")).ToList();
    var tasks = use.Select((w, i) => Task.Factory.StartNew(delegate { for (int go = 0; go < 3 && !w.done; go++) try { w.o.Length = 0; ReadWindow(w, i, mode == "hidden"); } catch (Exception x) { Thread.Sleep(60); // a window that is just changing can fail once
      if (Environment.GetEnvironmentVariable("VOICE_DEBUG") != null) Console.Error.WriteLine(w.title + ": " + x); } }, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default)).ToArray();
    Task.WaitAll(tasks, mode == "hidden" ? 6000 : 3500);
    for (int i = 0; i < use.Count; i++) { var w = use[i]; o.Append("win\t" + i + "\t" + w.h.ToInt64() + "\t" + w.kind + "\t" + Proc(w.h) + "\t" + Clean(w.title) + "\t" + w.r.X + "\t" + w.r.Y + "\t" + w.r.Width + "\t" + w.r.Height + "\n"); if (w.done) o.Append(w.o); }
  }
  static AutomationElement El(string id) { lock (seenLock) return seen[int.Parse(id)]; }

  // ---- The picture: words and icons --------------------------------------------
  static byte[] shot; static Rectangle shotAt;
  static void Capture() {
    UiNow(delegate { SetWindowDisplayAffinity(bar.Handle, 0x11); SetWindowDisplayAffinity(nums.Handle, 0x11); }); DwmFlush(); // our own bar is not part of the screen
    var v = SystemInformation.VirtualScreen; using (var i = new Bitmap(v.Width, v.Height, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(i)) foreach (var s in Screen.AllScreens) g.CopyFromScreen(s.Bounds.Location, new Point(s.Bounds.X - v.X, s.Bounds.Y - v.Y), s.Bounds.Size);
      var d = i.LockBits(new Rectangle(0, 0, v.Width, v.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb); var b = new byte[v.Width * v.Height * 4]; Marshal.Copy(d.Scan0, b, 0, b.Length); i.UnlockBits(d); shot = b; shotAt = v;
    }
    UiNow(delegate { SetWindowDisplayAffinity(bar.Handle, 0); SetWindowDisplayAffinity(nums.Handle, 0); });
  }
  static byte[] Cut(Rectangle r, int zoom) { // part of the picture, optionally enlarged for small text
    int w = r.Width * zoom, sw = shotAt.Width * 4; var o = new byte[w * r.Height * zoom * 4];
    for (int y = 0; y < r.Height * zoom; y++) {
      int from = (y / zoom + r.Y - shotAt.Y) * sw + (r.X - shotAt.X) * 4; if (zoom == 1) { Buffer.BlockCopy(shot, from, o, y * w * 4, w * 4); continue; }
      for (int x = 0; x < w; x++) { int a = from + x / zoom * 4, b = (y * w + x) * 4; o[b] = shot[a]; o[b + 1] = shot[a + 1]; o[b + 2] = shot[a + 2]; o[b + 3] = 255; }
    }
    return o;
  }
  static int Words(StringBuilder o, Rectangle r, int zoom, int line) {
    var engine = Ocr.OcrEngine.TryCreateFromUserProfileLanguages() ?? Ocr.OcrEngine.TryCreateFromLanguage(new global::Windows.Globalization.Language("en-US")); if (engine == null || r.Width < 8 || r.Height < 8) return line;
    var bytes = new global::Windows.Storage.Streams.DataWriter(); bytes.WriteBytes(Cut(r, zoom));
    using (var sb = Wgi.SoftwareBitmap.CreateCopyFromBuffer(bytes.DetachBuffer(), Wgi.BitmapPixelFormat.Bgra8, r.Width * zoom, r.Height * zoom, Wgi.BitmapAlphaMode.Ignore)) {
      var t = engine.RecognizeAsync(sb); while (t.Status == global::Windows.Foundation.AsyncStatus.Started) Thread.Sleep(3);
      foreach (var l in t.GetResults().Lines) { line++; foreach (var w in l.Words) { var q = w.BoundingRect; int x = (int)(q.X / zoom) + r.X, y = (int)(q.Y / zoom) + r.Y, ww = (int)(q.Width / zoom), hh = (int)(q.Height / zoom); if (Ours(new Point(x + ww / 2, y + hh / 2))) continue; o.Append("word\t" + line + "\t" + x + "\t" + y + "\t" + ww + "\t" + hh + "\t" + Clean(w.Text) + "\n"); } }
    }
    return line;
  }
  static void See(StringBuilder o, string folder) { // one picture per screen, kept in memory for "words" and written out for the icon detector
    lock (shotLock) { Capture(); int n = 0; foreach (var s in Screen.AllScreens) { var f = Path.Combine(folder, "voice-shot-" + n++ + ".raw"); File.WriteAllBytes(f, Cut(s.Bounds, 1)); o.Append("img\t" + f + "\t" + s.Bounds.X + "\t" + s.Bounds.Y + "\t" + s.Bounds.Width + "\t" + s.Bounds.Height + "\n"); } }
  }
  static string Common(Rectangle r) { // the main colours inside a box
    r = Rectangle.Intersect(r, shotAt); var c = new Dictionary<int, int>(); int step = Math.Max(1, (int)Math.Sqrt(r.Width * r.Height / 900.0));
    for (int y = r.Y; y < r.Bottom; y += step) for (int x = r.X; x < r.Right; x += step) { int i = ((y - shotAt.Y) * shotAt.Width + x - shotAt.X) * 4, k = (shot[i + 2] >> 4) << 8 | (shot[i + 1] >> 4) << 4 | shot[i] >> 4, n; c.TryGetValue(k, out n); c[k] = n + 1; }
    return String.Join(" ", c.OrderByDescending(x => x.Value).Take(3).Select(x => ((x.Key >> 8 & 15) * 17) + "," + ((x.Key >> 4 & 15) * 17) + "," + ((x.Key & 15) * 17) + "," + x.Value));
  }

  // ---- The bar and the numbers ---------------------------------------------------
  static Overlay bar, nums; static System.Windows.Forms.Timer hide;
  static void Ui(Action a) { bar.BeginInvoke(a); } static void UiNow(Action a) { bar.Invoke(a); }
  static void Say(string m) { Ui(delegate { var n = m.Split('\x1f'); bar.ShowBar(n); hide.Interval = n.Length > 1 ? 10000 : 3500; hide.Stop(); hide.Start(); }); }
  static void Marks(string a) { // "x,y,label;...|x,y,w,h;..." labels, then boxes to outline
    var q = a.Split('|'); var m = new List<KeyValuePair<Point, string>>(); var c = new List<Rectangle>(); var semi = new[] { ';' };
    foreach (var s in q[0].Split(semi, StringSplitOptions.RemoveEmptyEntries)) { var xy = s.Split(','); m.Add(new KeyValuePair<Point, string>(new Point(int.Parse(xy[0]), int.Parse(xy[1])), xy[2])); }
    if (q.Length > 1) foreach (var s in q[1].Split(semi, StringSplitOptions.RemoveEmptyEntries)) { var v = Array.ConvertAll(s.Split(','), int.Parse); c.Add(new Rectangle(v[0], v[1], v[2], v[3])); }
    Ui(delegate { nums.Marks = m; nums.Cells = c; if (m.Count > 0) nums.ShowMarks(); else nums.Hide(); });
  }

  // ---- Whatever is playing (Windows' own media controls: browsers, Spotify, players) ----
  static T Wait<T>(global::Windows.Foundation.IAsyncOperation<T> t) { for (int i = 0; t.Status == global::Windows.Foundation.AsyncStatus.Started && i < 600; i++) Thread.Sleep(5); return t.GetResults(); }
  // Only app identity and playback state are exposed to embedded clients.
  static void MediaSessions(StringBuilder o) {
    var all = Wait(Smtc.GlobalSystemMediaTransportControlsSessionManager.RequestAsync()).GetSessions();
    foreach (var s in all) {
      var id = System.Text.RegularExpressions.Regex.Replace(s.SourceAppUserModelId ?? "", "[\\t\\r\\n]", " ");
      o.Append("session\t" + id + "\t" + s.GetPlaybackInfo().PlaybackStatus + "\n");
    }
  }
  static void Playing(string[] a, StringBuilder o) { // media play|pause|toggle|next|prev|seek <s>|status [front process]
    var all = Wait(Smtc.GlobalSystemMediaTransportControlsSessionManager.RequestAsync()).GetSessions(); string proc = a.Length > 2 ? a[2].ToLower() : "", title = a.Length > 3 ? a[3].ToLower() : ""; Smtc.GlobalSystemMediaTransportControlsSession s = null; int best = -1; bool mine = false;
    foreach (var x in all) { // the one in the front window if its name is in the window title, else whichever is playing
      string name = ""; try { name = (Wait(x.TryGetMediaPropertiesAsync()).Title ?? "").ToLower().Trim(); } catch { } bool hit = name.Length > 2 && title.Length > 2 && (title.Contains(name.Length > 30 ? name.Substring(0, 30) : name) || name.Contains(title.Split(new[] { " - " }, StringSplitOptions.None)[0].Trim()));
      int n = (hit ? 10 : 0) + (x.GetPlaybackInfo().PlaybackStatus == Smtc.GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing ? 3 : 0) + (proc != "" && x.SourceAppUserModelId.ToLower().Contains(proc) ? 2 : 0); if (n > best) { best = n; s = x; mine = hit; }
    }
    if (s == null) { o.Append("media\tnone\n"); return; } if (a[0].StartsWith("my") && !mine) { o.Append("media\tother\n"); return; } if (a[0].StartsWith("my")) a[0] = a[0].Substring(2);
    bool ok = true; switch (a[0]) { case "play": ok = Wait(s.TryPlayAsync()); break; case "pause": ok = Wait(s.TryPauseAsync()); break; case "toggle": ok = Wait(s.TryTogglePlayPauseAsync()); break; case "next": ok = Wait(s.TrySkipNextAsync()); break; case "prev": ok = Wait(s.TrySkipPreviousAsync()); break; case "seek": ok = s.GetPlaybackInfo().Controls.IsPlaybackPositionEnabled && Wait(s.TryChangePlaybackPositionAsync((long)(double.Parse(a[1]) * 1e7))); break; }
    var t = s.GetTimelineProperties(); double pos = t.Position.TotalSeconds; if (s.GetPlaybackInfo().PlaybackStatus == Smtc.GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing && t.LastUpdatedTime.Year > 2000) pos += (DateTimeOffset.Now - t.LastUpdatedTime).TotalSeconds;
    o.Append("media\t" + (ok ? "ok" : "no") + "\t" + s.GetPlaybackInfo().PlaybackStatus + "\t" + pos + "\t" + t.EndTime.TotalSeconds + "\t" + (s.GetPlaybackInfo().Controls.IsPlaybackPositionEnabled ? 1 : 0) + "\t" + s.SourceAppUserModelId + "\n");
  }

  // ---- Commands --------------------------------------------------------------------
  static bool Select(string text) {
    var e = au.FocusedElement(); for (int i = 0; e != null && i < 4; i++, e = e.Parent) { var p = e.Patterns.Text.PatternOrDefault; if (p == null) continue; var r = p.DocumentRange.FindText(text, true, true); if (r == null) return false; r.Select(); return true; } return false;
  }
  static bool Editable(AutomationElement e) {
    var t = e.Properties.ControlType.ValueOrDefault; var v = e.Patterns.Value.PatternOrDefault; bool ro = v != null && v.IsReadOnly.ValueOrDefault;
    if (t == ControlType.Edit) return !ro; if (t == ControlType.ComboBox) return v != null && !ro && e.Patterns.Text.IsSupported;
    if (t == ControlType.Document) return !ro && e.Patterns.Text.IsSupported && e.Properties.FrameworkId.ValueOrDefault != "Chrome" || e.Properties.FrameworkId.ValueOrDefault == "Chrome" && v != null && !ro;
    return v != null && !ro && e.Patterns.Text.IsSupported;
  }
  static ushort[] Vks(string s) { return Array.ConvertAll(s.Split(','), ushort.Parse); }
  // ---- Push-to-talk: one key, watched everywhere in Windows ---------------------------------------------------------------
  // "ptt <vk> <1 to keep the key from reaching apps>" picks the key; "ptt 0" turns it off. A low-level keyboard hook on its
  // own thread looks at that one key and nothing else, and keeps nothing. Keys Ground Control presses itself are ignored.
  // Out, not asked for: "ptt", then "down", "up" or "cancel", then "end". Cancel means another key was pressed while it was
  // held (a shortcut like Right Ctrl+C), so what was said should be dropped.
  delegate IntPtr KeyProc(int code, IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct KBD { public uint vk, scan, flags, time; public IntPtr extra; }
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, KeyProc fn, IntPtr mod, uint thread);
  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
  static readonly KeyProc keyProc = OnKey; // kept in a field, so the garbage collector never frees what Windows calls
  static volatile int talkVk; static volatile bool talkSwallow; static bool talkDown, talkSpoiled; static IntPtr keyHook; static Thread keyThread;
  static readonly System.Collections.Concurrent.BlockingCollection<string> talkOut = new System.Collections.Concurrent.BlockingCollection<string>();
  static void Tell(string what) { talkOut.Add(what); } // written by its own thread, so the hook never waits on the pipe
  static void TalkKey(string[] a, StringBuilder o) {
    talkVk = int.Parse(a[0]); talkSwallow = a.Length > 1 && a[1] == "1";
    if (keyThread != null || talkVk == 0) return;
    var writer = new Thread(delegate() { foreach (var w in talkOut.GetConsumingEnumerable()) lock (outLock) { Console.Write("ptt\n" + w + "\nend\n"); Console.Out.Flush(); } }); writer.IsBackground = true; writer.Start();
    var ready = new ManualResetEvent(false);
    keyThread = new Thread(delegate() {
      keyHook = SetWindowsHookEx(13, keyProc, GetModuleHandle(null), 0); ready.Set();
      // Every quarter second: the key was turned off while held, or its let-go was missed (Windows can drop a slow hook).
      var check = new System.Windows.Forms.Timer(); check.Interval = 250; check.Tick += delegate {
        if (!talkDown) return; int vk = talkVk;
        if (vk == 0) { Release("cancel"); return; }
        if (!talkSwallow && (GetAsyncKeyState(vk) & 0x8000) == 0) Release(talkSpoiled ? null : "up");
      }; check.Start();
      System.Windows.Forms.Application.Run();
    });
    keyThread.IsBackground = true; keyThread.SetApartmentState(ApartmentState.STA); keyThread.Start(); ready.WaitOne(3000);
    if (keyHook == IntPtr.Zero) o.Append("error\tWindows did not let Ground Control watch the push-to-talk key.\n");
  }
  static void Release(string what) {
    talkDown = false; if (what != null) Tell(what);
    if (what == "up") Ui(delegate { hide.Stop(); hide.Interval = 1500; hide.Start(); }); // the result's caption replaces it
    else Ui(delegate { hide.Stop(); bar.Hide(); });
  }
  static IntPtr OnKey(int code, IntPtr w, IntPtr l) {
    int vk = talkVk;
    if (code >= 0 && vk != 0) {
      var k = (KBD)Marshal.PtrToStructure(l, typeof(KBD));
      bool injected = (k.flags & 0x10) != 0, up = (k.flags & 0x80) != 0;
      if (!injected && k.vk == vk) {
        if (!up && !talkDown) {
          talkDown = true; talkSpoiled = false; Tell("down");
          var t = new System.Windows.Forms.Timer(); t.Interval = 150; t.Tick += delegate { t.Stop(); t.Dispose(); // a quick tap or a shortcut shows nothing
            if (talkDown && !talkSpoiled) Ui(delegate { hide.Stop(); bar.ShowBar(new[] { "Listening\u2026 let go to run it" }); }); }; t.Start();
        } else if (up && talkDown) Release(talkSpoiled ? null : "up");
        if (talkSwallow) return (IntPtr)1;
      } else if (!injected && !up && talkDown && !talkSpoiled) { talkSpoiled = true; Tell("cancel"); Ui(delegate { hide.Stop(); bar.Hide(); }); }
    }
    return CallNextHookEx(keyHook, code, w, l);
  }
  // One command from app/helper.js: a holds its arguments, rows added to o are the answer. docs/helper.md lists them all.
  static void Do(string cmd, string[] a, StringBuilder o) {
    Func<int, int> I = delegate(int i) { return int.Parse(a[i]); };
    switch (cmd) {
      case "scan": Scan(o, a[0]); break;
      case "tabs": { // every tab of every browser window, also behind other windows
        var names = new HashSet<string>(a[0].Split(',')); var wins = new List<IntPtr>(); EnumWindows(delegate(IntPtr h, IntPtr l) { if (IsWindowVisible(h) && Real(h) && Title(h).Length > 0 && !Cloaked(h) && names.Contains(Proc(h).ToLower())) wins.Add(h); return true; }, IntPtr.Zero);
        foreach (var h in wins) try { foreach (var e in au.FromHandle(h).FindAllDescendants(new FlaUI.Core.Conditions.PropertyCondition(au.PropertyLibrary.Element.ControlType, ControlType.TabItem))) { if (e.Properties.ClassName.ValueOrDefault == "" ) continue; int id; lock (seenLock) { id = seen.Count; seen.Add(e); } o.Append("tab\t" + id + "\t" + h.ToInt64() + "\t" + Clean(e.Properties.Name.ValueOrDefault) + "\n"); } } catch { } break; }
      case "box": { var r = El(a[0]).Properties.BoundingRectangle.Value; o.Append("box\t" + r.X + "\t" + r.Y + "\t" + r.Width + "\t" + r.Height + "\n"); break; }
      case "see": See(o, a[0]); break;
      case "words": { int line = 0; foreach (var s in Screen.AllScreens) line = Words(o, s.Bounds, 1, line); break; }
      case "zoomwords": Words(o, Rectangle.Intersect(new Rectangle(I(0), I(1), I(2), I(3)), shotAt), 2, 0); break;
      case "colors": foreach (var s in a[0].Split(';')) { var v = Array.ConvertAll(s.Split(','), int.Parse); o.Append("color\t" + Common(new Rectangle(v[0], v[1], v[2], v[3])) + "\n"); } break;
      case "target": { var h = Target(a.Length == 0 || a[0] != "look"); if (h == IntPtr.Zero) { o.Append("error\tNo app window is open.\n"); break; } var r = Rectangle.Intersect(Rect(h), SystemInformation.VirtualScreen); Point c; GetCursorPos(out c); o.Append("window\t" + h.ToInt64() + "\t" + Proc(h) + "\t" + Clean(Title(h)) + "\t" + r.X + "\t" + r.Y + "\t" + r.Width + "\t" + r.Height + "\t" + (r.Contains(c) ? 1 : 0) + "\t" + c.X + "\t" + c.Y + "\n"); break; }
      case "focused": { var e = au.FocusedElement(); if (e == null) break; var r = e.Properties.BoundingRectangle.ValueOrDefault; o.Append("focused\t" + e.Properties.ControlType.ValueOrDefault + "\t" + (Editable(e) ? 1 : 0) + "\t" + Clean(e.Properties.Name.ValueOrDefault) + "\t" + r.X + "\t" + r.Y + "\t" + r.Width + "\t" + r.Height + "\n"); break; }
      case "windows": ListWindows(o); break;
      case "screens": foreach (var s in Screen.AllScreens) o.Append("screen\t" + s.Bounds.X + "\t" + s.Bounds.Y + "\t" + s.Bounds.Width + "\t" + s.Bounds.Height + "\t" + (s.Primary ? 1 : 0) + "\n"); break;
      case "focus": { var h = new IntPtr(long.Parse(a[0])); Focus(h); if (GetForegroundWindow() != h) o.Append("error\tWindows did not let that window come to the front.\n"); break; }
      case "state": { var h = a.Length > 1 ? new IntPtr(long.Parse(a[1])) : Target(true); if (h == IntPtr.Zero) { o.Append("error\tNo app window is open.\n"); break; } if (a[0] == "close") PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); else ShowWindow(h, a[0] == "max" ? 3 : a[0] == "restore" ? 9 : 6); break; }
      case "keys": Keys(Vks(a[0]), a.Length > 1 ? I(1) : 1); break;
      case "down": foreach (var k in Vks(a[0])) Key(k, false); break;
      case "up": foreach (var k in Vks(a[0])) Key(k, true); break;
      case "type": Type(Encoding.UTF8.GetString(Convert.FromBase64String(a[0]))); break;
      case "move": Move(I(0), I(1)); break;
      case "click": Move(I(0), I(1)); Thread.Sleep(25); Click(a.Length > 2 ? a[2] : "left", a.Length > 3 ? I(3) : 1); break;
      case "mouse": Mouse(a[0] == "down" ? 2u : 4u, 0); break;
      case "drag": Move(I(0), I(1)); Thread.Sleep(60); Mouse(2, 0); Thread.Sleep(120); Glide(I(0), I(1), I(2), I(3)); Thread.Sleep(120); Mouse(4, 0); break;
      case "wheel": { int n = I(0); for (int i = 0; i < Math.Abs(n); i++) { Mouse(a.Length > 1 && a[1] == "h" ? 0x1000u : 0x800u, 120 * Math.Sign(n) * (a.Length > 2 ? I(2) : 1)); Thread.Sleep(8); } break; }
      case "cursor": { Point c; GetCursorPos(out c); o.Append("cursor\t" + c.X + "\t" + c.Y + "\n"); break; }
      case "range": { var e = El(a[0]); var p = e.Patterns.RangeValue.PatternOrDefault; var v = e.Patterns.Value.PatternOrDefault; o.Append("range\t" + (p == null ? "\t\t\t" : p.Value.ValueOrDefault + "\t" + p.Minimum.ValueOrDefault + "\t" + p.Maximum.ValueOrDefault + "\t" + (p.IsReadOnly.ValueOrDefault ? 1 : 0)) + "\t" + Clean(v == null ? "" : v.Value.ValueOrDefault) + "\t" + e.Properties.FrameworkId.ValueOrDefault + "\n"); break; }
      case "setrange": El(a[0]).Patterns.RangeValue.Pattern.SetValue(double.Parse(a[1])); break;
      case "focusel": { try { El(a[0]).Focus(); } catch (Exception) { o.Append("error\tcould not focus that\n"); } break; } // keyboard to the player, so its own keys reach it
      case "into": { var p = El(a[0]).Patterns.ScrollItem.PatternOrDefault; if (p == null) o.Append("error\tnot scrollable\n"); else p.ScrollIntoView(); break; }
      case "select": o.Append("found\t" + (Select(a[0]) ? 1 : 0) + "\n"); break;
      case "media": Playing(a, o); break;
      case "media-sessions": MediaSessions(o); break;
      case "say": Say(a[0]); break;
      case "ptt": TalkKey(a, o); break;
      case "marks": Marks(a.Length > 0 ? a[0] : ""); break;
      default: o.Append("error\tunknown " + cmd + "\n"); break;
    }
  }
  static void Run(string id, string cmd, string[] a) {
    var o = new StringBuilder(); try { Do(cmd, a, o); } catch (Exception x) { while (x is AggregateException && x.InnerException != null) x = x.InnerException; o.Append("error\t" + Clean(x.Message) + "\n"); }
    lock (outLock) { Console.Write(id + "\n" + o + "end\n"); Console.Out.Flush(); }
  }
  static void Loop() {
    string line; while ((line = Console.ReadLine()) != null) {
      var q = line.Split('\t'); if (q.Length < 2) continue; var rest = q.Skip(2).ToArray();
      if (q[1] == "scan" || q[1] == "words" || q[1] == "see" || q[1] == "zoomwords") { var t = new Thread(delegate() { Run(q[0], q[1], rest); }); t.IsBackground = true; t.SetApartmentState(ApartmentState.MTA); t.Start(); } else Run(q[0], q[1], rest);
    }
    System.Windows.Forms.Application.Exit(); Environment.Exit(0);
  }
  [STAThread] static void Main() {
    try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); } catch { SetProcessDPIAware(); } // real pixels on every screen
    Console.InputEncoding = new UTF8Encoding(false); Console.OutputEncoding = new UTF8Encoding(false);
    Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture; System.Globalization.CultureInfo.DefaultThreadCurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
    au = new UIA3Automation(); bar = new Overlay(false); nums = new Overlay(true); var x = bar.Handle; x = nums.Handle;
    hide = new System.Windows.Forms.Timer(); hide.Interval = 3500; hide.Tick += delegate { hide.Stop(); bar.Hide(); };
    var t = new System.Windows.Forms.Timer(); t.Interval = 250; t.Tick += delegate { var f = GetForegroundWindow(); if (Real(f) && Title(f).Length == 0) f = GetAncestor(f, 3); if (Real(f) && Title(f).Length > 0) { if (f != last && f != woken) { woken = f; var h = f; Task.Factory.StartNew(delegate { try { var w = new Win { h = h, r = Rect(h) }; ReadWindow(w, 0, false, true); } catch { } }); } last = f; } }; // reading a window once wakes up its page, so the first command is quick t.Start();
    var th = new Thread(Loop); th.IsBackground = true; th.SetApartmentState(ApartmentState.MTA); th.Start(); System.Windows.Forms.Application.Run();
  }
}
