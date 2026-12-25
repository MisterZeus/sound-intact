#!/usr/bin/env python3
"""Checks the page in a real browser. See README.md for how to run it.

    python3 tests/check.py             every check
    python3 tests/check.py links holes only checks with these words in their name

Any error in the console fails the check that caused it. Other sites are
blocked, so running this never adds to the visitor count.
"""

import functools
import http.server
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import traceback
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SECTIONS = ("raw", "guess", "measure", "codes", "blocks", "stereo", "file", "damage", "limits", "zip", "others", "opus", "playground")
VOICE = ROOT / "sounds" / "voice.flac"
CHECKS = []


def check(f):
    CHECKS.append(f)
    return f


class Browser:
    def __init__(self, chrome, base):
        self.chrome, self.base, self.errors, self.contexts = chrome, base, [], []

    def open(self, where="", width=390, height=800, **options):
        context = self.chrome.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, **options)
        context.route(lambda url: not url.startswith((self.base, "data:", "blob:")), lambda route: route.abort())
        self.contexts.append(context)
        page = context.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.heard)
        page.goto(self.base + where, wait_until="domcontentloaded")
        page.wait_for_timeout(600)
        return page

    def heard(self, message):
        address = message.location.get("url", "")
        ours = not address.startswith("http") or address.startswith(self.base)
        if message.type in ("error", "warning") and ours:
            self.errors.append(message.text)


# --- helpers -------------------------------------------------------------------

def visit(page, section):
    page.eval_on_selector(f"#{section} .stage", "e => e.scrollIntoView()")
    if section == "others":  # nothing to get ready
        return page.wait_for_timeout(300)
    page.wait_for_function("""s => { const d = [...document.querySelectorAll(`#${s} dd`)];
      const note = document.querySelector(`#${s} .note`);
      return d.length && d.every(e => e.textContent) && !note?.textContent.startsWith('Getting'); }""", arg=section, timeout=20000)
    page.wait_for_timeout(150)


