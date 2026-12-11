import assert from 'node:assert/strict';
import test from 'node:test';
import { detectTranspose, trace } from '../lib/align.js';

const M = (root, sectionStart = false) => ({ root, quality: 'M', sectionStart, line: 0 });
const m = (root, sectionStart = false) => ({ root, quality: 'm', sectionStart, line: 0 });

function shift(chord, amount) {
  return { root: (chord.root + amount) % 12, quality: chord.quality, sectionStart: chord.sectionStart, line: chord.line };
}

function songFrom(parts) {
  const chords = [];
  let line = 0;
  for (const part of parts) {
    part.forEach((chord, index) => {
      chords.push({ root: chord.root, quality: chord.quality, line, sectionStart: index === 0 });
      line += 1;
    });
  }
  return chords;
}

const verse = [M(0), M(7), m(9), M(5)];
const chorus = [m(9), M(7), M(5), M(0)];
const indexes = (chords, events) => trace(chords, events).map((state) => state.index);

test('detectTranspose finds a constant offset, including minor chords', () => {
  assert.equal(detectTranspose(verse, verse), 0);
  assert.equal(detectTranspose(verse.map((chord) => shift(chord, 3)), verse), 3);
  assert.equal(detectTranspose(verse.map((chord) => shift(chord, 7)), verse), 7);
  const mixed = [M(0), m(9), M(5), M(7)];
  assert.equal(detectTranspose(mixed.map((chord) => shift(chord, 5)), mixed), 5);
});

test('a wrong chord does not move the line, and the next match recovers', () => {
  const chords = songFrom([verse]);
  const wrong = { root: 6, quality: 'M' };
  const states = trace(chords, [verse[0], verse[1], wrong, verse[3]]);
  assert.deepEqual(states.map((state) => state.index), [0, 1, 1, 3]);
  assert.equal(states[3].transpose, 0);
});

test('restriking a chord does not advance, and a repeat after silence does', () => {
  const chords = songFrom([[M(0), M(0), M(7)]]);
  assert.deepEqual(indexes(chords, [M(0), M(0), M(7)]), [0, 0, 2]);
  assert.deepEqual(indexes(chords, [M(0), null, M(0), M(7)]), [0, 0, 1, 2]);
});

test('silence freezes the highlight', () => {
  const chords = songFrom([verse]);
  const states = trace(chords, [verse[0], verse[1], null, null, verse[2]]);
  assert.equal(states[1].index, 1);
  assert.equal(states[2].index, 1);
  assert.equal(states[3].index, 1);
  assert.equal(states[4].index, 2);
  assert.equal(states[4].line, 2);
});

test('jump back to a chorus when a run matches its opening', () => {
  const verse2 = [M(2), m(4), M(0), M(7)];
  const chords = songFrom([verse, chorus, verse2]);
  const played = [...verse, ...chorus, verse2[0], chorus[0], chorus[1], chorus[2]];
  const states = trace(chords, played);
  assert.equal(states[8].index, 8);
  assert.equal(states[8].line, 8);
  const landed = states[states.length - 1];
  assert.equal(landed.index, 6);
  assert.equal(landed.line, 6);
  assert.ok(landed.line < states[8].line);
});

test('the first chord of a modulation moves the line when it is the next song chord', () => {
  const chords = songFrom([verse, verse]);
  const shifted = verse.map((chord) => shift(chord, 2));
  const states = trace(chords, [...verse, ...shifted]);
  assert.equal(states[3].transpose, 0);
  assert.equal(states[3].index, 3);
  assert.equal(states[4].transpose, 2);
  assert.equal(states[4].index, 4);
  assert.equal(states.at(-1).transpose, 2);
  assert.equal(states.at(-1).index, 7);
});

test('a chord still coming up in the old key is not a modulation', () => {
  const chords = songFrom([verse]);
  const states = trace(chords, [verse[0], verse[3]]);
  assert.equal(states[1].transpose, 0);
  assert.equal(states[1].index, 0);
});

test('tempo changes do not change the path', () => {
  const chords = songFrom([verse, verse]);
  const shifted = verse.map((chord) => shift(chord, 2));
  const straight = [...verse, ...shifted];
  const slow = straight.flatMap((chord) => [null, chord, null]);
  const fast = trace(chords, straight);
  const paced = trace(chords, slow);
  assert.deepEqual(fast.at(-1), paced.at(-1));
  assert.equal(paced.at(-1).index, 7);
  assert.equal(paced.at(-1).transpose, 2);
});
