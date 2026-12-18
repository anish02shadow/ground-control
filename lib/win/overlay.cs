// Laptop-side overlay and tray icon (V5, F5, P2). Compiled by PowerShell's
// Add-Type (C# 5: no string interpolation or ?. operators) and driven by
// lib/overlay.js over stdin/stdout, one tab-separated command per line.
//
// stdin:  phone <label>          phone connected ("" = none)
//         paused <0|1>
//         sharing <0|1>
//         live <camera 0|1> <mic 0|1> <phone>   red pill while the phone sees/hears
//         task <from> <title>    a request started
//         steps <s:text>|...     s = ok, run, wait, err
//         caption <text>         what the screen agent is doing
//         done <text>            finished (bar fades after a few seconds)
//         idle
// stdout: ready, menu <open|pair|pause|resume|stop|stopmedia|quit>
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace LaptopAgentOverlay {
  public static class Theme {
    public static Color Bg = Color.FromArgb(31, 31, 31);
    public static Color Line = Color.FromArgb(60, 60, 60);
    public static Color Text = Color.White;
    public static Color Muted = Color.FromArgb(160, 164, 170);
    public static Color Blue = Color.FromArgb(13, 153, 255);
    public static Color Ink = Color.FromArgb(26, 26, 26);

    public static GraphicsPath Round(RectangleF r, float radius) {
      var p = new GraphicsPath();
      float d = radius * 2;
      if (d > r.Height) d = r.Height;
      p.AddArc(r.X, r.Y, d, d, 180, 90);
      p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
      p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
      p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
      p.CloseFigure();
      return p;
    }

    public static void Orb(Graphics g, float x, float y, float size) {
      using (var glow = new GraphicsPath()) {
        glow.AddEllipse(x - size * 0.35f, y - size * 0.35f, size * 1.7f, size * 1.7f);
        using (var pg = new PathGradientBrush(glow)) {
          pg.CenterColor = Color.FromArgb(110, 13, 153, 255);
          pg.SurroundColors = new Color[] { Color.FromArgb(0, 13, 153, 255) };
          g.FillPath(pg, glow);
        }
      }
      using (var body = new GraphicsPath()) {
        body.AddEllipse(x, y, size, size);
        using (var pg = new PathGradientBrush(body)) {
          pg.CenterPoint = new PointF(x + size * 0.35f, y + size * 0.3f);
          pg.CenterColor = Color.FromArgb(124, 200, 255);
          pg.SurroundColors = new Color[] { Color.FromArgb(10, 111, 209) };
          g.FillPath(pg, body);
        }
      }
      Star(g, x + size / 2, y + size / 2, size * 0.2f, Brushes.White);
    }

    public static void Star(Graphics g, float cx, float cy, float r, Brush b) {
      float k = r * 0.28f;
      g.FillPolygon(b, new PointF[] {
        new PointF(cx, cy - r), new PointF(cx + k, cy - k), new PointF(cx + r, cy), new PointF(cx + k, cy + k),
        new PointF(cx, cy + r), new PointF(cx - k, cy + k), new PointF(cx - r, cy), new PointF(cx - k, cy - k)
      });
    }
  }

  public class Step { public string State; public string Text; }

  // The bar at the top of the screen. Never takes focus, stays on top.
  public class Bar : Form {
    public string From = "", Title = "", Caption = "", Phone = "";
    public List<Step> Steps = new List<Step>();
    public bool Working, Done;
    RectangleF stopRect = RectangleF.Empty;
    public event EventHandler StopClicked;
    System.Windows.Forms.Timer spin = new System.Windows.Forms.Timer();
    float angle;

    public Bar() {
      base.Text = "Laptop Agent overlay"; // voice control leaves these windows alone
      FormBorderStyle = FormBorderStyle.None;
      ShowInTaskbar = false;
      TopMost = true;
      StartPosition = FormStartPosition.Manual;
      BackColor = Color.Magenta;
      TransparencyKey = Color.Magenta;
      DoubleBuffered = true;
      Font = new Font("Segoe UI", 9.5f);
      spin.Interval = 40;
      spin.Tick += delegate { angle = (angle + 18) % 360; if (Working) Invalidate(); };
      spin.Start();
    }

    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
      get {
        var cp = base.CreateParams;
        cp.ExStyle |= 0x80 | 0x08000000 | 0x8; // toolwindow, noactivate, topmost
        return cp;
      }
    }

    public void Layout2() {
      var screen = Screen.PrimaryScreen.WorkingArea;
      Size s = Working || Done ? new Size(660, 92) : new Size(250, 44);
      Size = s;
      Location = new Point(screen.Left + (screen.Width - s.Width) / 2, screen.Top + 14);
      Invalidate();
    }

    protected override void OnMouseClick(MouseEventArgs e) {
      if (stopRect.Contains(e.Location) && StopClicked != null) StopClicked(this, EventArgs.Empty);
    }

    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics;
      g.SmoothingMode = SmoothingMode.AntiAlias;
      g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
      var r = new RectangleF(2, 2, Width - 5, Height - 5);
      using (var path = Theme.Round(r, r.Height / 2)) {
        using (var b = new SolidBrush(Theme.Bg)) g.FillPath(b, path);
        using (var pen = new Pen(Working ? Color.FromArgb(160, 13, 153, 255) : Theme.Line, Working ? 2f : 1f)) g.DrawPath(pen, path);
      }
      stopRect = RectangleF.Empty;
      if (!Working && !Done) {
        using (var dot = new SolidBrush(Theme.Blue)) g.FillEllipse(dot, 20, Height / 2 - 5, 9, 9);
        using (var f = new Font("Segoe UI Semibold", 9.5f)) g.DrawString(Phone + " connected", f, Brushes.White, 36, Height / 2 - 10);
        return;
      }
      Theme.Orb(g, 18, Height / 2 - 18, 36);
      using (var small = new Font("Segoe UI", 8.5f))
      using (var bold = new Font("Segoe UI Semibold", 10.5f))
      using (var muted = new SolidBrush(Theme.Muted)) {
        g.DrawString(From, small, muted, 66, 16);
        g.DrawString(Title, bold, Brushes.White, new RectangleF(66, 34, 210, 44), new StringFormat { Trimming = StringTrimming.EllipsisWord });
        using (var pen = new Pen(Theme.Line)) g.DrawLine(pen, 288, 18, 288, Height - 20);
        float x = 302, y = 16;
        int shown = 0;
        int startAt = Math.Max(0, Steps.Count - 4);
        for (int i = startAt; i < Steps.Count; i++) {
          var s = Steps[i];
          float sx = x + (shown / 2) * 150, sy = y + (shown % 2) * 30;
          DrawState(g, s.State, sx, sy + 3);
          using (var brush = new SolidBrush(s.State == "wait" ? Theme.Muted : Color.White))
            g.DrawString(s.Text, small, brush, new RectangleF(sx + 18, sy, 128, 30), new StringFormat { Trimming = StringTrimming.EllipsisCharacter });
          shown++;
        }
        if (Steps.Count == 0 && Caption.Length > 0) g.DrawString(Caption, small, Brushes.White, x, y + 12);
      }
      if (Working) {
        stopRect = new RectangleF(Width - 78, Height / 2 - 16, 60, 32);
        using (var p = Theme.Round(stopRect, 16)) {
          using (var pen = new Pen(Color.FromArgb(120, 120, 120))) g.DrawPath(pen, p);
        }
        using (var f = new Font("Segoe UI Semibold", 9f)) {
          var sz = g.MeasureString("Stop", f);
          g.DrawString("Stop", f, Brushes.White, stopRect.X + (stopRect.Width - sz.Width) / 2, stopRect.Y + (stopRect.Height - sz.Height) / 2);
        }
      }
    }

    void DrawState(Graphics g, string state, float x, float y) {
      if (state == "ok") {
        using (var pen = new Pen(Color.White, 1.6f)) g.DrawLines(pen, new PointF[] { new PointF(x + 2, y + 7), new PointF(x + 5, y + 10), new PointF(x + 11, y + 3) });
      } else if (state == "err") {
        using (var pen = new Pen(Color.FromArgb(255, 120, 110), 1.6f)) { g.DrawLine(pen, x + 2, y + 2, x + 10, y + 10); g.DrawLine(pen, x + 10, y + 2, x + 2, y + 10); }
      } else if (state == "run") {
        using (var pen = new Pen(Theme.Blue, 2f)) g.DrawArc(pen, x, y, 12, 12, angle, 270);
      } else {
        using (var pen = new Pen(Theme.Muted, 1.2f) { DashStyle = DashStyle.Dot }) g.DrawEllipse(pen, x, y, 12, 12);
      }
    }
  }

  // The panel that opens from the tray icon.
  public class TrayPanel : Form {
    public string Phone = "", Agent = "Idle", Sharing = "Off";
    public bool Paused;
    RectangleF pairRect, pauseRect;
    public event Action<string> OnAction;

    public TrayPanel() {
      base.Text = "Laptop Agent overlay"; // voice control leaves these windows alone
      FormBorderStyle = FormBorderStyle.None;
      ShowInTaskbar = false;
      TopMost = true;
      StartPosition = FormStartPosition.Manual;
      BackColor = Color.White;
      DoubleBuffered = true;
      Size = new Size(300, 180);
      Deactivate += delegate { Hide(); };
    }

    public void ShowNearTray() {
      var wa = Screen.PrimaryScreen.WorkingArea;
      Location = new Point(wa.Right - Width - 12, wa.Bottom - Height - 12);
      Show();
      Activate();
      Invalidate();
    }

    protected override void OnMouseClick(MouseEventArgs e) {
      if (pairRect.Contains(e.Location) && OnAction != null) { Hide(); OnAction("pair"); }
      if (pauseRect.Contains(e.Location) && OnAction != null) { OnAction(Paused ? "resume" : "pause"); }
    }

    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics;
      g.SmoothingMode = SmoothingMode.AntiAlias;
      g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
      using (var pen = new Pen(Color.FromArgb(229, 229, 229))) g.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
      using (var icon = Theme.Round(new RectangleF(16, 16, 28, 28), 7)) using (var b = new SolidBrush(Theme.Ink)) g.FillPath(b, icon);
      Theme.Star(g, 30, 30, 6, Brushes.White);
      using (var bold = new Font("Segoe UI Semibold", 10.5f)) g.DrawString("Laptop Agent", bold, new SolidBrush(Theme.Ink), 52, 13);
      using (var small = new Font("Segoe UI", 8.5f)) g.DrawString("Starts with Windows", small, Brushes.Gray, 52, 31);
      using (var f = new Font("Segoe UI", 9.5f))
      using (var ink = new SolidBrush(Theme.Ink)) {
        Row(g, f, ink, "Phone", Phone.Length > 0 ? Phone + " connected" : "Not connected", 60, Phone.Length > 0);
        Row(g, f, ink, "Agent", Paused ? "Paused" : Agent, 82, false);
        Row(g, f, ink, "Screen sharing", Sharing, 104, false);
      }
      pairRect = new RectangleF(16, 134, 128, 32);
      pauseRect = new RectangleF(152, 134, 132, 32);
      using (var p = Theme.Round(pairRect, 6)) using (var pen = new Pen(Color.FromArgb(220, 220, 220))) g.DrawPath(pen, p);
      using (var p = Theme.Round(pauseRect, 6)) using (var b = new SolidBrush(Theme.Ink)) g.FillPath(b, p);
      using (var f = new Font("Segoe UI Semibold", 9f)) {
        Center(g, "Pair a phone", f, new SolidBrush(Theme.Ink), pairRect);
        Center(g, Paused ? "Resume agent" : "Pause agent", f, Brushes.White, pauseRect);
      }
    }

    void Row(Graphics g, Font f, Brush ink, string label, string value, float y, bool dot) {
      g.DrawString(label, f, Brushes.DimGray, 16, y);
      var sz = g.MeasureString(value, f);
      g.DrawString(value, f, ink, Width - 16 - sz.Width, y);
      if (dot) using (var b = new SolidBrush(Theme.Blue)) g.FillEllipse(b, Width - 26 - sz.Width, y + 6, 7, 7);
    }

    static void Center(Graphics g, string s, Font f, Brush b, RectangleF r) {
      var sz = g.MeasureString(s, f);
      g.DrawString(s, f, b, r.X + (r.Width - sz.Width) / 2, r.Y + (r.Height - sz.Height) / 2);
    }
  }

  // Red pill at the top of the screen while the phone sees the camera or hears
  // the mic. Always on top, can't be closed, only clicked to turn both off.
  public class LivePill : Form {
    public string Text2 = "";
    public event Action Clicked;
    public LivePill() {
      base.Text = "Laptop Agent overlay"; // voice control leaves these windows alone
      FormBorderStyle = FormBorderStyle.None;
      ShowInTaskbar = false;
      TopMost = true;
      StartPosition = FormStartPosition.Manual;
      BackColor = Color.FromArgb(200, 30, 30);
      DoubleBuffered = true;
      Cursor = Cursors.Hand;
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
      get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; return cp; } // NOACTIVATE, TOOLWINDOW, TOPMOST
    }
    public void Place() {
      using (var g = CreateGraphics()) using (var f = new Font("Segoe UI Semibold", 10f)) {
        var sz = g.MeasureString(Text2, f);
        Size = new Size((int)sz.Width + 40, 30);
      }
      var wa = Screen.PrimaryScreen.WorkingArea;
      Location = new Point(wa.Left + (wa.Width - Width) / 2, wa.Top + 8);
      using (var p = Theme.Round(new RectangleF(0, 0, Width, Height), 15)) Region = new Region(p);
      Invalidate();
    }
    protected override void OnMouseClick(MouseEventArgs e) { if (Clicked != null) Clicked(); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics;
      g.SmoothingMode = SmoothingMode.AntiAlias;
      g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
      g.FillEllipse(Brushes.White, 12, 11, 8, 8);
      using (var f = new Font("Segoe UI Semibold", 10f)) g.DrawString(Text2, f, Brushes.White, 26, 5);
    }
  }

  public static class App {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static Bar bar;
    static TrayPanel panel;
    static LivePill pill;
    static bool liveCam, liveMic;
    static NotifyIcon tray;
    static MenuItem pauseItem;
    static System.Windows.Forms.Timer fade = new System.Windows.Forms.Timer();
    static bool paused;

    static void Out(string s) { Console.Out.WriteLine(s); Console.Out.Flush(); }

    static Icon MakeIcon() {
      var bmp = new Bitmap(32, 32);
      using (var g = Graphics.FromImage(bmp)) {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (var p = Theme.Round(new RectangleF(1, 1, 30, 30), 8)) using (var b = new SolidBrush(Theme.Ink)) g.FillPath(b, p);
        Theme.Star(g, 16, 16, 8, Brushes.White);
      }
      return Icon.FromHandle(bmp.GetHicon());
    }

    public static void Run() {
      try { SetProcessDPIAware(); } catch { }
      Application.EnableVisualStyles();
      bar = new Bar();
      bar.StopClicked += delegate { Out("menu stop"); };
      panel = new TrayPanel();
      pill = new LivePill();
      pill.Clicked += delegate { Out("menu stopmedia"); };
      panel.OnAction += delegate(string a) { Out("menu " + a); };
      pauseItem = new MenuItem("Pause agent", delegate { Out(paused ? "menu resume" : "menu pause"); });
      tray = new NotifyIcon();
      tray.Icon = MakeIcon();
      tray.Text = "Laptop Agent";
      tray.ContextMenu = new ContextMenu(new MenuItem[] {
        new MenuItem("Open dashboard", delegate { Out("menu open"); }),
        new MenuItem("Pair a phone", delegate { Out("menu pair"); }),
        pauseItem,
        new MenuItem("-"),
        new MenuItem("Quit Laptop Agent", delegate { Out("menu quit"); })
      });
      tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) panel.ShowNearTray(); };
      tray.Visible = true;
      fade.Interval = 6000;
      fade.Tick += delegate { fade.Stop(); bar.Done = false; bar.Steps.Clear(); Refresh(); };

      var reader = new Thread(delegate () {
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          var l = line;
          try { bar.BeginInvoke(new Action(delegate { Handle(l); })); } catch { }
        }
        try { bar.BeginInvoke(new Action(delegate { tray.Visible = false; Application.Exit(); })); } catch { }
      });
      reader.IsBackground = true;
      bar.CreateControl();
      if (bar.Handle == IntPtr.Zero) return;
      reader.Start();
      Out("ready");
      Application.Run();
      tray.Visible = false;
    }

    static void Refresh() {
      bool show = bar.Working || bar.Done || bar.Phone.Length > 0;
      bar.Layout2();
      if (show && !bar.Visible) bar.Show();
      if (!show && bar.Visible) bar.Hide();
      panel.Phone = bar.Phone;
      panel.Paused = paused;
      panel.Agent = bar.Working ? "Running a request" : "Idle";
      panel.Invalidate();
      pauseItem.Text = paused ? "Resume agent" : "Pause agent";
      tray.Text = liveCam || liveMic ? (liveCam && liveMic ? "Laptop Agent: camera and mic on" : liveCam ? "Laptop Agent: camera on" : "Laptop Agent: mic on") : paused ? "Laptop Agent (paused)" : bar.Phone.Length > 0 ? "Laptop Agent: " + bar.Phone + " connected" : "Laptop Agent";
    }

    static void Handle(string line) {
      var parts = line.Split('\t');
      string cmd = parts[0];
      string a = parts.Length > 1 ? parts[1] : "";
      string b = parts.Length > 2 ? parts[2] : "";
      if (cmd == "phone") bar.Phone = a;
      else if (cmd == "paused") paused = a == "1";
      else if (cmd == "sharing") panel.Sharing = a == "1" ? "On, no click needed" : "Off";
      else if (cmd == "live") {
        liveCam = a == "1"; liveMic = b == "1";
        string who = parts.Length > 3 && parts[3].Length > 0 ? parts[3] : "your phone";
        string what = liveCam && liveMic ? "Camera and mic" : liveCam ? "Camera" : "Microphone";
        if (liveCam || liveMic) { pill.Text2 = what + " on for " + who + ". Click to turn off"; pill.Place(); if (!pill.Visible) pill.Show(); }
        else if (pill.Visible) pill.Hide();
      }
      else if (cmd == "task") { fade.Stop(); bar.From = a; bar.Title = b; bar.Caption = ""; bar.Steps.Clear(); bar.Working = true; bar.Done = false; }
      else if (cmd == "steps") {
        bar.Steps.Clear();
        foreach (var s in a.Split('|')) {
          int i = s.IndexOf(':');
          if (i > 0) bar.Steps.Add(new Step { State = s.Substring(0, i), Text = s.Substring(i + 1) });
        }
      }
      else if (cmd == "caption") bar.Caption = a;
      else if (cmd == "done") { bar.Working = false; bar.Done = true; if (a.Length > 0) bar.Caption = a; fade.Stop(); fade.Start(); }
      else if (cmd == "idle") { bar.Working = false; bar.Done = false; }
      Refresh();
    }
  }
}
