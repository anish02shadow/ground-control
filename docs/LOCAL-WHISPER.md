# Local Whisper transcription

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
