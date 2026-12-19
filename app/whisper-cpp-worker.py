"""Persistent native whisper.cpp worker. Audio and transcripts stay in memory."""
import json
import os
import struct
import sys

# Keep the protocol separate from any native library output.
protocol = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", buffering=1)
os.dup2(sys.stderr.fileno(), sys.stdout.fileno())


def emit(value):
    print(json.dumps(value, ensure_ascii=True), file=protocol, flush=True)


def read_exact(stream, count):
    data = bytearray()
    while len(data) < count:
        part = stream.read(count - len(data))
        if not part:
            return None
        data.extend(part)
    return data


def main():
    import numpy as np
    from pywhispercpp.model import Model

    language = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else "auto"
    model = Model(sys.argv[1], context_params={"use_gpu": False},
                  redirect_whispercpp_logs_to=None, n_threads=2, language=language,
                  print_progress=False, print_realtime=False, print_timestamps=False,
                  print_special=False, no_context=True, temperature=0.0)
    emit({"type": "ready"})
    stream = sys.stdin.buffer
    while True:
        header = read_exact(stream, 4)
        if header is None:
            break
        size, = struct.unpack("<I", header)
        if size < 2 or size > 384000 or size % 2:
            break
        pcm = read_exact(stream, size)
        if pcm is None:
            break
        audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        segments = model.transcribe(audio)
        text = " ".join(s.text.strip() for s in segments if s.text.strip()).strip()
        if text:
            emit({"type": "text", "text": text})


if __name__ == "__main__":
    try:
        main()
    except Exception:
        emit({"type": "error"})
        sys.exit(1)
