# Stanza — notes for a coding agent

You are working on Noa's Windows 10 PC. The piano is a Yamaha P-105, plugged into USB TO HOST. It is class-compliant USB MIDI. Windows needs no Yamaha driver. Noa is a voice teacher, not a developer. The screen faces her students and shows lyrics. She reads chords from a separate iPad. Keep changes small and readable. Run `npm test` before you edit and again before you finish. Do not commit `dist/` or the installer `.exe`.

## What the app does

Stanza shows one verse or chorus at a time in large type. While Noa plays, it collects the notes of each broken chord, names the chord, and moves the highlight by the order of those chords, not by the clock. She changes tempo and key often, including in the middle of a song. If a short run of chords matches the start of an earlier section better than the chords ahead, the highlight jumps back there. Hebrew and English are each set right-to-left or left-to-right per line. If a song has no chords, the arrow keys move the line.

## Architecture

- `main.js` — Electron main process. On startup, `session.defaultSession.setPermissionRequestHandler` and `setPermissionCheckHandler` allow `midi` and `midiSysex`. That is required or Web MIDI never starts. IPC: lyric search, Songle, the local song library, zoom, fullscreen, and copying the diagnostic. With `STANZA_VIRTUAL=1` or `--virtual-midi`, it listens on `127.0.0.1:17645` and forwards raw 3-byte MIDI messages to the window.
- `preload.cjs` — `contextBridge` API `window.stanza`. The renderer has no Node.
- `src/index.html`, `src/app.css`, `src/app.js` — the screen. `npm start` and `npm run dist:win` run `scripts/build.js`, which bundles `src/app.js` to `src/bundle.js` with esbuild. Do not edit `src/bundle.js` by hand.
- `src/app.js` — Web MIDI. `navigator.requestMIDIAccess()` lists inputs, remembers every name it has seen, and selects the first one. Note on/off and sustain (CC 64) go to the chord window. A poll names a stable chord and hands it to the follower. **Report a problem** asks the main process to copy a text summary: version, devices, selected input, song, line, transpose, last chords, recent errors.
- `lib/chord.js` — sliding window of about 1.1 seconds, including notes that were let go and notes held by the sustain pedal. Three pitch classes or more are named with `@tonaljs/chord-detect` and `@tonaljs/chord` (MIT). The bass note is listed first so inversions still name the chord. Matching uses root plus major or minor only. Extensions and inversions are ignored.
- `lib/symbols.js` — parses chord text such as `Am/G` and `Cmaj7`. No Tonal import. The main process loads this through the lyric code, so the packaged app does not need `node_modules` at runtime. The screen bundle already contains Tonal.
- `lib/align.js` — online, order-based follower. Silence freezes the highlight. The same chord played again with no gap does not advance. A wrong quality does not advance. One new-key chord does advance when it is clearly the next song chord shifted: same major/minor quality, not one of the next three chords in the old key, and not the first chord of an earlier section in the current key or in written C. A run of three chords that exactly matches the opening of an earlier section wins when that score is higher than continuing forward.
- `lib/lyrics.js` — LRCLIB, no API key. `GET /api/get`, then `GET /api/search`. Prefer a result whose duration is within 2 seconds, otherwise the closest. Synced lyrics are preferred. Line order is what the follower uses, not the timestamps.
- `lib/songle.js` — chords from Songle. Try `https://api.songle.jp/api/v1`, then `https://widget.songle.jp/api/v1` (the `api` host currently 404s). Show **Chords: Songle** and **Chords fetched automatically - may be wrong**. Songle is free for non-commercial use. Keep that credit.
- `lib/song.js` — sections, pages, and per-line direction. Manual chords are one text line per lyric line, stored in Electron `userData` (`library.json`). Manual text replaces Songle for that song. Clearing chords switches to arrow keys.
- `scripts/midi.js`, `scripts/play.js`, `scripts/rehearse.js`, `scripts/cases.js` — write, play, and check MIDI offline. `fixtures/let-it-be.mid` and `fixtures/yerushalayim.mid` are the two test files.
- `fonts/Rubik.ttf` — SIL Open Font License (`fonts/OFL.txt`). Hebrew and Latin.

## Windows setup

Install Node.js LTS (20 or newer), then open a new terminal:

```bat
winget install -e --id OpenJS.NodeJS.LTS
```

If `winget` is missing, install the LTS installer from https://nodejs.org and reopen the terminal.

```bat
cd C:\path\to\stanza
node -v
npm install
npm test
npm start
```

`npm test` is `node --test`. It does not need the piano or the network.

Build the unsigned NSIS installer on this PC:

```bat
npm run dist:win
```

The installer is `dist\Stanza Setup 1.1.0.exe`. Do not commit it.

## Test without the piano

The virtual input speaks the same MIDI bytes the P-105 sends. In Command Prompt:

```bat
set STANZA_VIRTUAL=1
npm start
```

PowerShell:

```powershell
$env:STANZA_VIRTUAL = "1"
npm start
```

The screen should say **Piano connected** / **הפסנתר מחובר**, and the Piano menu should show **Virtual Piano**. Leave that window open. In a second terminal:

```bat
node scripts/play.js fixtures\let-it-be.mid
node scripts/play.js fixtures\yerushalayim.mid
```

`let-it-be.mid` follows Let It Be by The Beatles after Songle chords have loaded: arpeggios, a pause, a key change of two semitones, then a jump back to the opening. `yerushalayim.mid` follows ירושלים של זהב only after the hand chart is saved: verses `Am Dm G Am`, chorus `C G Am F` repeated for each line of that section (`jerusalemChart` in `scripts/cases.js`). It also pauses, modulates, and jumps back to the chorus. With no chords, search Woody Guthrie, This Land Is Your Land, and use the arrow keys.

`node scripts/rehearse.js` is a library (`followMidi`). The unit tests cover the window, transpose, wrong chord, repeat, silence, jump-back, and a key change on the first new chord.

## Rules

- Keep it simple. Prefer a small edit in the module that already owns the behavior.
- Run `npm test` before the change and after it.
- Never fetch chords from tab4u or Ultimate Guitar. Their terms forbid scraping. Manual paste only.
- Songle stays credited on screen, and use of Songle stays non-commercial.
- Dependencies must be permissive (MIT, Apache, BSD, zlib, OFL). No AGPL, GPL, or non-commercial libraries.
- The GitHub repository is public so Noa can clone it without an account. Do not change that. `"private": true` in `package.json` only blocks publishing the package to npm.
