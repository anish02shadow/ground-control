# Long-running input helper. Reads one command per line from stdin.
# Started once by lib/win/index.js and kept alive, so each mouse move costs
# a line of text instead of a new process.

$ErrorActionPreference = 'Continue'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class LaInput {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr h, int index, System.Text.StringBuilder buf, int len, out int needed);
  // The desktop that receives keyboard and mouse input: "Default" normally,
  // "Winlogon" (or no access at all) while Windows is locked or a UAC prompt shows.
  public static string InputDesktop() {
    IntPtr d = OpenInputDesktop(0, false, 0x0001);
    if (d == IntPtr.Zero) return "";
    var sb = new System.Text.StringBuilder(256); int n;
    GetUserObjectInformation(d, 2, sb, 512, out n);
    CloseDesktop(d);
    return sb.ToString();
  }
}
"@

[LaInput]::SetProcessDPIAware() | Out-Null
Add-Type -AssemblyName System.Windows.Forms

function Key-Down([int]$vk) { [LaInput]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero) }
function Key-Up([int]$vk)   { [LaInput]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero) }

# Keys sent while Windows is locked (or a UAC prompt is up) are dropped without
# any error, so check first and say why.
function Input-Blocked {
  $d = [LaInput]::InputDesktop()
  if ($d -eq 'Default') { return $null }
  return 'The laptop is locked or showing a Windows security prompt, so keys and clicks cannot reach it. Unlock it first.'
}

# Commands may end with an id ("combo 17,67 k12"). Those get one reply line,
# "ack <id> ok" or "ack <id> err <message>", so the agent can report failures.
function Ack($id, $err) {
  if (-not $id) { if ($err) { [Console]::Error.WriteLine("error $err") }; return }
  if ($err) { [Console]::Out.WriteLine("ack $id err $err") } else { [Console]::Out.WriteLine("ack $id ok") }
  [Console]::Out.Flush()
}

[Console]::Out.WriteLine("ready")
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $parts = $line.Split(' ')
  $cmd = $parts[0]
  $id = $null
  if (($cmd -eq 'combo' -or $cmd -eq 'text' -or $cmd -eq 'check') -and $parts.Length -ge 3) { $id = $parts[2] }
  if ($cmd -eq 'check' -and $parts.Length -ge 2) { $id = $parts[1] }

  try {
    switch ($cmd) {
      'size' {
        $w = [LaInput]::GetSystemMetrics(0)
        $h = [LaInput]::GetSystemMetrics(1)
        [Console]::Out.WriteLine("size $w $h")
        [Console]::Out.Flush()
      }
      'move'   { [LaInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null }
      'ldown'  { [LaInput]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero) }
      'lup'    { [LaInput]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero) }
      'rdown'  { [LaInput]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero) }
      'rup'    { [LaInput]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero) }
      'wheel'  { [LaInput]::mouse_event(0x0800, 0, 0, [int]$parts[1], [UIntPtr]::Zero) }
      'check' { Ack $id (Input-Blocked) }
      'combo' {
        $blocked = Input-Blocked
        if ($blocked) { Ack $id $blocked } else {
          $vks = @($parts[1].Split(',') | ForEach-Object { [int]$_ })
          foreach ($v in $vks) { Key-Down $v }
          [Array]::Reverse($vks)
          foreach ($v in $vks) { Key-Up $v }
          Ack $id $null
        }
      }
      'text' {
        $blocked = Input-Blocked
        if ($blocked) { Ack $id $blocked } else {
          $raw = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
          $escaped = [regex]::Replace($raw, '([+^%~(){}\[\]])', '{$1}')
          $escaped = $escaped -replace "`r`n", '{ENTER}' -replace "`n", '{ENTER}'
          [System.Windows.Forms.SendKeys]::SendWait($escaped)
          Ack $id $null
        }
      }
      'monitoroff' {
        [LaInput]::SendMessage([IntPtr]0xFFFF, 0x0112, [IntPtr]0xF170, [IntPtr]2) | Out-Null
      }
    }
  } catch {
    if ($id) { Ack $id $_.Exception.Message } else { [Console]::Error.WriteLine("error $cmd $($_.Exception.Message)") }
  }
}
