# whisper.cpp Base

The optional **whisper.cpp Base** engine uses the multilingual GGML Base model
through the native pywhispercpp binding. The model is kept loaded while listening.
It runs on the CPU with two inference threads. Microphone audio is segmented
locally and passed to the worker in memory.

## Try it

In Ground Control, open Settings and select **whisper.cpp Base**, choose a
microphone, then start listening. In Noodle, open the dashboard and select
**whisper.cpp Base** under Transcription engine. Stop the other listener when
testing to avoid duplicate commands.

## Install

On Windows, run `powershell -ExecutionPolicy Bypass -File app/setup-whisper-cpp.ps1`
from the Ground Control repository. Python must be on PATH and have a compatible
binary wheel for pywhispercpp. The script installs into
`%LOCALAPPDATA%\Noodle\whisper-cpp` and verifies the model SHA-256.
Set `NOODLE_WHISPER_CPP_HOME` to use a different location.

The model is about 142 MiB on disk. Memory use varies with the runtime and
workload. The local worker does not save recordings or transcripts. The current
command pipeline uses English. GPU acceleration is not enabled in this build.

Sources

- [GGML model files](https://huggingface.co/ggerganov/whisper.cpp)
- [pywhispercpp](https://github.com/absadiki/pywhispercpp)
- [whisper.cpp](https://github.com/ggml-org/whisper.cpp)
