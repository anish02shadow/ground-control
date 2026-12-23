# Local speech: Parakeet and Whisper

**Parakeet is the one to pick for English.** Press **Download** under **Speech engine** (672 MB, no Python needed), then choose it there.
Pick Whisper for Hindi or other languages. Both run on the processor and keep sound and words on the PC. Noodle uses the same files.

Measured on 23 December 2026 with 600 clips: 50 things people say to Ground Control and Noodle, in six computer-made voices, half of them
with noise added. "Right command" means Ground Control did the same as with the typed words. Two processor threads on a cloud computer.

| Engine | Right command | With noise | Wrong command | Words wrong | Time for a phrase | Memory |
| --- | --- | --- | --- | --- | --- | --- |
| **Parakeet Unified 0.6B** (this one) | **73%** | **70%** | 12% | 16% | 0.21 s | 0.9 GB |
| Parakeet 0.6B v3 (Skyfall's) | 68% | 65% | 14% | 18% | 0.15 s | 0.9 GB |
| Parakeet 0.6B v2 | 64% | 60% | 13% | 21% | 0.24 s | 0.9 GB |
| Moonshine Base | 58% | 50% | 12% | 27% | 0.06 s | 0.4 GB |
| Whisper Small (Local Whisper) | 58% | 51% | 15% | 30% | 0.64 s | 0.9 GB |
| Whisper Base (whisper.cpp Base) | 55% | 43% | 16% | 32% | 0.18 s | 0.4 GB |

Computer-made voices are harder to understand than people, so compare the rows and don't read them as what you will get. All ran in
sherpa-onnx with smaller 8-bit models; Ground Control runs Whisper in faster-whisper and whisper.cpp, which can differ a little. No
real voice or accent was tested.

## Local Whisper

Ground Control and Noodle can both use the same local Faster Whisper installation.
The default speech engines remain available for comparison. Ground Control uses
browser speech by default, and so does Noodle.

## Try Ground Control

1. Run `npm start` in the Ground Control folder.
2. Open Settings using the gear and select **Local Whisper** under Speech engine.
3. Choose the Whisper microphone and click **Start listening**. Speak and pause
   briefly to see the transcript. The existing command matcher handles commands.
4. Stop listening and select **Browser speech** to compare.

## Try Noodle

1. Run `npm start -- --dashboard` in the Noodle folder, or click the running
   Noodle to open its dashboard.
2. Select **Local Whisper** under Transcription engine and choose an input device.
3. Speak, then pause. The dashboard shows the last transcript. Say
   “Noodle, come here” to try an addressed command.
4. Select **Windows speech** to compare. Stop the other app's listener while
   testing commands to avoid duplicate actions.

## Installation and privacy

On Windows with Python on PATH, run `powershell -ExecutionPolicy Bypass -File
app/setup-whisper.ps1` from the Ground Control folder. Installation downloads
Python dependencies and the multilingual small model into
`%LOCALAPPDATA%\Noodle\whisper`. Set `NOODLE_WHISPER_HOME` to use another
location. Both apps use this installation. Node.js and the existing Windows
microphone helper are also required.

The listener runs the model on the CPU, with English selected. It submits speech
after roughly 0.7 seconds of silence or at a 12-second limit. Audio and Whisper
transcripts stay in memory. Whisper-originated Ground Control commands are
excluded from its command log. The transcript is visible in the current UI.
Recognition quality and speed depend on the microphone, speaker and CPU.
