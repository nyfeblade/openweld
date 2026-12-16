"""Prepare the OpenWeld acoustic kit from a pinned CC0 Virtuosity Drums checkout.
See docs/Kit.md for credit, exact dependencies, and reproduction commands.
"""

import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, sosfiltfilt

REVISION = "9f04cf9a734527edfbb0a4eee1f674e45bbf71bc"
TARGET = Path(__file__).resolve().parents[1] / "src/studio/band/kit/index.js"
SOURCE_HZ = 48000
RATE = 44100


# map: midi note, family, linear gain, max length, velocity layers with
# takes (adjacent dynamic levels for the wave-sampled drum heads).
def rr(velocities, takes):
    return [
        (v, [f"vl{i + 1}_rr{k + 1}" for k in range(takes)])
        for i, v in enumerate(velocities)
    ]


def wave(*groups):
    return [(v, [f"vl{k}" for k in takes]) for v, *takes in groups]


zones = [
    (36, "kick_snon", 0.66, 1.12, rr([0.22, 0.45, 0.68, 0.91], 3)),
    (
        37,
        "snare_crossstick",
        0.77,
        0.82,
        wave((0.24, 3, 4, 5), (0.56, 8, 9, 10), (0.85, 13, 14, 15)),
    ),
    (
        38,
        "snare_center",
        0.83,
        1.2,
        wave(
            (0.14, 4, 5, 6),
            (0.32, 10, 11, 12),
            (0.51, 17, 18, 19),
            (0.7, 23, 24, 25),
            (0.92, 31, 32, 33),
        ),
    ),
    (39, "snare_buzz", 0.6, 1.05, wave((0.27, 3, 4), (0.68, 7, 8))),
    (
        40,
        "snare_offcenter",
        0.69,
        0.94,
        wave((0.13, 5, 6, 7), (0.31, 11, 12, 13), (0.64, 20, 21, 22)),
    ),
    (42, "hh_closed", 0.73, 0.53, rr([0.16, 0.38, 0.6, 0.85], 4)),
    (44, "hh_pedal", 0.32, 0.49, rr([0.23, 0.52, 0.81], 3)),
    (23, "hh_half", 0.26, 0.96, rr([0.28, 0.6, 0.89], 2)),
    (46, "hh_open", 0.6, 1.5, rr([0.3, 0.65], 2)),
    (43, "ltom_center", 0.55, 1.75, wave((0.34, 4, 5), (0.71, 10, 11))),
    (48, "htom_center", 0.58, 1.68, wave((0.34, 4, 5), (0.71, 10, 11))),
    (49, "crash_crash", 0.225, 3.9, rr([0.28, 0.71], 2)),
    (51, "ride_ride", 0.64, 2.65, rr([0.19, 0.47, 0.81], 4)),
    (53, "ride_bell", 0.48, 2.17, rr([0.22, 0.68], 2)),
]


def rms(samples):
    return np.sqrt(np.mean(samples**2))


def mic(source, name, take, position, hz, length):
    group = name.split("_")[0]
    path = source / "Samples" / position / group / f"{position}_{name}_{take}.flac"
    data, freq = sf.read(path, frames=length, always_2d=True)
    if freq != SOURCE_HZ or data.shape[1] not in (1, 2):
        raise ValueError(f"Unexpected microphone format at {path}")
    filtered = sosfilt(
        butter(2, hz, fs=SOURCE_HZ, btype="highpass", output="sos"), data, axis=0
    )
    # Balance mic contributions on the attack. Keep channel offsets and acoustic
    # arrival times intact to retain the player's stereo position in the room.
    reference = rms(filtered[:4800])
    if reference < 1e-7:
        raise ValueError(f"Missing attack in {path}")
    return filtered / reference