def set_range(page, section, key, value):
    page.eval_on_selector(f"#{section} input[id^=ctl-{key}-]",
                          "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(value))
    page.wait_for_timeout(300)  # the slider rests first, then a worker does the squeezing
    page.wait_for_function("s => !document.querySelector(`#${s} .stage.busy`)", arg=section, timeout=30000)
    page.wait_for_timeout(300)


def out(page, section, name):
    return page.text_content(f"#{section} [data-out={name}]")


def first_number(text):
    return float("".join(c for c in text.split()[0] if c.isdigit() or c == "."))


def drawn(page, selector):
    return page.eval_on_selector(selector, "c => c.toDataURL()")


def flac(page, script):
    """Run a script with the page's own FLAC, `F`, and its music, `music`, as { rate, bits, channels }."""
    return page.evaluate("""async script => {
      const F = await import('./js/flac.js'), s = await import('./js/sounds.js');
      const { rate, bits, samples, sides } = await s.getSound('music'), music = { rate, bits, channels: sides }, one = { rate, bits, channels: [samples] };
      const same = (a, b) => a.channels.length === b.channels.length && a.channels.every((c, i) => c.length === b.channels[i].length && c.every((v, j) => v === b.channels[i][j]));
      return new (async () => {}).constructor('F', 's', 'music', 'one', 'same', script)(F, s, music, one, same);
    }""", script)


# --- FLAC itself ----------------------------------------------------------------

@check
def everything_comes_back(b):
    """Awkward sounds, all through the encoder and back, sample for sample."""
    page = b.open(bypass_csp=True)
    bad = flac(page, """const n = 20011, next = s.random(1), make = f => Int32Array.from({ length: n }, (_, i) => Math.round(f(i)));
      const noise = make(() => (next() * 2 - 1) * 32767), wave = make(i => 9000 * Math.sin(i / 30) + next() * 90), square = make(i => (i % 50 < 25 ? 32767 : -32768));
      const kinds = { music, one, noise: { rate: 44100, bits: 16, channels: [noise] }, silence: { rate: 48000, bits: 16, channels: [make(() => 0)] },
        flat: { rate: 8000, bits: 16, channels: [make(() => -32768)] }, opposite: { rate: 44100, bits: 16, channels: [square, square.map(v => -1 - v)] },
        alike: { rate: 37123, bits: 16, channels: [wave, wave.map(v => v + 1)] }, deep: { rate: 96000, bits: 24, channels: [make(i => 8388607 * Math.sin(i / 9)), make(() => (next() * 2 - 1) * 8388607)] },
        padded: { rate: 44100, bits: 24, channels: [wave.map(v => v * 256)] }, short: { rate: 44100, bits: 16, channels: [wave.slice(0, 3)] } };
      const bad = [];
      for (const [name, sound] of Object.entries(kinds)) for (const o of [{}, { simple: true }, { exactly: 32 }, { block: 1000 }, { nought: true, splits: 0 }, { apart: true, weights: 3 }]) {
        const back = F.decode(F.encode(sound, o).file);
        if (!same(sound, back) || !back.intact || back.rate !== sound.rate || back.bits !== sound.bits) bad.push(name + JSON.stringify(o));
      }
      return bad;""")
    assert not bad, bad


@check
def other_decoders_agree(b):
    """FFmpeg must read our files, and get the same samples."""
    if not shutil.which("ffmpeg"):
        return print("      (no ffmpeg here, so other_decoders_agree did nothing)")
    page = b.open(bypass_csp=True)
    for options in ("{}", "{ exactly: 32 }", "{ simple: true, block: 1000 }"):
        file, pcm = flac(page, f"""const file = F.encode(music, {options}).file, [l, r] = music.channels, pcm = new Int16Array(l.length * 2);
          l.forEach((v, i) => {{ pcm[i * 2] = v; pcm[i * 2 + 1] = r[i]; }});
          return [Array.from(file), Array.from(new Uint8Array(pcm.buffer))];""")
        done = subprocess.run(["ffmpeg", "-v", "warning", "-xerror", "-i", "-", "-f", "s16le", "-"], input=bytes(file), capture_output=True)
        assert not done.returncode and not done.stderr, done.stderr.decode()
        assert done.stdout == bytes(pcm), f"FFmpeg gets something else with {options}"


@check
def sizes_add_up(b):
    """Each block's own count of its bits must match what was written."""
    page = b.open(bypass_csp=True)
    off = flac(page, """return Math.max(...F.encode(music).frames.map(f => Math.abs(f.size * 8 - f.blocks[0].bits - f.blocks[1].bits - 8 * 8)));""")
    assert off <= 24, f"a frame is {off} bits away from its count"


@check
def damage_is_noticed(b):
    page = b.open(bypass_csp=True)
    missed = flac(page, """const file = F.encode(one).file, next = s.random(2);
      let missed = 0;
      for (let t = 0; t < 12; t++) { const bad = file.slice(); bad[60 + Math.floor(next() * (bad.length - 60))] ^= 1 << (t % 8);
        try { F.decode(bad); missed++; } catch { /* noticed */ } }
      return missed;""")
    assert not missed, f"{missed} of 12 flipped bits went unnoticed"


# --- what the text says -----------------------------------------------------------

@check
def text_matches_the_numbers(b):
    page = b.open(bypass_csp=True)
    got = flac(page, """const share = o => F.encode(one, o).file.length / one.channels[0].length / 2, x = one.channels[0], k = Math.floor(0.8533 * x.length / 4096);
      const bars = F.madeToMeasure(x.subarray(k * 4096, k * 4096 + 4096), 16, 32).map(w => w.bits / 4096);
      const size = w => { const m = F.mistakes(x, w); return m.reduce((a, v) => a + Math.abs(v), 0) / m.length; };
      const best = F.encode(one).frames.map(f => { const b = f.blocks[0], c = F.costs(b.wrong, b.order, f.n, 14); return c.indexOf(Math.min(...c)); });
      return { best: share({}), simple: share({ simple: true }), made: share({ exactly: 8 }), bars, sizes: F.SIMPLE.map(size), ks: best,
        folded: [0, -1, 1, -2, 2].map(F.fold), back: [0, 1, 2, 3, 4].map(F.unfold), precision: F.madeToMeasure(x.subarray(0, 4096), 16, 3)[2].precision };""")
    assert 0.5 < got["best"] < 0.667, f"FLAC should take half to two thirds: {got['best']:.0%}"
    assert got["best"] < min(got["simple"], got["made"]), "the best of each should be smallest"
    bars = got["bars"]
    assert bars[0] - bars[7] > 4 * abs(bars[7] - min(bars)), f"the bars should drop quickly, then level off: {bars}"
    assert bars[-1] > min(bars), "looking back too far should cost more"
    assert got["sizes"].index(min(got["sizes"])) == 2, f"a straight line should suit the music best: {got['sizes']}"
    assert max(got["ks"]) - min(got["ks"]) >= 4, "the best k should jump about"
    assert got["folded"] == [0, 1, 2, 3, 4] and got["back"] == [0, -1, 1, -2, 2] and got["precision"] == 12


@check
def block_lengths_as_the_text_says(b):
    """Section 5: the best length is in the middle, and shorter for the voice than for the music."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const voice = await s.getSound('voice'), lengths = [512, 1024, 2048, 4096, 8192, 16384];
      const sizes = x => lengths.map(block => F.encode({ rate: x.rate, bits: 16, channels: [x.samples ?? x.channels[0]] }, { block }).file.length);
      return [sizes(one), sizes(voice)];""")
    best = [x.index(min(x)) for x in got]
    assert 0 < best[1] < best[0] < 5, got


