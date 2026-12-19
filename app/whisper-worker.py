"""Offline, in-memory PCM transcription worker. No audio or text is written to disk."""
import json
import struct
import sys


def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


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
    from faster_whisper import WhisperModel

    model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8",
                         cpu_threads=4, local_files_only=True)
    language = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None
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
        segments, _ = model.transcribe(audio, language=language, beam_size=3,
                                       condition_on_previous_text=False, temperature=0.0)
        text = " ".join(s.text.strip() for s in segments
                        if not (s.no_speech_prob > 0.6 and s.avg_logprob < -0.7)).strip()
        if text:
            emit({"type": "text", "text": text})


if __name__ == "__main__":
    try:
        main()
    except Exception:
        emit({"type": "error"})
        sys.exit(1)
