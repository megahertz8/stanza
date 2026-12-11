import detectPkg from '@tonaljs/chord-detect';
import chordPkg from '@tonaljs/chord';
import { pitchClass } from './symbols.js';

export { parseSymbol, pitchClass } from './symbols.js';

const detect = detectPkg.detect;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const WINDOW_MS = 1100;

export function normalizeNotes(noteNames) {
  const unique = [...new Set(noteNames.filter(Boolean))];
  if (unique.length < 3) return null;
  const names = detect(unique);
  if (!names.length) return null;
  const info = chordPkg.get(names[0]);
  if (!info || !info.tonic) return null;
  const root = pitchClass(info.tonic);
  if (root == null) return null;
  const qualityName = String(info.quality || '');
  let quality = '?';
  if (/minor/i.test(qualityName) && !/major/i.test(qualityName)) quality = 'm';
  else if (/major|dominant/i.test(qualityName)) quality = 'M';
  return { root, quality };
}

export function createChordWindow({ windowMs = WINDOW_MS } = {}) {
  const notes = new Map();
  let pedal = false;

  function noteOn(note, time) {
    notes.set(note, { on: time, off: null, pedalOff: null, heldByPedal: false });
  }

  function noteOff(note, time) {
    const entry = notes.get(note);
    if (!entry || entry.off != null) return;
    entry.off = time;
    entry.heldByPedal = pedal;
  }

  function setPedal(down, time) {
    if (pedal && !down) {
      for (const entry of notes.values()) {
        if (entry.heldByPedal && entry.off != null && entry.pedalOff == null) entry.pedalOff = time;
      }
    }
    pedal = Boolean(down);
  }

  function sounding(time) {
    const active = [];
    for (const [note, entry] of notes) {
      if (entry.on > time) continue;
      let alive = false;
      if (entry.off == null || entry.off > time) alive = true;
      else if (entry.heldByPedal && (entry.pedalOff == null || entry.pedalOff > time)) alive = true;
      else {
        const end = entry.heldByPedal && entry.pedalOff != null ? entry.pedalOff : entry.off;
        if (end != null && time >= end && time - end <= windowMs) alive = true;
      }
      if (alive) active.push(note);
    }
    return active;
  }

  function chord(time) {
    const active = sounding(time);
    const classes = [...new Set(active.map((note) => note % 12))];
    if (classes.length < 3) return null;
    const bass = Math.min(...active) % 12;
    const ordered = [bass, ...classes.filter((pc) => pc !== bass).sort((a, b) => a - b)];
    return normalizeNotes(ordered.map((pc) => NAMES[pc]));
  }

  return { noteOn, noteOff, pedal: setPedal, sounding, chord };
}
