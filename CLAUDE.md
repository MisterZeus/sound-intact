# CLAUDE.md

Sound, Intact is a scrollable, interactive page that explains FLAC. Read [PLAN.md](PLAN.md) for
the sections, decisions and milestones, and record new decisions there. [README.md](README.md)
has the code map.

- No build step. Serve the folder (`python3 -m http.server`); ES modules don't load from `file://`.
- Style, controls and conventions follow MisterZeus/sound-squeezed. Keep `abbr-tips.js`, `address.js`, `csp-report.js` and `controls.js` in step with it.
- **Samples are whole numbers, and stay exact.** Never scale, resample or fade a sound before it's encoded. Only `playable()` turns them into fractions, for the speakers.
- Every number on the page comes from `js/flac.js`, which makes real files. If a demo simplifies something, the text must say so.
- Check facts about FLAC against RFC 9639, and link the section in "The technical bit".
- Main text in plain English; real terms, numbers and links go in the fold-outs. British spelling, short sentences. Explain terms with `<abbr title>`.
- The page has a strict Content-Security-Policy: no inline styles or scripts in HTML, and no WebAssembly.
- Every chart says what its height means (`side` in `js/main.js`).
- Each sound has its own rate and bits. Don't assume 44,100 or 16. One channel until the stereo section.
- Slow work goes to the worker (`flac()`) or into a `piece()`. Call both only in `compute()`.
- Anything that moves needs a way to stop it and stays still under `prefers-reduced-motion`. Nothing plays until tapped.
- Readers' sounds stay on their device and aren't kept.
- A new module needs a `modulepreload` line in `index.html`.
- Run `python3 tests/check.py` before pushing. Add a check with each new feature, and for each claim in the text that depends on numbers (`text_matches_the_numbers`).
