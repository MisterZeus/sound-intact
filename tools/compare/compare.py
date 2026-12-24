#!/usr/bin/env python3
"""Runs open-source lossless encoders over some WAV files, for section 11. Prints JSON for js/others-data.js.

    python3 compare.py name=file.wav [name=file.wav ...]

Each file is squeezed and opened again, and must come back exactly. Ten seconds is enough: speeds are
measured on the clip repeated to last a few minutes, so that starting each program doesn't count for much.
They're from processor time on one thread, the best of three. It needs these on the PATH, or in the variables below:
flac, wavpack and wvunpack, alacconvert (macosforge/alac), mac (Monkey's Audio), ffmpeg (for TTA).
"""

import hashlib
import json
import math
import os
import resource
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

E = os.environ.get
FLAC, WV, WVUN, ALAC, MAC = E("FLAC", "flac"), E("WAVPACK", "wavpack"), E("WVUNPACK", "wvunpack"), E("ALAC", "alacconvert"), E("MAC", "mac")
FF = ["ffmpeg", "-v", "error", "-y", "-threads", "1"]

# format, setting, ending, how to make it, how to open it
WAYS = [("FLAC", f"-{n}", "flac", [FLAC, "-s", "-f", "-j1", f"-{n}", "--no-padding", "-o", "{out}", "{wav}"], [FLAC, "-s", "-f", "-d", "-o", "{back}", "{out}"]) for n in (0, 2, 5, 8)]
WAYS += [("WavPack", name, "wv", [WV, "-q", "-y", "--threads=1", *flags, "{wav}", "-o", "{out}"], [WVUN, "-q", "-y", "--threads=1", "{out}", "-o", "{back}"])
         for name, flags in (("fast", ["-f"]), ("normal", []), ("high", ["-h"]), ("very high", ["-hh"]))]
WAYS += [("ALAC", "only one", "caf", [ALAC, "{wav}", "{out}"], [ALAC, "{out}", "{back}"])]
WAYS += [("TTA", "only one", "tta", [*FF, "-i", "{wav}", "-c:a", "tta", "{out}"], [*FF, "-i", "{out}", "-c:a", "{pcm}", "{back}"])]
WAYS += [("Monkey's Audio", name, "ape", [MAC, "{wav}", "{out}", f"-c{n}"], [MAC, "{out}", "{back}", "-d"])
         for name, n in (("fast", 1000), ("normal", 2000), ("high", 3000), ("extra high", 4000), ("insane", 5000))]


def timed(command):
    best = 1e9
    for _ in range(3):
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        best = min(best, after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime)
    return best


def samples(path, bits):
    return hashlib.md5(subprocess.run([*FF, "-i", str(path), "-f", f"s{bits}le", "-"], check=True, capture_output=True).stdout).hexdigest()


LAST = 100  # seconds to repeat each clip for, when timing
results = {}
for name, path in (a.split("=", 1) for a in sys.argv[1:]):
    with wave.open(path) as w:
        bits, seconds, raw = w.getsampwidth() * 8, w.getnframes() / w.getframerate(), w.getnframes() * w.getnchannels() * w.getsampwidth()
        shape, data, times = w.getparams(), w.readframes(w.getnframes()), math.ceil(LAST / seconds)
    wanted, rows = samples(path, bits), []
    with tempfile.TemporaryDirectory() as folder:
        long = Path(folder, "long.wav")
        with wave.open(str(long), "wb") as w:
            w.setparams(shape)
            w.writeframes(data * times)
        for form, setting, ending, make, unmake in WAYS:
            out, back = Path(folder, f"x.{ending}"), Path(folder, "back.wav")
            fill = lambda c, wav: [p.format(wav=wav, out=out, back=back, pcm=f"pcm_s{bits}le") for p in c]
            made, opened = timed(fill(make, long)), timed(fill(unmake, long))
            for command in (make, unmake):
                subprocess.run(fill(command, path), check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            assert samples(back, bits) == wanted, f"{form} {setting} changed {name}"
            rows.append([form, setting, round(out.stat().st_size / raw, 4), round(seconds * times / made), round(seconds * times / opened)])
            print(name, *rows[-1], file=sys.stderr)
    results[name] = {"seconds": round(seconds, 1), "raw": raw, "bits": bits, "rows": rows}
print(json.dumps(results))
