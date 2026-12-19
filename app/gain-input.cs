// A bounded, in-memory PCM input stream with modest gain. No audio is saved.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

sealed class GainInput : Stream {
  [StructLayout(LayoutKind.Sequential, Pack=2)] struct Format {
    public ushort tag, channels; public uint rate, bytesPerSecond; public ushort align, bits, extra;
  }
  [StructLayout(LayoutKind.Sequential)] struct Header {
    public IntPtr data; public uint length, recorded; public UIntPtr user; public uint flags, loops; public IntPtr next; public UIntPtr reserved;
  }
  [DllImport("winmm.dll")] static extern uint waveInOpen(out IntPtr h, uint device, ref Format f, IntPtr callback, IntPtr instance, uint flags);
  [DllImport("winmm.dll")] static extern uint waveInPrepareHeader(IntPtr h, IntPtr p, uint size);
  [DllImport("winmm.dll")] static extern uint waveInUnprepareHeader(IntPtr h, IntPtr p, uint size);
  [DllImport("winmm.dll")] static extern uint waveInAddBuffer(IntPtr h, IntPtr p, uint size);
  [DllImport("winmm.dll")] static extern uint waveInStart(IntPtr h);
  [DllImport("winmm.dll")] static extern uint waveInReset(IntPtr h);
  [DllImport("winmm.dll")] static extern uint waveInClose(IntPtr h);
  readonly object gate = new object(); readonly Queue<byte[]> queue = new Queue<byte[]>();
  readonly AutoResetEvent signal = new AutoResetEvent(false); readonly List<IntPtr> headers = new List<IntPtr>();
  readonly List<GCHandle> pins = new List<GCHandle>(); readonly uint size = (uint)Marshal.SizeOf(typeof(Header));
  IntPtr handle; Thread pump; volatile bool closed; byte[] current; int offset; double previous, filtered, gain=8; long position;
  int RawPeak; // peak in thousandths of full scale, reset by the diagnostic timer
  public int TakePeak() { return Interlocked.Exchange(ref RawPeak, 0); }
  static void Check(uint n) { if (n != 0) throw new IOException("Audio input error " + n); }
  public GainInput(int device = -1) {
    try {
      var f = new Format { tag=1, channels=1, rate=16000, bytesPerSecond=32000, align=2, bits=16 };
      Check(waveInOpen(out handle, device < 0 ? UInt32.MaxValue : (uint)device, ref f, signal.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, 0x50000));
      for (int i=0; i<6; i++) {
        var pin=GCHandle.Alloc(new byte[640], GCHandleType.Pinned); pins.Add(pin);
        IntPtr p=Marshal.AllocHGlobal((int)size); headers.Add(p);
        Marshal.StructureToPtr(new Header { data=pin.AddrOfPinnedObject(), length=640 }, p, false);
        Check(waveInPrepareHeader(handle, p, size)); Check(waveInAddBuffer(handle, p, size));
      }
      Check(waveInStart(handle)); pump=new Thread(Pump) { IsBackground=true }; pump.Start();
    } catch { Dispose(); throw; }
  }
  void Pump() {
    try {
      while (!closed) {
        signal.WaitOne(100);
        foreach (var p in headers) {
          var h=(Header)Marshal.PtrToStructure(p, typeof(Header)); if ((h.flags & 1)==0) continue;
          var bytes=new byte[h.recorded]; Marshal.Copy(h.data, bytes, 0, bytes.Length);
          var samples=new double[bytes.Length/2]; double max=1;
          for (int i=0; i+1<bytes.Length; i+=2) {
            short sample=(short)(bytes[i] | bytes[i+1]<<8); int raw=(int)(Math.Abs((int)sample)*1000/32768);
            int old; do { old=RawPeak; if (raw<=old) break; } while (Interlocked.CompareExchange(ref RawPeak,raw,old)!=old);
            double x=sample; filtered=.97*(filtered+x-previous); previous=x;
            samples[i/2]=filtered; max=Math.Max(max, Math.Abs(filtered));
          }
          // Limit peaks immediately and restore gain gradually after loud speech.
          gain=Math.Min(Math.Min(8, 22000/max), gain + .1);
          for (int i=0; i<samples.Length; i++) {
            int y=(int)Math.Max(-32768, Math.Min(32767, samples[i]*gain)); bytes[2*i]=(byte)y; bytes[2*i+1]=(byte)(y>>8);
          }
          lock (gate) { if (queue.Count >= 100) queue.Dequeue(); queue.Enqueue(bytes); Monitor.PulseAll(gate); }
          if (!closed) Check(waveInAddBuffer(handle, p, size));
        }
      }
    } catch { } finally { lock (gate) { closed=true; Monitor.PulseAll(gate); } }
  }
  public override int Read(byte[] b, int start, int count) {
    if (count == 0) return 0;
    lock (gate) {
      int total=0;
      while (total < count) {
        while (!closed && current == null && queue.Count == 0) Monitor.Wait(gate);
        if (current == null && queue.Count > 0) { current=queue.Dequeue(); offset=0; }
        if (current == null) break;
        int n=Math.Min(count-total,current.Length-offset); Array.Copy(current,offset,b,start+total,n); offset+=n; total+=n;
        if (offset == current.Length) current=null;
      }
      position += total; return total;
    }
  }
  protected override void Dispose(bool disposing) {
    closed=true; lock(gate) Monitor.PulseAll(gate); signal.Set(); if (pump!=null) pump.Join(1000);
    if (handle!=IntPtr.Zero) { waveInReset(handle); foreach(var p in headers) waveInUnprepareHeader(handle,p,size); waveInClose(handle); handle=IntPtr.Zero; }
    foreach(var p in headers) Marshal.FreeHGlobal(p); headers.Clear(); foreach(var pin in pins) if(pin.IsAllocated) pin.Free(); pins.Clear();
    if (disposing) signal.Dispose(); base.Dispose(disposing);
  }
  // SAPI asks for a length and position even for live input. These are virtual offsets.
  public override bool CanRead { get { return true; } } public override bool CanSeek { get { return true; } } public override bool CanWrite { get { return false; } }
  public override long Length { get { return Int64.MaxValue / 2; } } public override long Position { get { return position; } set { Seek(value, SeekOrigin.Begin); } }
  public override void Flush() {} public override long Seek(long o, SeekOrigin s) {
    long next = s == SeekOrigin.Begin ? o : s == SeekOrigin.Current ? position + o : Length + o;
    if (next < 0) throw new IOException("Invalid audio position"); position=next; return position;
  }
  public override void SetLength(long n) { throw new NotSupportedException(); } public override void Write(byte[] b,int o,int n) { throw new NotSupportedException(); }
}
