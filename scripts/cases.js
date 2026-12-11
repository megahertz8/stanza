import { searchSongs } from '../lib/lyrics.js';
import { findChords } from '../lib/songle.js';
import { buildPerformance, linesFromRecord } from '../lib/song.js';
import { encodeMidi, scheduleChords } from './midi.js';

const shift = (chord, amount) => ({ root: (chord.root + amount) % 12, quality: chord.quality });

export function jerusalemChart(lines) {
  let mode = 'verse';
  let count = 0;
  return lines.map((line) => {
    if (line.sectionStart) {
      mode = line.text.includes('ירושלים') ? 'chorus' : 'verse';
      count = 0;
    }
    const bank = mode === 'chorus'
      ? ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F']
      : ['Am', 'Dm', 'G', 'Am'];
    const symbol = bank[Math.min(count, bank.length - 1)];
    count += 1;
    return symbol;
  });
}

export async function englishCase() {
  const hit = (await searchSongs('The Beatles', 'Let It Be'))[0];
  const songle = await findChords({ title: hit.title, artist: hit.artist, duration: hit.duration });
  const lines = linesFromRecord(hit);
  const chords = buildPerformance(lines, { timed: songle.chords, prefer: 'songle' }).chords;
  const head = 18;
  const part = [
    ...chords.slice(0, head),
    ...chords.slice(head, head + 3).map((chord) => shift(chord, 2)),
    ...chords.slice(0, 3),
  ];
  return {
    artist: 'The Beatles',
    title: 'Let It Be',
    hit,
    midi: encodeMidi(scheduleChords(part, { pauseAt: head, slot: 1.55, repeatSlot: 2.35 })),
    expect: 'songle',
  };
}

export async function hebrewCase() {
  const hit = (await searchSongs('נעמי שמר', 'ירושלים של זהב'))[0];
  const lines = linesFromRecord(hit);
  const manual = jerusalemChart(lines);
  const chords = buildPerformance(lines, { manual, prefer: 'manual' }).chords;
  const head = 17;
  const part = [
    ...chords.slice(0, head),
    ...chords.slice(head, head + 3).map((chord) => shift(chord, 2)),
    ...chords.slice(8, 11),
  ];
  return {
    artist: 'נעמי שמר',
    title: 'ירושלים של זהב',
    hit,
    manual,
    midi: encodeMidi(scheduleChords(part, { pauseAt: head, slot: 1.55, repeatSlot: 2.35 })),
    expect: 'manual',
  };
}

export async function manualCase() {
  const hits = await searchSongs('Woody Guthrie', 'This Land Is Your Land');
  const hit = hits.find((row) => row.title.toLowerCase().includes('this land')) || hits[0];
  return {
    artist: hit.artist,
    title: hit.title,
    hit,
    midi: null,
    expect: 'none',
  };
}
