"""Prepare the offline CC0 VCSL tenor in OpenWeld.

Usage: python3 scripts/prepare-solo.py path/to/cache
Dependencies: numpy, scipy, ffmpeg, curl. The cache contains unmodified
source recordings. No Python, network, or external codec is needed to play.
"""
import base64
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt


REVISION = "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"
TREE = f"https://api.github.com/repos/sgossner/VCSL/git/trees/{REVISION}?recursive=1"
FOLDER = "Aerophones/Reed Aerophones/Tenor Saxophone/"
DEST = Path(__file__).resolve().parents[1] / "src/studio/band/solo/index.js"
RATE = 48000


def fetch(url, path):
    if not path.is_file():
        temp = path.with_suffix(path.suffix + ".tmp")
        subprocess.run(["curl", "--retry", "3", "-fLsS", url, "-o", temp], check=True)
        temp.replace(path)
    return path


def source(record):
    name = record["path"]
    url = f"https://raw.githubusercontent.com/sgossner/VCSL/{REVISION}/{quote(name)}"
    path = fetch(url, cache / "raw" / Path(name).name)
    blob = path.read_bytes()
    if hashlib.sha1(f"blob {len(blob)}\0".encode() + blob).hexdigest() != record["sha"]:
        raise ValueError(f"Unexpected recording. Remove {path} and rerun")
    return path


def frames(seconds):
    return round(seconds * RATE)


def direct(x):
    # Some channels approach opposite polarity on upper notes. Align the
    # pair on the initial tone before using it as a mono spot microphone.
    left, right = x.T / 2**31
    delta = max(range(-26, 27), key=lambda i: np.mean(
        left[32:19232] * right[32+i:19232+i]))
    y = .54 * left + .46 * np.roll(right, -delta)
    y[:32] *= np.linspace(0, 1, 32)
    y[-32:] *= np.linspace(1, 0, 32)
    return sosfilt(butter(2, 52, btype="highpass", output="sos", fs=RATE), y)


def envelope(y):
    return np.sqrt(np.mean(y[:len(y)//480*480].reshape(-1, 480)**2, axis=1))


def loop_marks(y, key):
    # Match waveform and gain across a 42 ms overlap. The incoming head
    # is allowed to slide by two local periods either side of 0.68 s.
    period = round(RATE / (440 * 2**((key - 69)/12)))
    n = frames(.042)
    lead = frames(.68)
    edge = len(y) - n
    start = min(range(lead-2*period, lead+2*period),
                key=lambda i: np.mean((y[i:i+n]-y[edge:edge+n])**2))
    return dict(loop=start, edge=edge, blend=n)


def trim(y, art, velocity):
    # A note that sits squarely in the room's bass resonance can have
    # plenty of RMS but almost no presence over the piano. Partly correct
    # the strike's A-weighted level while retaining differences in tone.
    a = y[:frames(.11 if art == "short" else .37)]
    spectrum = abs(np.fft.rfft(a * np.hanning(len(a))))**2
    f2 = np.fft.rfftfreq(len(a), 1/RATE)**2
    weight = (1.2589 * 12194**2 * f2**2 / (f2 + 20.6**2)
              / np.sqrt((f2 + 107.7**2)*(f2 + 737.9**2)) / (f2 + 12194**2))
    db = 10 * np.log10(np.mean(a*a) * np.sum(spectrum*weight**2) / np.sum(spectrum))
    target = (-19.6 if art == "short" else -21.7) + 2*(velocity-.62)
    return float(10**(np.clip((target-db)*.64, -3.6, 3)/20))


def encode(y):
    # Keep quiet takes above the quantization floor. Playback gain restores
    # the level target from an RMS measurement, independent of peak level.
    pcm = (y * 30800 / np.max(np.abs(y))).round().astype("<i2").tobytes()
    args = ["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1",
            "-i", "-", "-map_metadata", "-1", "-bitexact", "-c:a", "adpcm_ima_wav",
            "-block_size", "512", "-f", "wav", "-"]
    data = bytearray(subprocess.check_output(args, input=pcm))
    # A WAV streamed over stdout has unknown length sentinels.
    idx = data.index(b"data")
    data[4:8] = (len(data)-8).to_bytes(4,"little")
    data[idx+4:idx+8] = (len(data)-idx-8).to_bytes(4,"little")
    return base64.b64encode(data).decode()


def prepare(record):
    path = source(record)
    _, style, _, note, layer, *_ = path.stem.split("_")
    key = "C C# D D# E F F# G G# A A# B".split().index(note[:-1]) + 12*(int(note[-1])+2)
    rate, pcm = wavfile.read(path)
    if rate != RATE or pcm.shape[1] != 2 or pcm.dtype != np.int32:
        raise ValueError(f"Unexpected source format for {path}")
    x = direct(pcm)
    env = envelope(x)
    threshold = np.percentile(env, 96)
    start = max(0, np.flatnonzero(env > threshold*.12)[0].item()*480 - frames(.009))
    art = {"NV":"hold", "Vib":"vibrato", "Staccato":"short"}[style]
    velocity = {"hold": {"2":.51, "3":.86}, "short": {"1":.46, "2":.78}}
    dyn = velocity[art][layer[-1]] if art != "vibrato" else .63
    fields = dict(key=key, art=art, velocity=dyn)
    if art == "short":
        y = x[start:start+frames(.46)]
        target = np.percentile(envelope(y), 88)
    else:
        # Preserve the source's own tone-off and room decay after the loop.
        off = np.flatnonzero(env > threshold*.32)[-1].item()*480
        y = x[start:min(start+frames(3.55), off-frames(.25))]
        if len(y)<frames(1.4):
            raise ValueError(f"Short sustain {path}")
        fields.update(loop_marks(y, key))
        target = np.median(envelope(y)[6:105])
        tail = x[off-frames(.13):off+frames(.27)]
        tail_level = np.median(envelope(tail)[:7])
        fields.update(release=len(y), decay=round(float(np.clip(target/max(tail_level,1e-7),.6,1.65)),4))
        y = np.r_[y,tail]
    level = .12 if art != "short" else .145
    level *= trim(y * (level/target), art, dyn)
    fields.update(frames=len(y),gain=round(float(level*np.max(np.abs(y))/(target*30800/32768)),6))
    fields["data"] = encode(y)
    return fields


if __name__ == "__main__":
    cache = Path(sys.argv[1])
    (cache / "raw").mkdir(exist_ok=True, parents=True)
    tree = json.loads(fetch(TREE, cache / "tree.json").read_bytes())
    if tree["sha"] != REVISION:
        raise ValueError("Sample tree revision does not match")
    records = [r for r in tree["tree"] if r["path"].startswith(FOLDER) and r["path"].endswith(".wav")]
    if len(records) != 105:
        raise ValueError("Incomplete tenor sample set")
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        samples = sorted(pool.map(prepare, records), key=lambda s:(s["art"],s["key"],s["velocity"]))
    DEST.parent.mkdir(exist_ok=True, parents=True)
    text = "// VCSL tenor saxophone (CC0). See docs/Solo.md and scripts/prepare-solo.py.\n"
    text += "export const solo = [\n" + ",\n".join(json.dumps(s,separators=(",",":")) for s in samples) + "\n]\n"
    DEST.write_text(text)
    print(f"Wrote {len(samples)} takes in {len(text):,} bytes")