@check
def stereo_as_the_text_says(b):
    """Section 6: sharing helps when the sides are alike, hardly at all when they aren't, and the voice's second side is nearly free."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const close = await s.getSound('close'), voice = await s.getSound('voice'), out = {};
      for (const [name, x] of Object.entries({ close: close.sides, wide: music.channels, voice: [voice.samples, voice.samples] })) {
        const { frames, file } = F.encode({ rate: 44100, bits: 16, channels: x });
        const apart = frames.reduce((a, f) => a + f.costs.left + f.costs.right, 0) / 8;
        out[name] = [1 - file.length / apart, frames.filter(f => f.layout === 1).length / frames.length];
      }
      const hum = x => { let e = 0; for (let i = 0; i < 2000; i++) e += Math.abs(x[i]); return e; }, [l, r] = close.sides;
      return { ...out, drum: hum(l.map((v, i) => v - r[i])) / hum(l) };""")
    assert got["close"][0] > 0.08 and got["wide"][0] < 0.02 and got["wide"][1] > 0.2, got
    assert abs(got["voice"][0] - 0.5) < 0.01 and got["drum"] < 0.15, got


@check
def rescue_only_loses_what_was_hit(b):
    """Section 8: every damaged block is noticed, and every other one is perfect. Ignoring it gives small errors and big ones."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const { flipBits } = await import('./js/damage-section.js'), { file, frames } = F.encode(one), x = one.channels[0], worst = [];
      for (let turn = 0; turn < 12; turn++) {
        const bad = flipBits(file, 6, turn), hit = new Set();
        bad.forEach((v, i) => { if (v !== file[i]) hit.add(frames.findIndex(f => f.from + f.size > i)); });
        for (const careless of [false, true]) {
          const { channels: [y], lost } = F.rescue(bad, 4096, careless);
          if (lost.join() !== [...hit].sort((a, b) => a - b).join()) return `turn ${turn}: hit ${[...hit]}, noticed ${lost}`;
          for (let i = 0; i < x.length; i++) if (!hit.has(Math.floor(i / 4096)) && x[i] !== y[i]) return `turn ${turn}: sample ${i} changed`;
          if (careless) for (const k of lost) { let e = 0; for (let i = k * 4096; i < Math.min(x.length, k * 4096 + 4096); i++) e = Math.max(e, Math.abs(x[i] - y[i])); worst.push(e); }
        }
      }
      return worst;""")
    assert isinstance(got, list), got
    assert min(got) < 5 and max(got) > 15000, f"errors from {min(got)} to {max(got)}"


@check
def every_byte_is_explained(b):
    page = b.open(bypass_csp=True)
    got = flac(page, """const { partOfBytes } = await import('./js/file-section.js'), bad = [];
      const { file, frames } = F.encode(one);
      frames.forEach((f, k) => { const p = partOfBytes(f), label = f.marks[0][1] / 8;
        if (p.length !== f.size || f.marks.at(-1)[1] !== f.size * 8 || p.at(-1) !== 'check' || p[label] !== 'kind') bad.push(k);
        if (F.crc8(file, f.from, f.from + label - 1) !== file[f.from + label - 1]) bad.push('label ' + k); });
      return bad;""")
    assert not got, got