def mix(source, name, take, seconds):
    kick = name.startswith("kick")
    snare = name.startswith("snare")
    metal = name.startswith(("ride", "crash", "hh"))
    highpass = 245 if metal else 140 if kick else 74 if snare else 48
    length = int((seconds + 0.06) * SOURCE_HZ)
    tracks = [
        ("oh", 0.51, highpass),
        ("mid", 0.35, highpass),
        ("room", 0.14, max(95, highpass)),
    ]
    if kick or snare:
        tracks = [(p, w * (0.3 if kick else 0.58), hp) for p, w, hp in tracks]
        tracks.append(("kickmic", 0.7, 32) if kick else ("snaremic", 0.42, 67))
    stems = [(mic(source, name, take, p, hz, length), w) for p, w, hz in tracks]
    size = min(len(x) for x, _ in stems)
    data = sum(x[:size] * w for x, w in stems)
    mono = np.mean(data, axis=1, keepdims=True)
    if kick:
        data = mono
    else:
        data = mono + (data - mono) * (0.73 if metal else 0.62)
    threshold = 0.045 * np.max(np.abs(data))
    onset = np.flatnonzero(np.max(np.abs(data), axis=1) > threshold)[0]
    start = max(0, onset - 72)
    data = data[start : start + round(seconds * SOURCE_HZ)]
    data[:24] *= np.linspace(0, 1, 24)[:, None]
    fade = round(len(data) * (0.34 if metal else 0.23))
    data[-fade:] *= (0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fade)))[:, None]
    data = resample_poly(data, 147, 160, axis=0)
    # Remove the highest stick spikes before the differential encoder. On
    # fast hats these can otherwise starve the first few steps of the attack.
    if metal:
        lowpass = butter(4, 17500, btype="lowpass", fs=RATE, output="sos")
        data = sosfiltfilt(lowpass, data, axis=0)
    return 0.90 * data / np.max(np.abs(data))


def encode(samples, encoded, trellis):
    # WAV needs a seekable output so RIFF chunk sizes and fact are finalized.
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "s16le",
            "-ar",
            str(RATE),
            "-ac",
            str(samples.shape[1]),
            "-i",
            "pipe:0",
            "-fflags",
            "+bitexact",
            "-flags:a",
            "+bitexact",
            "-c:a",
            "adpcm_ima_wav",
            "-trellis",
            str(trellis),
            "-block_size",
            "512",
            str(encoded),
        ],
        input=np.rint(samples * 32767).astype("<i2").tobytes(),
        check=True,
    )
    return encoded.read_bytes()


def compress(samples, encoded):
    # Test the decoded attack too. Cymbals in particular can have very short
    # stick transients which a 4-bit differential codec may overshoot or miss.
    best = None
    for trellis, scale in [
        (5, 1.0),
        (3, 1.0),
        (5, 0.94),
        (4, 0.9),
        (5, 0.85),
        (5, 0.79),
    ]:
        payload = encode(samples * scale, encoded, trellis)
        decoded, _ = sf.read(encoded, always_2d=True)
        peak = np.max(np.abs(decoded))
        if peak >= 0.985:
            continue
        size = min(len(decoded), len(samples), 4410)
        source = samples[:size]
        relative_error = rms(decoded[:size] / scale - source) / rms(source)
        score = relative_error + abs(peak - 0.9) * 0.17
        if best is None or score < best[0]:
            best = (score, payload, scale)
        if 0.82 < peak < 0.96 and relative_error < 0.13:
            break
    if best is None:
        raise ValueError("Unable to encode drum hit with enough headroom")
    return base64.b64encode(best[1]).decode("ascii"), best[2]


def prepare(source, target):
    revision = subprocess.check_output(
        ["git", "-C", source, "rev-parse", "HEAD"], text=True
    ).strip()
    if revision != REVISION:
        raise ValueError(f"Check out {REVISION} at {source} first")
    if subprocess.check_output(
        ["git", "-C", source, "status", "--porcelain", "--", "Samples", "LICENSE"]
    ):
        raise ValueError("Source recordings or license changed")
    rows = []
    with tempfile.TemporaryDirectory() as scratch:
        for key, name, gain, seconds, layers in zones:
            for velocity, takes in layers:
                recordings = [mix(source, name, take, seconds) for take in takes]
                levels = np.array([rms(x[:4410]) for x in recordings])
                trims = np.clip((np.median(levels) / levels) ** 0.7, 0.79, 1.25)
                for i, (samples, trim) in enumerate(zip(recordings, trims)):
                    data, scale = compress(samples, Path(scratch) / "hit.wav")
                    rows.append(
                        {
                            "key": key,
                            "velocity": velocity,
                            "rr": i,
                            "gain": round(float(gain * trim / scale), 5),
                            "pan": 0,
                            "cents": 0,
                            "data": data,
                        }
                    )
    lines = [json.dumps(row, separators=(",", ":")) for row in rows]
    js = "// CC0 · Virtuosity Drums · see docs/Kit.md and scripts/prepare-kit.py\n"
    js += "export const kit = [\n  " + ",\n  ".join(lines) + "\n]\n"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(js.encode())
    print(
        len(rows),
        "takes,",
        target.stat().st_size,
        "bytes, SHA-256",
        hashlib.sha256(js.encode()).hexdigest(),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source", type=Path, help="Clean checked-out Virtuosity Drums repository"
    )
    parser.add_argument("--output", type=Path, default=TARGET)
    args = parser.parse_args()
    prepare(args.source, args.output)
