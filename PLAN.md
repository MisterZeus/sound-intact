# Sound, Intact: Project Plan

A scrollable, interactive web page that shows how FLAC makes sound smaller and gives
every number back, in plain English.

> Status: live. All sections and the playground built, 2026-12-24.

Address: <https://greeky.org/sound-intact/>. Based on
[Sound, Squeezed](https://github.com/MisterZeus/sound-squeezed), whose style and code it follows.

## 1. Goals

- **Nothing lost, and proof of it.** Real files, opened again and compared, sample by sample.
- **Follow one sound**, each section building on the last.
- **Plain English first.** Real terms, figures and links to the standard stay in "The technical bit".
- **No build step**, and **works on a phone first.**

## 2. Decisions

| Question | Decision |
|---|---|
| Name | Sound, Intact |
| Encoder | Our own, in JavaScript, from RFC 9639. No WebAssembly |
| Delivery | In stages |
| Extras | What won't squeeze; FLAC against ZIP; damage and checksums; FLAC against Opus; FLAC against other open-source lossless formats |
| Sounds | Music made in code, the public-domain voice, the reader's own file or microphone |
| Channels | One, until the stereo section |
| Accent colour | Purple (Colour Dots is red, Helpful Noise teal, Sound, Squeezed blue) |
| Header | A wave is squeezed, then opens out exactly onto the faint copy it left, once, with Replay |
| Licence | Mozilla Public License 2.0 |

## 3. Page structure

### Built

1. **A lot of numbers.** Into a real FLAC file and back. The difference is silence.
2. **Guess the next sample.** The five simple guesses, and the mistakes they leave.
3. **Made to measure.** Weights worked out for each block, and what they cost.
4. **Small numbers, short codes.** Rice codes, bit by bit.
5. **How long is a block?** Six lengths, 512 to 16,384, and the size of the file with each.
6. **Two sides.** Left, right, middle and side: the four ways to store a pair, block by block.
7. **The file.** Every byte of a real frame, coloured by its use, and the notes at the start.
8. **Damage.** Flip bits: hear the damage ignored, then noticed. The next frame carries on.
9. **What won't squeeze.** Eight sounds, from silence to noise, with real, cut and fake 24-bit.
10. **FLAC against ZIP.** The browser's own DEFLATE, and a tune that ZIP wins.
11. **The other lossless formats.** WavPack, ALAC, TTA and Monkey's Audio: size against speed.
12. **FLAC against Opus.** What each changes, and copies of copies.
- **Playground.** Every setting, links and `.flac` downloads.

## 4. Technical notes

- **Checked against others**, 2026-12-24: all 64 files in the "subset" part of the
  [FLAC decoder test files](https://github.com/ietf-wg-cellar/flac-test-files) decode, and match their MD5.
  Of the "uncommon" ones, we refuse files that change format halfway, and files without a proper start.
  FFmpeg 6.1 gets the same samples from our files. Sizes, on the voice: ours 210.5 kB, and Xiph's `flac` 1.5.0
  makes 212.7 at level 5 and 209.2 at level 8.
- **The encoder** tries every simple guess and 1 to 12 weights for each block, and counts the real bits of
  each. No estimates, so it's slower than it needs to be: about 0.3 s for 8 seconds of sound on a desktop, in a worker.
- **Sums are done in doubles**, not 32-bit integers, which could overflow. They stay exact up to 2^53, and FLAC needs less.
- **The music has a hiss** at about -64 dB on each side. Without it, the music shrank to 47% and simple guesses often beat
  made-to-measure ones, which isn't like real recordings. With it, it's 56%.
- **The voice stays at its own 22,050 samples a second.** Raising the rate would flatter FLAC. The player takes any rate.
- **The reader's file** is read exactly if it's FLAC, or WAV with 16 or 24-bit whole numbers. Anything else goes through the
  browser and is rounded to 16 bits, and the note says which. Two channels are averaged into one for now.
  Nothing is faded at the ends, so a sound may click where it loops.
- **The microphone** is read through an AudioWorklet. MediaRecorder would squeeze it with a lossy codec first.
- **Section 5's sizes** are worked out one at a time in the worker, longest blocks first, after the length on show. Each is a
  real file. The scale doesn't start at 0, and says so, because the differences are only a few percent. So it uses dots, not bars.
- **Parts of a block** hold at least 32 samples. Smaller ones made short blocks slow to encode and saved next to nothing.
- **Section 6's music** has its own mix, "sides alike", where sharing saves about 12%. In the usual music the notes are so far apart that it saves
  under 1%, which is there to compare. The sizes for "left + right" and "mid + side" are added up from the real bits of each channel.
- **Section 8** uses `rescue()`, which only suits files with one block length, as ours have. Ignoring damage keeps whatever was read before the
  block stopped making sense. The garbled blocks are turned down to 1.5 times the sound's average level when played, but not on the chart.
- **Sections 9 and 10** use the sound's samples as a plain file would hold them, without a header. The three orchestras are the same recording:
  as it came, cut to 16 bits, and those 16 with 8 empty bits added. Noise and squashed music play quietly (`down` in `sounds.js`).
- **Section 10's sizes** come from the browser's `CompressionStream`. The coloured bytes are our own search, simplified.
- **Section 11** was measured on 2026-12-24 with `tools/compare/compare.py`, on at most 10 seconds of each recording: `sounds/orchestra.flac` (and a
  16-bit version made by FFmpeg with triangular dither), and seconds 20 to 30 of Variation 1 and of the Aria, in stereo. Speeds are from each clip repeated to 100 seconds. flac 1.5.0,
  WavPack 5.9.0, Apple's ALAC code (macosforge/alac), FFmpeg 6.1 for TTA, and Monkey's Audio 3.99 (the 2018 port, fernandotcl/monkeys-audio). That last one
  predates its open licence, which came with 10.18 in 2023. Redo it if a newer version can be built. All nine minutes of *Egmont* gave the same picture.
- **Section 12's Opus files** were made with FFmpeg's libopus from the 24-bit clip, in stereo, at 32, 64 and 128 kb/s. For the tenth copies, each was decoded to 24-bit WAV and
  encoded again. The page has no WebAssembly, so it doesn't make them itself.
- **The playground** compares each result with the usual settings (4,096 samples, up to 12 weights, up to 64 parts), made in the background. Its links use
  `js/address.js`, as in the sibling projects. “Plays anywhere” is the streamable subset (section 7 of the standard).
- **Last review, 2026-12-25.** Measured in Chrome at a quarter of a desktop's speed, 390 px wide:
  - Loading: 76 kB of code, compressed. First text at 0.9 s with 1.6 Mb/s and 150 ms delay. Nothing runs when idle. The recordings aren't fetched until needed.
  - The reader's file was unpacked whole, to keep 8 seconds. Two minutes of 24-bit, 96,000 a second took 2.1 s on a desktop and 480 MB. Now only the first 15 seconds are, unless they're silent.
  - Moving a slider quickly queued up work that nobody wanted. Jobs now go one at a time, and stale ones are dropped.
  - `split()` only tries the numbers of bits near the size of the mistakes. It's about a fifth quicker, and never misses the best (`quick_search_is_exact`).
  - Sliders tell screen readers the value shown, not their position. The orange was too pale for small text in light mode. Repeats in section 10 no longer rely on colour alone. Tables hold their space.
- **Section 3's three sizes** are all simple, all made to measure with the chosen number of weights, and the best for each block.

## 5. The recordings

At most 10 seconds of any recording, to keep the page small.

`sounds/voice.flac` is LJ001-0005 from the
[LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/): Linda Johnson reading for LibriVox. Text and audio are both
marked public domain. It came from Sound, Squeezed, and our own decoder opens it.

`sounds/orchestra.flac` is 8 seconds of Beethoven's *Egmont* overture, from 449.5 s: the build-up to the finale. It's played by the Czech National Symphony
Orchestra for [Musopen](https://musopen.org/)'s Kickstarter project, and was released into the public domain in 2012. The file came from Wikimedia Commons. The clip was cut
with `flac --skip --until`, so its samples are untouched. The whole recording uses all 24 bits, its MD5 matches, and its spectrum falls away smoothly to 24,000 Hz with no cliff, so it
has never been an MP3. It's 1.5 MB, and only fetched when a reader picks it or comes near sections 9 or 12.

`sounds/piano.flac` is 6 seconds of Variation 1 from Bach's *Goldberg Variations*, from 20 s, played by Kimiko Ishizaka for the
[Open Goldberg Variations](https://opengoldbergvariations.org/) (CC0, from Bandcamp). It's the left channel alone, untouched: 24-bit, 96,000 a second, 0.9 MB. Its MD5 matched, and there's
nothing above about 20,000 Hz but a flat, faint hiss. The Aria was only used for section 11.

## 6. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | Encoder and decoder, checked against others | Done |
| 2 | Sections 1 to 4 | Published |
| 3 | Sections 5 to 8 | Built |
| 4 | Listen to them all on a phone, and adjust | |
| 5 | Sections 9 to 12 | Built |
| 6 | Playground | Built |
| 7 | An entry on greeky.org | Done |