@check
def limits_as_the_text_says(b):
    """Section 9: from almost nothing to slightly over the original, and what 24 bits cost."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const { KINDS } = await import('./js/limits-section.js'), out = {};
      for (const k of KINDS) { const x = await s.getSound(k), m = F.encode({ rate: x.rate, bits: x.bits, channels: [x.samples] });
        out[k] = [m.file.length * 8 / x.samples.length, m.file.length * 8 / x.samples.length / x.bits, m.frames[9].blocks[0].spare, m.frames[9].blocks[0].type]; }
      return out;""")
    share = {k: v[1] for k, v in got.items()}
    assert share["silence"] < 0.01 and got["silence"][3] == "constant", got
    assert 1 < share["noise"] < 1.01 and got["noise"][3] == "whole", got
    assert share["loud"] > share["music"] + 0.08, got
    assert abs(got["orchestra"][0] - got["orchestra16"][0] - 8) < 0.4 and abs(got["orchestra16"][0] - 8) < 0.5, got
    second = {k: got[k][0] * rate for k, rate in (("piano", 96000), ("orchestra", 48000))}
    assert got["piano"][1] < got["orchestra"][1] and second["piano"] > 1.3 * second["orchestra"], (got, second)
    assert got["padded"][2] == 8 and abs(got["padded"][0] - got["orchestra16"][0]) < 0.05 and got["orchestra"][2] == 0, got


@check
def zip_as_the_text_says(b):
    page = b.open(bypass_csp=True)
    got = flac(page, """const out = {}, zip = async bytes => (await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).byteLength;
      for (const k of ['music', 'voice', 'orchestra', 'beeps']) { const x = await s.getSound(k), size = x.bits / 8, raw = new Uint8Array(x.samples.length * size);
        x.samples.forEach((v, i) => { for (let b = 0; b < size; b++) raw[i * size + b] = v >> (8 * b); });
        const file = F.encode({ rate: x.rate, bits: x.bits, channels: [x.samples] }).file;
        out[k] = [await zip(raw), file.length, await zip(file)]; }
      const { repeats } = await import('./js/zip-section.js'), text = new TextEncoder().encode('abcdefgh--abcdefgh..xy');
      out.repeats = repeats(text, 10, 10).map(Number).join('');
      return out;""")
    assert got.pop("repeats") == "1111111100"
    for k, (zipped, made, again) in got.items():
        if k == "beeps":
            assert zipped < made / 3, got
        else:
            assert made < zipped * 0.8 and again > made * 0.98, got


@check
def others_as_the_text_says(b):
    page = b.open(bypass_csp=True)
    data = flac(page, "return (await import('./js/others-data.js')).MEASURED;")
    for name, d in data.items():
        rows = {(f, s): v for f, s, *v in d["rows"]}
        monkeys = [v for (f, _), v in rows.items() if f == "Monkey's Audio"]
        smallest = {f: min(v[0] for k, v in rows.items() if k[0] == f) for f, _ in rows}
        assert (smallest["WavPack"] < smallest["FLAC"]) == name.startswith("orchestra"), smallest
        flacs = [v for (f, _), v in rows.items() if f == "FLAC"]
        assert min(rows.values(), key=lambda v: v[0]) in monkeys, name
        assert min(v[2] for v in flacs) > max(v[2] for k, v in rows.items() if k[0] != "FLAC"), "FLAC should open fastest"
        assert max(v[2] for v in flacs) < 1.2 * min(v[2] for v in flacs), "FLAC should open at much the same speed at every level"
        assert max(v[1] for v in flacs) > 3 * min(v[1] for v in flacs)
        assert all(0.7 < v[1] / v[2] < 1.4 for v in monkeys), "Monkey's Audio should open as slowly as it makes"


