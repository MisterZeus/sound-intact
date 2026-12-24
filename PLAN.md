# Sound, Intact: Project Plan

A scrollable, interactive web page that shows how FLAC makes sound smaller and gives
every number back, in plain English.

> Status: live. Sections 1 to 8 built, 2026-12-24.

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

### To come (a proposal: the order may change)

9. **What won't squeeze.** Noise, silence, loud modern music, and "24-bit" files with 8 empty bits.
10. **FLAC against ZIP.** Why a general-purpose squeezer does badly on sound.
11. **The other lossless formats.** WavPack, ALAC, TTA, Monkey's Audio and others: size against effort. Check each one's licence and measure with its own encoder.
12. **FLAC against Opus.** What each keeps, and when to use which.
- **Playground.** Every setting, links, downloads.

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
- **Section 3's three sizes** are all simple, all made to measure with the chosen number of weights, and the best for each block.

## 5. The voice

`sounds/voice.flac` is LJ001-0005 from the
[LJ Speech Dataset](https://keithito.com/LJ-Speech-Dataset/): Linda Johnson reading for LibriVox. Text and audio are both
marked public domain. It came from Sound, Squeezed, and our own decoder opens it.

## 6. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | Encoder and decoder, checked against others | Done |
| 2 | Sections 1 to 4 | Published |
| 3 | Sections 5 to 8 | Built |
| 4 | Listen to them all on a phone, and adjust | |
| 5 | Sections 9 to 12 | |
| 6 | Playground, and an entry on greeky.org | |
