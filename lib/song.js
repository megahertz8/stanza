import { parseSymbol } from './symbols.js';

const SPELL = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export function scriptDir(text) {
  const hebrew = (String(text || '').match(/\p{Script=Hebrew}/gu) || []).length;
  const latin = (String(text || '').match(/\p{Script=Latin}/gu) || []).length;
  return hebrew > latin ? 'rtl' : 'ltr';
}

export function normName(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function parseLrc(raw) {
  const lines = [];
  let offset = 0;
  for (const row of String(raw || '').split(/\r?\n/)) {
    const off = row.match(/^\[offset:\s*([+-]?\d+)\s*\]/i);
    if (off) {
      offset = Number(off[1]) / 1000;
      continue;
    }
    const times = [];
    const text = row.replace(/\[(\d+):(\d+(?:\.\d+)?)\]/g, (_, min, sec) => {
      times.push(Number(min) * 60 + Number(sec));
      return '';
    }).trim();
    if (!text || !times.length) continue;
    for (const time of times) lines.push({ text, time: Math.max(0, time + offset) });
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

export function parsePlain(raw) {
  const lines = [];
  let breakBefore = false;
  for (const row of String(raw || '').split(/\r?\n/)) {
    const text = row.trim();
    if (!text) {
      if (lines.length) breakBefore = true;
      continue;
    }
    lines.push({ text, time: null, breakBefore });
    breakBefore = false;
  }
  return lines;
}

function lineKey(text) {
  return normName(text);
}

export function markSections(lines) {
  const hasBreaks = lines.some((line, index) => index > 0 && line.breakBefore);
  const counts = new Map();
  if (!hasBreaks) {
    for (const line of lines) {
      const key = lineKey(line.text);
      if (key.length >= 8) counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  let lastStart = 0;
  return lines.map((line, index) => {
    const key = lineKey(line.text);
    const repeated = !hasBreaks && key.length >= 8 && (counts.get(key) || 0) >= 2;
    const sectionStart = index === 0 || Boolean(line.breakBefore) || (repeated && index - lastStart >= 3);
    if (sectionStart) lastStart = index;
    return {
      text: line.text,
      time: line.time ?? null,
      sectionStart,
      dir: scriptDir(line.text),
    };
  });
}

export function linesFromRecord(record) {
  const synced = parseLrc(record?.syncedLyrics || record?.synced || '');
  if (synced.length) return markSections(synced);
  return markSections(parsePlain(record?.plainLyrics || record?.plain || ''));
}

export function paginate(lines, maxLines = 8) {
  const pages = [];
  let index = 0;
  while (index < lines.length) {
    let end = index + 1;
    while (end < lines.length && !lines[end].sectionStart) end += 1;
    if (end - index <= maxLines) pages.push({ start: index, end });
    else {
      for (let cursor = index; cursor < end; cursor += 6) {
        pages.push({ start: cursor, end: Math.min(end, cursor + 6) });
      }
    }
    index = end;
  }
  if (!pages.length) pages.push({ start: 0, end: 0 });
  return pages;
}

function stampSections(chords, lines) {
  const seen = new Set();
  for (const chord of chords) {
    if (lines[chord.line]?.sectionStart && !seen.has(chord.line)) {
      chord.sectionStart = true;
      seen.add(chord.line);
    }
  }
  return chords;
}

function fromManual(lines, manual) {
  const chords = [];
  lines.forEach((line, lineIndex) => {
    const symbols = String(manual[lineIndex] || '').split(/\s+/).map(parseSymbol).filter(Boolean);
    let previous = null;
    for (const chord of symbols) {
      if (previous && previous.root === chord.root && previous.quality === chord.quality) continue;
      chords.push({ ...chord, line: lineIndex, sectionStart: false });
      previous = chord;
    }
  });
  return stampSections(chords, lines);
}

function fromTimed(lines, timed) {
  const hasTime = lines.some((line) => line.time != null);
  const assigned = [];
  for (const item of timed) {
    const parsed = parseSymbol(item.name);
    if (!parsed) continue;
    let line = 0;
    if (hasTime) {
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].time != null && lines[i].time <= item.t + 0.08) line = i;
      }
    }
    assigned.push({ ...parsed, line, t: item.t });
  }
  if (!hasTime && lines.length && assigned.length) {
    assigned.forEach((chord, index) => {
      chord.line = Math.min(lines.length - 1, Math.floor((index * lines.length) / assigned.length));
    });
  }
  const chords = [];
  for (const chord of assigned) {
    const previous = chords[chords.length - 1];
    if (previous && previous.line === chord.line && previous.root === chord.root && previous.quality === chord.quality) {
      continue;
    }
    chords.push({ root: chord.root, quality: chord.quality, line: chord.line, sectionStart: false });
  }
  return stampSections(chords, lines);
}

export function buildPerformance(lines, { timed = [], manual = null, prefer = null } = {}) {
  const pages = paginate(lines);
  const filled = Array.isArray(manual) && manual.some((row) => String(row || '').trim());
  if (prefer === 'none') return { source: 'none', chords: [], pages };
  if (prefer === 'manual' || (filled && prefer !== 'songle')) {
    const chords = fromManual(lines, manual || []);
    if (chords.length) return { source: 'manual', chords, pages };
    return { source: 'none', chords: [], pages };
  }
  if (timed?.length) {
    const chords = fromTimed(lines, timed);
    if (chords.length) return { source: 'songle', chords, pages };
  }
  return { source: 'none', chords: [], pages };
}

export function spellChord(chord) {
  const name = SPELL[chord.root] || 'C';
  if (chord.quality === 'm') return `${name}m`;
  if (chord.quality === '?') return `${name}dim`;
  return name;
}

export function manualFromChords(lines, chords) {
  const rows = lines.map(() => []);
  for (const chord of chords || []) {
    if (rows[chord.line]) rows[chord.line].push(spellChord(chord));
  }
  return rows.map((row) => row.join(' '));
}

export function pageFor(pages, line) {
  return pages.find((page) => line >= page.start && line < page.end) || pages[0];
}
