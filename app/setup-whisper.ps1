# Install the optional shared local runtime and multilingual small model.
$ErrorActionPreference = 'Stop'
$root = if ($env:NOODLE_WHISPER_HOME) { $env:NOODLE_WHISPER_HOME } else { Join-Path $env:LOCALAPPDATA 'Noodle\whisper' }
New-Item -ItemType Directory -Force -Path $root | Out-Null
python -m venv (Join-Path $root 'venv')
if ($LASTEXITCODE) { throw 'Could not create Python environment' }
$python = Join-Path $root 'venv\Scripts\python.exe'
& $python -m pip install --disable-pip-version-check 'faster-whisper==1.2.1'
if ($LASTEXITCODE) { throw 'Could not install Faster Whisper' }
@'
import os
from huggingface_hub import snapshot_download
root = os.environ.get('NOODLE_WHISPER_HOME') or os.path.join(os.environ['LOCALAPPDATA'], 'Noodle', 'whisper')
snapshot_download('Systran/faster-whisper-small', local_dir=os.path.join(root, 'small'),
                  allow_patterns=['config.json', 'model.bin', 'tokenizer.json', 'preprocessor_config.json', 'vocabulary.*'])
'@ | & $python -
if ($LASTEXITCODE) { throw 'Could not download the model' }
Write-Output "Local Whisper installed in $root"