@check
def opus_as_the_text_says(b):
    """Section 12: Opus is far smaller, changes nearly every sample, and gets worse with copying."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const x = await s.getSound('orchestra'), out = [];
      for (const r of [32, 64, 128]) for (const t of ['', '-tenth']) {
        const buffer = await (await fetch(`sounds/opus-${r}${t}.opus`)).arrayBuffer(), size = buffer.byteLength;
        const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(buffer), y = audio.getChannelData(0), side = x.sides[0];
        let a = 0, e = 0, changed = 0;
        side.forEach((v, i) => { const d = y[i] * 2 ** 23 - v; a += v * v; e += d * d; changed += Math.round(y[i] * 2 ** 23) !== v; });
        out.push([size, 10 * Math.log10(a / e), changed / side.length]);
      }
      return out;""")
    assert all(size < 130000 and near > 5 and changed > 0.99 for size, near, changed in got), got
    assert all(got[i][1] > got[i + 1][1] + 2 for i in (0, 2, 4)), f"copies should be worse: {got}"


@check
def best_setting_is_the_best(b):
    """Section 4: what it calls the best must be the best of all, for 24-bit sounds too."""
    page = b.open(bypass_csp=True)
    visit(page, "codes")
    for sound in ("music", "orchestra"):
        page.select_option("#codes select[id^=ctl-sound-]", sound)
        page.wait_for_timeout(3500)
        set_range(page, "codes", "at", 0.62)  # well inside a block, as the slider's steps are rounder than the page's own moment
        at = float(page.input_value("#codes input[id^=ctl-at-]"))
        best = flac(page, """const x = await s.getSound('%s'), k = Math.floor(Math.round(%f * (x.samples.length - 1)) / 4096);
          const f = F.encode({ rate: x.rate, bits: x.bits, channels: [x.samples.slice(k * 4096, k * 4096 + 4096)] }).frames[0], b = f.blocks[0], c = F.costs(b.wrong, b.order, f.n, 30);
          return c.indexOf(Math.min(...c));""" % (sound, at))
        assert out(page, "codes", "best").startswith(f"{best},"), f"{sound}: {best}, not {out(page, 'codes', 'best')}"
        assert page.input_value("#codes input[id^=ctl-k-]") == str(best)


@check
def playground_as_the_text_says(b):
    """Pushing every setting saves little on most sounds, and each kind of guessing beats the one before."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const out = {};
      for (const k of ['music', 'voice', 'orchestra']) { const x = await s.getSound(k), y = { rate: x.rate, bits: x.bits, channels: [x.samples] }, size = o => F.encode(y, o).file.length;
        const usual = size({}), pushed = Math.min(...[1024, 2048, 4096].map(block => size({ block, weights: 24 })));
        out[k] = [size({ nought: true }), size({ simple: true }), usual, pushed / usual]; }
      return out;""")
    for k, (nought, simple, usual, pushed) in got.items():
        assert nought > simple * 1.05 > usual and 0.95 < pushed <= 1, got


@check
def playground_links_and_download(b):
    page = b.open("#playground?s=voice&v=original&c=1&g=simple&w=7&b=1024&p=2&junk=1")
    page.wait_for_timeout(1500)
    visit(page, "playground")
    value = lambda key: page.input_value(f"#playground [id^=ctl-{key}-]")
    assert (value("sound"), value("channels"), value("guessing"), value("weights"), value("block"), value("splits")) == ("voice", "1", "simple", "7", "1", "2")
    assert page.locator("#playground input[id^=ctl-weights-]").is_disabled()
    assert out(page, "playground", "changed") == "0" and out(page, "playground", "anywhere") == "yes"
    set_range(page, "playground", "block", 5)
    page.wait_for_timeout(400)
    assert "b=16384" in page.url and out(page, "playground", "anywhere").startswith("maybe not")
    with page.expect_download() as d:
        page.locator("#playground button:has-text('Download')").click()
    if shutil.which("ffmpeg"):
        path = Path(tempfile.mkdtemp()) / "x.flac"
        d.value.save_as(path)
        pcm = lambda f: subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "s16le", "-"], check=True, capture_output=True).stdout
        assert pcm(path) in pcm(VOICE), "the download isn't the voice"
    page.eval_on_selector("#raw", "e => e.scrollIntoView()")
    page.wait_for_timeout(400)
    assert "#" not in page.url, "the settings should leave the address with the playground"
    bad = b.open("#playground?s=nope&c=9&g=x&w=99&b=5&p=-1")
    visit(bad, "playground")
    assert bad.input_value("#playground [id^=ctl-weights-]") == "12" and bad.input_value("#playground [id^=ctl-sound-]") == "music"


