import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPerformance, linesFromRecord, scriptDir } from '../lib/song.js';
import { rankLyrics } from '../lib/lyrics.js';
import { pickSongle, fromSongle } from '../lib/songle.js';

test('sections, direction, and chord mapping', () => {
  assert.equal(scriptDir('ירושלים של זהב'), 'rtl');
  assert.equal(scriptDir('Let it be'), 'ltr');

  const plain = linesFromRecord({
    plainLyrics: 'אויר הרים צלול כיין\nוריח אורנים\n\nירושלים של זהב\nושל נחושת ושל אור\n',
  });
  assert.equal(plain[0].dir, 'rtl');
  assert.equal(plain[0].sectionStart, true);
  assert.equal(plain[2].sectionStart, true);

  const synced = linesFromRecord({
    syncedLyrics: '[00:01.00] When I find myself in times of trouble\n[00:05.00] Let it be, let it be\n[00:09.00] And when the night is cloudy\n[00:13.00] Let it be, let it be\n',
  });
  assert.equal(synced[1].sectionStart, false);
  assert.equal(synced[3].sectionStart, true);

  const manual = buildPerformance(plain, { manual: ['Am', 'Dm', 'C G', 'Am'], prefer: 'manual' });
  assert.equal(manual.source, 'manual');
  assert.deepEqual(manual.chords.map((chord) => [chord.line, chord.root, chord.quality]), [
    [0, 9, 'm'],
    [1, 2, 'm'],
    [2, 0, 'M'],
    [2, 7, 'M'],
    [3, 9, 'm'],
  ]);
  assert.equal(manual.chords[0].sectionStart, true);
  assert.equal(manual.chords[2].sectionStart, true);

  const timed = buildPerformance(synced, {
    prefer: 'songle',
    timed: [
      { t: 0.2, name: 'C' },
      { t: 1.2, name: 'C/E' },
      { t: 5.2, name: 'Am/G' },
      { t: 9.4, name: 'G7' },
    ],
  });
  assert.equal(timed.source, 'songle');
  assert.deepEqual(timed.chords.map((chord) => [chord.line, chord.root, chord.quality]), [
    [0, 0, 'M'],
    [1, 9, 'm'],
    [2, 7, 'M'],
  ]);

  const empty = buildPerformance(plain, { prefer: 'none', timed: [{ t: 0, name: 'C' }] });
  assert.equal(empty.source, 'none');
  assert.equal(empty.chords.length, 0);
});

test('lyric and Songle picks prefer a duration within two seconds', () => {
  const rows = [
    { id: 1, trackName: 'Let It Be', artistName: 'The Beatles', duration: 180, syncedLyrics: 'a', instrumental: false },
    { id: 2, trackName: 'Let It Be', artistName: 'The Beatles', duration: 243, syncedLyrics: 'b', instrumental: false },
    { id: 3, trackName: 'Let It Be', artistName: 'The Beatles', duration: 244, plainLyrics: 'c', instrumental: false },
    { id: 4, trackName: 'Yesterday', artistName: 'The Beatles', duration: 243, syncedLyrics: 'd', instrumental: false },
  ];
  const ranked = rankLyrics(rows, { artist: 'The Beatles', title: 'Let It Be', duration: 243 });
  assert.equal(ranked[0].id, 2);
  assert.ok(ranked.every((row) => row.trackName === 'Let It Be'));

  const songle = [
    { title: 'Let it be cover', artist: { name: 'Someone' }, duration: 58000, permalink: 'a' },
    { title: 'Let It Be', artist: { name: 'The Beatles' }, duration: 243030, permalink: 'b' },
    { title: 'Let It Be', artist: { name: 'The Beatles' }, duration: 190000, permalink: 'c' },
  ];
  assert.equal(pickSongle(songle, { title: 'Let It Be', artist: 'The Beatles', duration: 243 }).permalink, 'b');
  assert.equal(pickSongle([{ title: 'Other', artist: { name: 'Other' }, duration: 1000 }], { title: 'ירושלים של זהב', artist: 'נעמי שמר', duration: 250 }), null);

  const parsed = fromSongle({ chords: [{ start: 1500, name: 'C' }, { start: 3000, name: 'N' }, { start: 3200, name: 'Am' }] });
  assert.deepEqual(parsed, [{ t: 1.5, name: 'C' }, { t: 3.2, name: 'Am' }]);
});
