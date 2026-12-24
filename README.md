# Sound, Intact

A scrollable, interactive web page that shows, in plain English, how
[FLAC](https://xiph.org/flac/) makes sound files smaller without changing a single
number. It makes real `.flac` files in the browser. Sibling to
[Sound, Squeezed](https://github.com/MisterZeus/sound-squeezed), which follows Opus, and to
[Colour Dots](https://github.com/MisterZeus/colour-dots) and
[Helpful Noise](https://github.com/MisterZeus/helpful-noise).

All twelve sections and the playground are built. See [PLAN.md](PLAN.md) for the decisions behind them. It's at
<https://greeky.org/sound-intact/>.

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

## Code layout

| File | Role |
|---|---|
| `js/main.js` | What each section starts with |
| `js/flac.js` | FLAC: the encoder and decoder, written from [RFC 9639](https://www.rfc-editor.org/rfc/rfc9639.html). No DOM, no dependencies |
| `js/sections.js` | Sections 1 to 4, and what other sections share |
| `js/block-section.js`, `js/stereo-section.js` | Sections 5 and 6: block lengths, and left against right |
| `js/file-section.js`, `js/damage-section.js` | Sections 7 and 8: a frame byte by byte, and flipped bits |
| `js/there-and-back.js` | A sound into a file, and out again |
| `js/limits-section.js`, `js/zip-section.js` | Sections 9 and 10: what won't squeeze, and ZIP |
| `js/others-section.js`, `js/others-data.js` | Section 11: other lossless formats, measured by `tools/compare/compare.py` |
| `js/opus-section.js` | Section 12: FLAC against Opus |
| `js/playground.js` | The playground: every setting, links and downloads |
| `js/queue.js` | Slow answers that fill in one at a time |
| `js/away.js`, `js/away-worker.js` | Does that, and makes the music, on another thread, so that sliders stay free |
| `js/demo.js`, `js/sound-demo.js` | Shared by all sections: controls, versions, playing, the reader's own sound |
| `js/sounds.js`, `js/player.js` | The sounds; playing and recording |
| `js/wav.js`, `js/mic-worklet.js` | Reading WAV files and the microphone without changing them |
| `js/charts.js` | Drawing helpers |
| `js/hero.js` | The wave in the header |
| `js/controls.js`, `js/address.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with the sibling projects |

## Checks

`tests/check.py` tests FLAC and every section in Chrome, at four widths. If FFmpeg is
installed, it must read our files and get the same samples.

```sh
pip install playwright         # once; it uses the Chrome you already have
python3 tests/check.py         # all of them
python3 tests/check.py codes   # only checks with "codes" in their name
```

It can't judge how anything sounds, and it only tries Chrome. Test on a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The recordings in `sounds/` are in the public domain;
their sources are in [PLAN.md](PLAN.md).
