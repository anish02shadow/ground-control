using System;
using System.Runtime.InteropServices;

// Focus Assist ("Do not disturb") on Windows 10 and 11. Windows keeps the live
// state in a WNF state name; writing it takes effect at once, the same as the
// quick action tile. 0 = off, 1 = priority only, 2 = alarms only.
namespace LaptopAgent {
  public static class Focus {
    [DllImport("ntdll.dll")] static extern int ZwUpdateWnfStateData(ref ulong name, byte[] buf, int len, IntPtr type, IntPtr scope, uint match, uint check);
    [DllImport("ntdll.dll")] static extern int ZwQueryWnfStateData(ref ulong name, IntPtr type, IntPtr scope, out uint stamp, byte[] buf, ref int len);
    const ulong QUIET_HOURS_PROFILE = 0x0D83063EA3BF1C75;

    public static int Set(int mode) {
      ulong n = QUIET_HOURS_PROFILE;
      return ZwUpdateWnfStateData(ref n, BitConverter.GetBytes(mode), 4, IntPtr.Zero, IntPtr.Zero, 0, 0);
    }

    public static int Get() {
      ulong n = QUIET_HOURS_PROFILE; uint stamp; var b = new byte[4]; int len = 4;
      int r = ZwQueryWnfStateData(ref n, IntPtr.Zero, IntPtr.Zero, out stamp, b, ref len);
      if (r != 0) return -1;
      return len >= 4 ? BitConverter.ToInt32(b, 0) : 0;
    }
  }
}
