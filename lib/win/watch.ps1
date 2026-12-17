# Teach by watching: compiles lib/win/watch.cs once (cached DLL in the temp
# folder, keyed by its hash) and runs the recorder until "stop" on stdin.
# Started by lib/watch.js; prints one JSON event per line.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$src = Join-Path $PSScriptRoot 'watch.cs'
$hash = (Get-FileHash $src -Algorithm SHA1).Hash.Substring(0, 12)
$dll = Join-Path $env:TEMP "laptop-agent-watch-$hash.dll"
if (-not (Test-Path $dll)) {
  $refs = @(
    [System.Windows.Automation.AutomationElement].Assembly.Location,
    [System.Windows.Automation.ControlType].Assembly.Location,
    [System.Windows.Point].Assembly.Location
  )
  Add-Type -Path $src -OutputAssembly $dll -OutputType Library -ReferencedAssemblies $refs
}
Add-Type -Path $dll
[LaptopAgent.Watch]::Run()