@check
def quick_search_is_exact(b):
    """split() only tries some numbers of bits to set aside. It must never miss the best."""
    page = b.open(bypass_csp=True)
    worse = flac(page, """let worse = 0;
      for (const k of ['music', 'voice', 'orchestra', 'loud', 'noise', 'beeps']) { const x = await s.getSound(k), all = x.bits > 16 ? 30 : 14;
        for (const { blocks: [b], n } of F.encode({ rate: x.rate, bits: x.bits, channels: [x.samples] }).frames) {
          if (!b.parts) continue;
          let best = Infinity;
          for (let depth = 0; depth <= 6 && n % (1 << depth) === 0 && n >> depth >= Math.max(b.order + 1, 32); depth++) {
            let bits = 6, long = 4;
            for (let p = 0; p < 1 << depth; p++) { const c = F.costs(b.wrong, p ? p * (n >> depth) : b.order, (p + 1) * (n >> depth), all), m = Math.min(...c); bits += m; if (c.indexOf(m) > 14) long = 5; }
            best = Math.min(best, bits + long * (1 << depth));
          }
          worse = Math.max(worse, b.parts.bits - best);
        } }
      return worse;""")
    assert worse <= 0, f"up to {worse} bits worse than the best"


@check
def long_files_open_quickly(b):
    """Only the start of a reader's file is unpacked, unless it's silent."""
    page = b.open(bypass_csp=True)
    got = flac(page, """const { readSound } = await import('./js/player.js'), n = 44100 * 60, out = [];
      for (const quiet of [0, 25]) {
        const x = Int32Array.from({ length: n }, (_, i) => (i < quiet * 44100 ? 0 : Math.round(9000 * Math.sin(i / 20)))), file = F.encode({ rate: 44100, bits: 16, channels: [x] }, { simple: true }).file;
        const at = quiet ? quiet * 44100 : 0, sound = await readSound(new Blob([file])), from = Math.max(0, x.findIndex(v => Math.abs(v) > 327.68) - 2205);
        out.push([F.decode(file, 15).channels[0].length / 44100, sound.exact, sound.samples.length, sound.samples.every((v, i) => v === x[from + i])]);
      }
      return out;""")
    assert all(14.9 < s < 15.2 and exact and n == 8 * 44100 and same for s, exact, n, same in got), got


@check
def sliders_say_what_they_show(b):
    page = b.open()
    visit(page, "blocks")
    slider = "#blocks input[id^=ctl-block-]"
    assert page.get_attribute(slider, "aria-valuetext") == "4,096"
    set_range(page, "blocks", "block", 0)
    assert page.get_attribute(slider, "aria-valuetext") == "512"


@check
def nothing_jumps(b):
    page = b.open()
    page.evaluate("""() => { window.moved = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) moved = Math.max(moved, e.value); })).observe({ type: 'layout-shift' }); }""")
    for s in SECTIONS:
        visit(page, s)
    assert page.evaluate("moved") < 0.06, page.evaluate("moved")


# --- the page -----------------------------------------------------------------------

@check
def sections_at_every_width(b):
    for width in (320, 390, 768, 1280):
        page = b.open(width=width)
        for s in SECTIONS:
            visit(page, s)
            for i in range(page.locator(f"#{s} canvas").count()):
                assert page.locator(f"#{s} canvas").nth(i).evaluate("""c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                  return d.some(Boolean); }"""), f"an empty chart in {s}"
        over = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        assert over <= 0, f"{over}px too wide at {width}"


@check
def nothing_changed(b):
    page = b.open()
    for sound in ("music", "voice"):
        visit(page, "raw")
        page.select_option("#raw select[id^=ctl-sound-]", sound)
        page.wait_for_timeout(1500)
        assert out(page, "raw", "changed") == "0"
        assert first_number(out(page, "raw", "checked").replace(",", "")) > 100000


@check
def controls_do_something(b):
    page = b.open()
    for section, key, values in (("measure", "look", (1, 12)), ("codes", "k", (3, 9))):
        visit(page, section)
        if section == "codes":
            page.locator("#codes input[id^=ctl-auto-]").uncheck()
        seen = []
        for v in values:
            set_range(page, section, key, v)
            seen.append(drawn(page, f"#{section} canvas"))
        assert seen[0] != seen[1], section
    visit(page, "guess")
    typical = []
    for v in "01234":
        page.select_option("#guess select[id^=ctl-guess-]", v)
        page.wait_for_timeout(500)
        typical.append(out(page, "guess", "after"))
        real, guess, wrong = (float(out(page, "guess", k).replace(",", "").replace("\u2212", "-")) for k in ("real", "guess", "wrong"))
        assert real == guess + wrong, "guess and mistake should add up"
    assert len(set(typical)) == 5, typical


