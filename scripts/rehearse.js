import { createChordWindow, WINDOW_MS } from '../lib/chord.js';
import { createFollower } from '../lib/align.js';
import { parseMidi } from './midi.js';

const STEADY_MS = 180;
const SILENCE_MS = 500;

export function followMidi(chords, midiBytes) {
  const events = parseMidi(midiBytes).map((event) => ({ ...event, ms: event.sec * 1000 }));
  const end = (events.at(-1)?.ms || 0) + WINDOW_MS + 800;
  const window = createChordWindow({ windowMs: WINDOW_MS });
  const follower = createFollower(chords);
  let cursor = 0;
  let heard = false;
  let stableKey = '';
  let stableSince = 0;
  let lastEmitted = '';
  const trace = [];
  for (let time = 0; time <= end; time += 40) {
    while (cursor < events.length && events[cursor].ms <= time) {
      const data = events[cursor].bytes;
      const command = data[0] & 0xf0;
      if (command === 0x90 && data[2] > 0) window.noteOn(data[1], time);
      else if (command === 0x80 || (command === 0x90 && data[2] === 0)) window.noteOff(data[1], time);
      else if (command === 0xb0 && data[1] === 64) window.pedal(data[2] >= 64, time);
      cursor += 1;
    }
    const chord = window.chord(time);
    const key = chord ? `${chord.root}:${chord.quality}` : '';
    if (key !== stableKey) {
      stableKey = key;
      stableSince = time;
      continue;
    }
    if (time - stableSince < (key ? STEADY_MS : SILENCE_MS)) continue;
    if (!key && !heard) continue;
    if (key) heard = true;
    if (key === lastEmitted) continue;
    lastEmitted = key;
    const state = follower.push(key ? chord : null);
    trace.push({ ms: time, key: key || 'silence', ...state, text: '' });
  }
  return trace;
}
