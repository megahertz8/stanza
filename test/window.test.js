import assert from 'node:assert/strict';
import test from 'node:test';
import { createChordWindow, parseSymbol } from '../lib/chord.js';

const C4 = 60;
const E4 = 64;
const G4 = 67;
const Eb4 = 63;
const B4 = 71;
const A4 = 69;

function play(window, notes, time) {
  notes.forEach((note, index) => window.noteOn(note, time + index * 80));
  const end = time + notes.length * 80;
  notes.forEach((note, index) => window.noteOff(note, end + index * 20));
  return end + notes.length * 20;
}

test('arpeggio, inversion, and extension share root and quality', () => {
  const window = createChordWindow({ windowMs: 1000 });
  play(window, [C4, E4, G4], 0);
  assert.deepEqual(window.chord(400), { root: 0, quality: 'M' });

  const alberti = createChordWindow({ windowMs: 1000 });
  play(alberti, [C4, G4, E4, G4], 0);
  assert.deepEqual(alberti.chord(500), { root: 0, quality: 'M' });

  const inversion = createChordWindow({ windowMs: 1000 });
  play(inversion, [E4, G4, C4 + 12], 0);
  assert.deepEqual(inversion.chord(400), { root: 0, quality: 'M' });

  const seventh = createChordWindow({ windowMs: 1000 });
  play(seventh, [C4, E4, G4, B4], 0);
  assert.deepEqual(seventh.chord(500), { root: 0, quality: 'M' });

  const minor = createChordWindow({ windowMs: 1000 });
  play(minor, [C4, Eb4, G4], 0);
  assert.deepEqual(minor.chord(400), { root: 0, quality: 'm' });

  const minorSeventh = createChordWindow({ windowMs: 1000 });
  play(minorSeventh, [A4, C4 + 12, E4 + 12, G4 + 12], 0);
  assert.deepEqual(minorSeventh.chord(500), { root: 9, quality: 'm' });
});

test('released notes stay for the window, then drop', () => {
  const window = createChordWindow({ windowMs: 1000 });
  window.noteOn(C4, 0);
  window.noteOn(E4, 100);
  window.noteOn(G4, 200);
  window.noteOff(C4, 300);
  window.noteOff(E4, 320);
  window.noteOff(G4, 340);
  assert.deepEqual(window.chord(500), { root: 0, quality: 'M' });
  assert.equal(window.chord(1400), null);
});

test('two notes are not a chord', () => {
  const window = createChordWindow({ windowMs: 1000 });
  window.noteOn(C4, 0);
  window.noteOn(E4, 50);
  assert.equal(window.chord(100), null);
});

test('sustain pedal keeps released notes until it lifts', () => {
  const window = createChordWindow({ windowMs: 1000 });
  window.pedal(true, 0);
  window.noteOn(C4, 10);
  window.noteOff(C4, 40);
  window.noteOn(E4, 60);
  window.noteOff(E4, 90);
  window.noteOn(G4, 110);
  window.noteOff(G4, 140);
  assert.deepEqual(window.chord(4000), { root: 0, quality: 'M' });
  window.pedal(false, 5000);
  assert.deepEqual(window.chord(5200), { root: 0, quality: 'M' });
  assert.equal(window.chord(6200), null);
});

test('chord symbols ignore inversions and extensions', () => {
  assert.deepEqual(parseSymbol('C'), { root: 0, quality: 'M' });
  assert.deepEqual(parseSymbol('Am'), { root: 9, quality: 'm' });
  assert.deepEqual(parseSymbol('Am/G'), { root: 9, quality: 'm' });
  assert.deepEqual(parseSymbol('Dm7'), { root: 2, quality: 'm' });
  assert.deepEqual(parseSymbol('G7/D'), { root: 7, quality: 'M' });
  assert.deepEqual(parseSymbol('Cmaj7'), { root: 0, quality: 'M' });
  assert.deepEqual(parseSymbol('F#m'), { root: 6, quality: 'm' });
  assert.deepEqual(parseSymbol('Bb'), { root: 10, quality: 'M' });
  assert.deepEqual(parseSymbol('C:min'), { root: 0, quality: 'm' });
  assert.equal(parseSymbol('N'), null);
  assert.equal(parseSymbol('Csus4').quality, '?');
});