@check
def file_and_damage_controls(b):
    page = b.open()
    visit(page, "file")
    assert page.locator("#file .bytes i").count() > 100 and "FF F8" in page.text_content("#file .meanings")
    page.select_option("#file select[id^=ctl-view-]", "start")
    page.wait_for_timeout(300)
    assert page.locator("#file .bytes i").count() == 42 and page.text_content("#file .bytes").startswith("664C6143")
    visit(page, "damage")
    at = lambda: page.input_value("#damage input[id^=ctl-at-]")
    assert out(page, "damage", "this") == "damaged"
    first = at()
    page.locator("#damage button:has-text('Next damage')").click()
    page.wait_for_timeout(300)
    assert at() != first and out(page, "damage", "this") == "damaged"
    page.locator("#damage button:has-text('Flip other bits')").click()
    page.wait_for_timeout(1200)
    assert out(page, "damage", "this") == "damaged"


@check
def block_sizes_fill_in(b):
    page = b.open()
    visit(page, "blocks")
    first = drawn(page, "#blocks [data-chart=sizes]")
    page.wait_for_timeout(9000)
    assert drawn(page, "#blocks [data-chart=sizes]") != first
    sizes = []
    for i in range(6):
        set_range(page, "blocks", "block", i)
        sizes.append(out(page, "blocks", "all"))
    assert len(set(sizes)) >= 5, sizes


@check
def codes_are_right(b):
    """Read the codes on the page back into numbers."""
    page = b.open()
    visit(page, "codes")
    page.locator("#codes input[id^=ctl-auto-]").uncheck()
    set_range(page, "codes", "k", 7)
    rows = page.eval_on_selector_all("#codes .codes tbody tr", "r => r.map(e => [e.cells[0].textContent, ...[...e.cells[2].children].map(i => i.textContent), e.cells[3].textContent])")
    for shown, run, stop, rest, bits in rows:
        noughts = int(run.split("×")[1].replace(",", "")) if "×" in run else len(run)
        u = noughts * 128 + int(rest, 2)
        assert (-(u + 1) // 2 if u % 2 else u // 2) == int(shown.replace(",", "").replace("\u2212", "-")), shown
        assert stop == "1" and int(bits) == noughts + 8


@check
def every_version_plays(b):
    page = b.open()
    for s in SECTIONS:
        if s == "others":  # nothing to play
            continue
        visit(page, s)
        page.locator(f"#{s} button:has-text('Play Sound')").click()
        start = page.input_value(f"#{s} input[id^=ctl-at-]")
        for v in page.locator(f"#{s} .versions button").all():
            v.click()
            page.wait_for_timeout(400)
        page.wait_for_timeout(600)
        assert page.input_value(f"#{s} input[id^=ctl-at-]") != start, f"{s} doesn't move"
        page.locator(f"#{s} button:has-text('Stop')").click()


@check
def own_file_is_read_exactly(b):
    page, folder = b.open(), Path(tempfile.mkdtemp())
    visit(page, "raw")
    values = [int(9000 * math.sin(i * 0.06)) + i % 7 for i in range(64000)]
    with wave.open(str(folder / "tone.wav"), "w") as w:
        w.setparams((1, 2, 32000, 0, "NONE", ""))
        w.writeframes(struct.pack("<64000h", *values))
    page.set_input_files("#raw input[type=file]", str(folder / "tone.wav"))
    page.wait_for_timeout(1500)
    note = page.text_content("#raw .note")
    assert "number for number" in note and "32,000" in note, note
    with page.expect_download() as d:
        page.locator("#raw button:has-text('Download')").click()
    d.value.save_as(folder / "out.flac")
    if shutil.which("ffmpeg"):
        done = subprocess.run(["ffmpeg", "-v", "error", "-i", str(folder / "out.flac"), "-f", "s16le", "-"], capture_output=True)
        assert done.stdout == struct.pack("<64000h", *values), "the download isn't the file that went in"
    page.set_input_files("#raw input[type=file]", str(VOICE))
    page.wait_for_timeout(1500)
    assert "22,050" in page.text_content("#raw .note")
    (folder / "bad.mp3").write_bytes(b"nothing useful" * 50)
    page.set_input_files("#raw input[type=file]", str(folder / "bad.mp3"))
    page.wait_for_timeout(800)
    assert "couldn't be used" in page.text_content("#raw .note")


@check
def microphone(b):
    page = b.open(permissions=["microphone"])
    visit(page, "raw")
    page.locator("#raw button:has-text('Record')").click()
    page.wait_for_function("() => document.querySelector('#raw select[id^=ctl-sound-]').value === 'own'", timeout=15000)
    page.wait_for_timeout(1200)
    assert out(page, "raw", "changed") == "0"
    assert "rounded to 16 bits" in page.text_content("#raw .note")


@check
def works_without_a_worker(b):
    page = b.open()
    page.add_init_script("delete window.Worker")
    page.reload()
    page.wait_for_timeout(800)
    visit(page, "raw")
    assert out(page, "raw", "changed") == "0"


@check
def links_and_modules(b):
    page = b.open()
    broken = page.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].filter(a => !document.querySelector(a.getAttribute('href'))).map(a => a.href)")
    assert not broken, broken
    html = (ROOT / "index.html").read_text()
    missing = [f.name for f in (ROOT / "js").glob("*.js") if f.name not in html and f.name not in ("away-worker.js", "mic-worklet.js")]
    assert not missing, f"no modulepreload for {missing}"


