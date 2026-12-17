// Window, display and shell helpers. Loaded through psCs() in index.js.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace LaptopAgent {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
    public int dmFields, dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
  }

  public static class Win {
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hh, bool repaint);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int SystemParametersInfo(int action, int param, string value, int flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string device, int mode, ref DEVMODE dm);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettings(ref DEVMODE dm, int flags);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);

    public static void Focus(long handle) {
      var h = new IntPtr(handle);
      if (IsIconic(h)) ShowWindow(h, 9);
      // A tap of Alt lets a background process take the foreground.
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(h);
    }

    // 0 hide, 3 maximize, 6 minimize, 9 restore
    public static void Show(long handle, int cmd) { ShowWindow(new IntPtr(handle), cmd); }

    public static void Move(long handle, int x, int y, int w, int h) {
      SetProcessDPIAware();
      ShowWindow(new IntPtr(handle), 9);
      MoveWindow(new IntPtr(handle), x, y, w, h, true);
    }

    // pid \t title of the foreground window
    public static string Active() {
      var h = GetForegroundWindow(); uint pid; GetWindowThreadProcessId(h, out pid);
      var sb = new StringBuilder(512); GetWindowText(h, sb, 512);
      return pid + "\t" + sb;
    }

    public static long Foreground() { return GetForegroundWindow().ToInt64(); }
    public static void DpiAware() { SetProcessDPIAware(); }

    public static void Wallpaper(string path) { SystemParametersInfo(20, 0, path, 3); }

    static DEVMODE Mode() { var dm = new DEVMODE(); dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)); return dm; }

    public static string Resolution() {
      var dm = Mode(); EnumDisplaySettings(null, -1, ref dm);
      return dm.dmPelsWidth + "x" + dm.dmPelsHeight + "@" + dm.dmDisplayFrequency;
    }

    public static string[] Resolutions() {
      var list = new List<string>(); var dm = Mode();
      for (int i = 0; EnumDisplaySettings(null, i, ref dm); i++) { var r = dm.dmPelsWidth + "x" + dm.dmPelsHeight; if (!list.Contains(r)) list.Add(r); }
      return list.ToArray();
    }

    // Returns 0 on success (DISP_CHANGE_SUCCESSFUL), 1 if a restart is needed, negative on failure.
    public static int SetResolution(int w, int h) {
      var dm = Mode(); EnumDisplaySettings(null, -1, ref dm);
      dm.dmPelsWidth = w; dm.dmPelsHeight = h; dm.dmFields = 0x80000 | 0x100000;
      return ChangeDisplaySettings(ref dm, 1);
    }
  }
}
