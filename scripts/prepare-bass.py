#!/usr/bin/env python3
"""Prepare a compact CC0 upright bass bank for OpenWeld. See docs/Bass.md."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

import numpy as np
from scipy import signal
import soundfile as sf

REV = "cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d"
SOURCE = f"https://codeload.github.com/sfzinstruments/karoryfer.sneakybass/zip/{REV}"
OUTPUT = Path(__file__).resolve().parents[1] / "src/studio/band/bass/index.js"
NAMES = "c db d eb e f gb g ab a bb b".split()
RATE = 32000
WAV_HASH = "d22288f5eb8949fd5648175dcbf8c5167a5d493179394a05447328356d161448"


def selection():
    # The lower two octaves carry the line. Keep three separate takes there
    # and two per note across the upper register. No sustain loops.
    for key in range(24, 61):
        takes = (2, 4) if key == 45 else (1, 2, 3) if key < 45 else (1, 2)
        for rr, take in enumerate(takes):
            yield key, "pluck", rr, take, 2.74 if key < 45 else 1.71
    # The source "mute" is a short percussive damping sound, not a long
    # muted string. "finger" catches the finger stopping a new note.
    for art, start, step, length in (
        ("mute", 24, 3, .67), ("ghost", 25, 4, .52),
        ("noise", 24, 4, .245), ("release", 25, 4, .26),
    ):
        for key in range(start, 61, step):
            for rr in range(2):
                yield key, art, rr, rr + 1, length


def read_sample(archive, key, art, take):
    source_art = {"noise": "finger", "release": "noise"}.get(art, art)
    name = NAMES[key % 12] + str(key // 12)
    path = f"Samples/{source_art}/sneakybass_{name}_{source_art}_rr{take}.wav"
    return archive.read(f"karoryfer.sneakybass-{REV}/{path}")


def cents_correction(x, key):
    # Fit the first five partials jointly. The strongest partial often isn't
    # the fundamental on the bottom string, and single peaks can be ambiguous.
    part = x[int(.13 * RATE):int(1.08 * RATE)]
    size = 2**18
    spectrum = np.abs(np.fft.rfft(part * np.hanning(len(part)), size))
    offsets = np.arange(-89, 90)
    bins = (440 * size / RATE) * 2 ** ((key - 69 - offsets / 100) / 12)
    fit = np.zeros(len(bins))
    for k in range(1, 6):
        i = (k * bins).astype(int)
        fit += (spectrum[i] + (k * bins - i) * (spectrum[i+1] - spectrum[i])) / np.sqrt(k)
    return int(offsets[np.argmax(fit)])


def shape(raw, art, length):
    x, sr = sf.read(io.BytesIO(raw), always_2d=True)
    x = x.mean(axis=1)
    # Phase-neutral rumble control. The bass goes all the way down to C1.
    cutoff = 23 if art == "pluck" else 48
    hp = signal.butter(2, cutoff, "highpass", fs=sr, output="sos")
    x = signal.sosfiltfilt(hp, x)
    x = signal.resample_poly(x, RATE, sr, window=("kaiser", 9.0))
    # Line up physical attack position but keep the early contact transient.
    hit = np.flatnonzero(np.abs(x) >= .04 * np.max(np.abs(x)))[0]
    start = max(0, hit - round(.007 * RATE))
    x = x[start:start + round(RATE * length)]
    attack = int(.0015 * RATE)
    fade = round(min(.22, .24 * length) * RATE)
    x[:attack] *= .5 - .5 * np.cos(np.linspace(0, np.pi, attack))
    x[-fade:] *= .5 + .5 * np.cos(np.linspace(0, np.pi, fade))
    x *= .9 / np.max(np.abs(x))
    # Blend transient and body levels. Peak-only normalization exaggerates
    # the A and D string resonances, making certain notes dominate the piano.
    def rms(seg):
        return np.sqrt(np.mean(seg**2))
    level = .48 * rms(x[:int(.17*RATE)]) + .52 * rms(x[:RATE])
    target = {"pluck": .18, "mute": .109, "ghost": .134, "noise": .084, "release": .072}[art]
    gain = round(float(np.clip((target / level)**.88, .28, 1.28)), 4)
    return x, gain


def encode(x, dest):
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
        "-i", "pipe:0", "-bitexact", "-c:a", "adpcm_ima_wav", "-block_size", "512", str(dest),
    ], input=x.astype("<f4").tobytes(), check=True)
    return base64.b64encode(dest.read_bytes()).decode("ascii")


def prepare(archive, dest):
    rows = []
    digest = hashlib.sha256()
    for key, art, rr, take, length in selection():
        raw = read_sample(archive, key, art, take)
        digest.update(raw)
        x, gain = shape(raw, art, length)
        cents = cents_correction(x, key) if art == "pluck" else 0
        rows.append(dict(key=key, art=art, velocity=.6, rr=rr, cents=cents, gain=gain,
                         pan=0, data=encode(x, dest)))
    if digest.hexdigest() != WAV_HASH:
        raise ValueError("Unexpected WAV source content for " + REV)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help=f"Local ZIP from {SOURCE}")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(args.archive) as archive:
        rows = prepare(archive, Path(tmp) / "sample.wav")
    out = args.output
    out.parent.mkdir(parents=True, exist_ok=True)
    header = "// Karoryfer Sneakybass • Drogomir Smolken • CC0 1.0. See docs/Bass.md.\n"
    packed = ",\n".join(json.dumps(row, separators=(",", ":")) for row in rows)
    out.write_bytes((header + "export const bass = [\n" + packed + "\n]\n").encode())
    print(out, len(rows), "samples,", out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