@check
def still_when_asked(b):
    page = b.open(reduced_motion="reduce")
    first = drawn(page, ".hero-wave")
    page.wait_for_timeout(700)
    assert drawn(page, ".hero-wave") == first and page.locator(".hero-pause").is_hidden()


@check
def switching_is_seamless(b):
    """Swap a pure tone for itself, slowly and fast. Any click, dip or slip in time shows up as something that isn't the tone."""
    page = b.open(bypass_csp=True)
    page.mouse.click(5, 5)
    worst, loud = page.evaluate("""async () => {
      let ear; const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to === this.context.destination && !ear) {  // the sound comes first, then the hum
          ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear);
        }
        return connect.call(this, to, ...rest);
      };
      const { Player } = await import('./js/player.js'); const RATE = (await import('./js/sounds.js')).RATE;
      const wait = ms => new Promise(r => setTimeout(r, ms)), n = RATE * 2, w = 2 * Math.PI * 440 / RATE;
      const tone = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(w * i));
      const player = new Player(() => {});
      player.setVolume(1);
      player.play(tone, RATE, 0, true);
      await wait(1500);
      for (const ms of [100, 60, 35, 20, 12, 5, 0, 0, 25, 90]) { player.play(tone, RATE, 0.3); await wait(ms); }
      const x = new Float32Array(32768); ear.getFloatTimeDomainData(x);
      player.silence();
      let worst = 0, loud = 0;  // a pure tone obeys x[i] = 2 cos(w) x[i-1] - x[i-2]
      for (let i = 2; i < x.length; i++) {
        worst = Math.max(worst, Math.abs(x[i] - 2 * Math.cos(w) * x[i - 1] + x[i - 2]));
        loud = Math.max(loud, Math.abs(x[i]));
      }
      return [worst / loud, loud];
    }""")
    assert loud > 0.2, f"nothing was heard: {loud}"
    assert worst < 2e-5, f"a switch can be heard: {worst:.1e} of the tone"


def main():
    words = sys.argv[1:]
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    handler.log_message = lambda *a: None
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base, failed = f"http://127.0.0.1:{server.server_port}/", 0
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required",
                                                              "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        for f in CHECKS:
            if words and not any(w in f.__name__ for w in words):
                continue
            b = Browser(chrome, base)
            try:
                f(b)
                assert not b.errors, f"errors in the console: {b.errors[:3]}"
                print(f"ok    {f.__name__}")
            except Exception as e:
                failed += 1
                print(f"FAIL  {f.__name__}: {e if isinstance(e, AssertionError) else traceback.format_exc()}")
            for c in b.contexts:
                c.close()
        chrome.close()
    print(f"{failed} failed" if failed else "All passed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
