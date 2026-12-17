// Core Audio interop: master and mic volume, mute, device list, default
// device switching and per-app volume. Loaded through psCs() in index.js.
// Interfaces declare only the vtable slots we call, in order.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace LaptopAgent {
  [StructLayout(LayoutKind.Sequential)] public struct PropertyKey { public Guid fmtid; public int pid; }
  [StructLayout(LayoutKind.Sequential)] public struct PropVariant { public ushort vt, r1, r2, r3; public IntPtr p; public int p2; }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int flow, int stateMask, out IMMDeviceCollection devices);
    int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection { int GetCount(out int count); int Item(int index, out IMMDevice device); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    int OpenPropertyStore(int access, out IPropertyStore store);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
  }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore { int GetCount(out int c); int GetAt(int i, out PropertyKey k); int GetValue(ref PropertyKey k, out PropVariant v); }
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr n); int UnregisterControlChangeNotify(IntPtr n);
    int GetChannelCount(out int c); int SetMasterVolumeLevel(float db, ref Guid ctx);
    int SetMasterVolumeLevelScalar(float v, ref Guid ctx); int GetMasterVolumeLevel(out float db);
    int GetMasterVolumeLevelScalar(out float v);
    int SetChannelVolumeLevel(int ch, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(int ch, float v, ref Guid ctx);
    int GetChannelVolumeLevel(int ch, out float db); int GetChannelVolumeLevelScalar(int ch, out float v);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int GetAudioSessionControl(IntPtr g, int f, out IntPtr c); int GetSimpleAudioVolume(IntPtr g, int f, out IntPtr v);
    int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { int GetCount(out int c); int GetSession(int i, out IAudioSessionControl2 s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int GetState(out int s); int GetDisplayName(out IntPtr n); int SetDisplayName(IntPtr n, IntPtr c);
    int GetIconPath(out IntPtr p); int SetIconPath(IntPtr p, IntPtr c); int GetGroupingParam(out Guid g); int SetGroupingParam(IntPtr g, IntPtr c);
    int RegisterAudioSessionNotification(IntPtr n); int UnregisterAudioSessionNotification(IntPtr n);
    int GetSessionIdentifier(out IntPtr s); int GetSessionInstanceIdentifier(out IntPtr s); int GetProcessId(out int pid);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    int SetMasterVolume(float v, ref Guid c); int GetMasterVolume(out float v);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
  }
  // Undocumented but stable since Vista; the only way to change the default device.
  [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPolicyConfig {
    int GetMixFormat(IntPtr a, IntPtr b); int GetDeviceFormat(IntPtr a, int b, IntPtr c); int ResetDeviceFormat(IntPtr a);
    int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c); int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
    int SetProcessingPeriod(IntPtr a, IntPtr b); int GetShareMode(IntPtr a, IntPtr b); int SetShareMode(IntPtr a, IntPtr b);
    int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c); int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
    int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom {}
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigCom {}

  public static class Audio {
    static Guid Ctx = Guid.Empty;
    static void H(int hr) { if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
    static IMMDeviceEnumerator En() { return (IMMDeviceEnumerator)new MMDeviceEnumeratorCom(); }
    static IMMDevice Default(bool mic) { IMMDevice d; H(En().GetDefaultAudioEndpoint(mic ? 1 : 0, 0, out d)); return d; }
    static T Activate<T>(IMMDevice d) { Guid iid = typeof(T).GUID; object o; H(d.Activate(ref iid, 23, IntPtr.Zero, out o)); return (T)o; }
    static IAudioEndpointVolume Vol(bool mic) { return Activate<IAudioEndpointVolume>(Default(mic)); }

    public static int GetVolume(bool mic) { float v; H(Vol(mic).GetMasterVolumeLevelScalar(out v)); return (int)Math.Round(v * 100); }
    public static void SetVolume(bool mic, int percent) { H(Vol(mic).SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, percent)) / 100f, ref Ctx)); }
    public static bool GetMute(bool mic) { bool m; H(Vol(mic).GetMute(out m)); return m; }
    public static void SetMute(bool mic, bool mute) { H(Vol(mic).SetMute(mute, ref Ctx)); }

    static string Name(IMMDevice d) {
      IPropertyStore s; H(d.OpenPropertyStore(0, out s));
      var k = new PropertyKey { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
      PropVariant v; H(s.GetValue(ref k, out v));
      return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "";
    }
    static string Id(IMMDevice d) { string id; H(d.GetId(out id)); return id; }

    // One line per active device: id \t name \t 1 if default.
    public static string[] Devices(bool mic) {
      string def = Id(Default(mic));
      IMMDeviceCollection c; H(En().EnumAudioEndpoints(mic ? 1 : 0, 1, out c));
      int n; H(c.GetCount(out n));
      var list = new List<string>();
      for (int i = 0; i < n; i++) { IMMDevice d; H(c.Item(i, out d)); string id = Id(d); list.Add(id + "\t" + Name(d) + "\t" + (id == def ? "1" : "0")); }
      return list.ToArray();
    }

    public static void SetDefault(string id) {
      var p = (IPolicyConfig)new PolicyConfigCom();
      for (int role = 0; role < 3; role++) H(p.SetDefaultEndpoint(id, role));
    }

    static List<KeyValuePair<int, ISimpleAudioVolume>> SessionList() {
      var m = Activate<IAudioSessionManager2>(Default(false));
      IAudioSessionEnumerator e; H(m.GetSessionEnumerator(out e));
      int n; H(e.GetCount(out n));
      var list = new List<KeyValuePair<int, ISimpleAudioVolume>>();
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; H(e.GetSession(i, out s));
        int pid; s.GetProcessId(out pid);
        if (pid != 0) list.Add(new KeyValuePair<int, ISimpleAudioVolume>(pid, (ISimpleAudioVolume)s));
      }
      return list;
    }

    // One line per app playing audio: pid \t volume \t 1 if muted.
    public static string[] Sessions() {
      var r = new List<string>();
      foreach (var kv in SessionList()) { float v; bool m; kv.Value.GetMasterVolume(out v); kv.Value.GetMute(out m); r.Add(kv.Key + "\t" + (int)Math.Round(v * 100) + "\t" + (m ? "1" : "0")); }
      return r.ToArray();
    }

    // percent < 0 leaves volume alone; mute < 0 leaves mute alone. Returns sessions changed.
    public static int SetApp(int[] pids, int percent, int mute) {
      int n = 0;
      foreach (var kv in SessionList()) {
        if (Array.IndexOf(pids, kv.Key) < 0) continue;
        if (percent >= 0) H(kv.Value.SetMasterVolume(Math.Min(100, percent) / 100f, ref Ctx));
        if (mute >= 0) H(kv.Value.SetMute(mute == 1, ref Ctx));
        n++;
      }
      return n;
    }
  }
}
