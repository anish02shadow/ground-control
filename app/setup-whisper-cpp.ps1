# Install the optional CPU whisper.cpp binding and verified multilingual Base model.
$ErrorActionPreference = 'Stop'
$root = if ($env:NOODLE_WHISPER_CPP_HOME) { $env:NOODLE_WHISPER_CPP_HOME } else { Join-Path $env:LOCALAPPDATA 'Noodle\whisper-cpp' }
New-Item -ItemType Directory -Force -Path $root | Out-Null
python -m venv (Join-Path $root 'venv')
if ($LASTEXITCODE) { throw 'Could not create Python environment' }
$python = Join-Path $root 'venv\Scripts\python.exe'
& $python -m pip install --disable-pip-version-check --only-binary=:all: 'pywhispercpp==1.5.1'
if ($LASTEXITCODE) { throw 'Could not install pywhispercpp' }
$model = Join-Path $root 'ggml-base.bin'
$expected = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'
if (-not (Test-Path -LiteralPath $model) -or (Get-FileHash -Algorithm SHA256 -LiteralPath $model).Hash.ToLowerInvariant() -ne $expected) {
  $oldProgress = $ProgressPreference
  try {
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin' -OutFile "$model.part"
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath "$model.part").Hash.ToLowerInvariant() -ne $expected) { throw 'Model checksum mismatch' }
    Move-Item -LiteralPath "$model.part" -Destination $model -Force
  } finally { $ProgressPreference = $oldProgress }
}
Write-Output "whisper.cpp Base installed in $root"
