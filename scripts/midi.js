import fs from 'node:fs';

function writeVarLen(value) {
  let rest = value;
  const bytes = [rest & 0x7f];
  rest >>= 7;
  while (rest) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return Buffer.from(bytes);
}

function readVarLen(buf, offset) {
  let value = 0;
  let byte = 0;
  let cursor = offset;
  do {
    byte = buf[cursor];
    cursor += 1;
    value = (value << 7) | (byte & 0x7f);
  } while (byte & 0x80);
  return { value, offset: cursor };
}

export function encodeMidi(events, { bpm = 120, tpq = 480 } = {}) {
  const microseconds = Math.round(60000000 / bpm);
  const tempo = Buffer.from([
    0xff, 0x51, 0x03,
    (microseconds >> 16) & 0xff,
    (microseconds >> 8) & 0xff,
    microseconds & 0xff,
  ]);
  const sorted = [{ tick: 0, data: tempo }];
  for (const event of events) {
    const tick = Math.max(0, Math.round(event.sec * tpq * (bpm / 60)));
    let data;
    if (event.type === 'on') data = Buffer.from([0x90, event.note & 0x7f, event.vel ?? 78]);
    else if (event.type === 'off') data = Buffer.from([0x80, event.note & 0x7f, 0]);
    else data = Buffer.from([0xb0, event.cc & 0x7f, event.val & 0x7f]);
    sorted.push({ tick, data });
  }
  sorted.sort((a, b) => a.tick - b.tick || a.data[0] - b.data[0]);
  const parts = [];
  let last = 0;
  for (const event of sorted) {
    parts.push(writeVarLen(event.tick - last), event.data);
    last = event.tick;
  }
  parts.push(writeVarLen(0), Buffer.from([0xff, 0x2f, 0x00]));
  const track = Buffer.concat(parts);
  const header = Buffer.alloc(14);
  header.write('MThd', 0);
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(0, 8);
  header.writeUInt16BE(1, 10);
  header.writeUInt16BE(tpq, 12);
  const trackHeader = Buffer.alloc(8);
  trackHeader.write('MTrk', 0);
  trackHeader.writeUInt32BE(track.length, 4);
  return Buffer.concat([header, trackHeader, track]);
}

export function writeMidi(file, events) {
  fs.writeFileSync(file, encodeMidi(events));
}

export function parseMidi(buf) {
  if (buf.toString('ascii', 0, 4) !== 'MThd') throw new Error('not a MIDI file');
  const headerLength = buf.readUInt32BE(4);
  const tpq = buf.readUInt16BE(12);
  let offset = 8 + headerLength;
  if (buf.toString('ascii', offset, offset + 4) !== 'MTrk') throw new Error('missing track');
  const trackLength = buf.readUInt32BE(offset + 4);
  offset += 8;
  const end = offset + trackLength;
  let tick = 0;
  let microseconds = 500000;
  const events = [];
  while (offset < end) {
    const delta = readVarLen(buf, offset);
    offset = delta.offset;
    tick += delta.value;
    let status = buf[offset];
    if (status === 0xff) {
      offset += 1;
      const type = buf[offset];
      offset += 1;
      const length = readVarLen(buf, offset);
      offset = length.offset;
      const data = buf.subarray(offset, offset + length.value);
      offset += length.value;
      if (type === 0x51 && data.length === 3) microseconds = (data[0] << 16) | (data[1] << 8) | data[2];
      if (type === 0x2f) break;
      continue;
    }
    if (status < 0x80) throw new Error('running status is not used');
    offset += 1;
    const command = status & 0xf0;
    const bytes = command === 0xc0 || command === 0xd0
      ? [status, buf[offset++]]
      : [status, buf[offset++], buf[offset++]];
    events.push({ sec: (tick * microseconds) / tpq / 1e6, bytes });
  }
  return events;
}

const PATTERNS = [
  (notes) => notes,
  (notes) => [...notes].reverse(),
  (notes) => [notes[0], notes[2], notes[1], notes[2]],
  (notes) => [notes[1], notes[0], notes[2]],
  (notes) => [notes[0], notes[1], notes[2], notes[1]],
];

function tones(chord) {
  const root = 60 + chord.root;
  if (chord.quality === 'm') return [root, root + 3, root + 7];
  if (chord.quality === '?') return [root - 12, root + 3, root + 6];
  return [root - 12, root + 4, root + 7];
}

export function scheduleChords(chords, { transposeAt = null, semitones = 0, pauseAt = null, slot = 1.75, repeatSlot = 2.5 } = {}) {
  const events = [];
  let time = 0.4;
  chords.forEach((chord, index) => {
    if (pauseAt != null && index === pauseAt) time += 2.8;
    const amount = transposeAt != null && index >= transposeAt ? semitones : 0;
    const shifted = { root: (chord.root + amount) % 12, quality: chord.quality };
    const pattern = PATTERNS[index % PATTERNS.length](tones(shifted));
    const usePedal = index % 5 === 3;
    if (usePedal) events.push({ sec: time, type: 'cc', cc: 64, val: 127 });
    pattern.forEach((note, order) => {
      events.push({ sec: time + order * 0.11, type: 'on', note, vel: 72 + (order % 3) * 8 });
      events.push({ sec: time + 0.48 + order * 0.02, type: 'off', note });
    });
    if (usePedal) events.push({ sec: time + 0.85, type: 'cc', cc: 64, val: 0 });
    const next = chords[index + 1];
    const nextShifted = next && transposeAt != null && index + 1 >= transposeAt
      ? { root: (next.root + semitones) % 12, quality: next.quality }
      : next;
    const repeated = nextShifted && nextShifted.root === shifted.root && nextShifted.quality === shifted.quality;
    time += repeated ? repeatSlot : slot;
  });
  return events;
}
