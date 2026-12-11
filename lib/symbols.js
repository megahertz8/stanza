const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function pitchClass(name) {
  const match = String(name || '').trim().match(/^([A-G])([#b])?/i);
  if (!match) return null;
  let value = BASE[match[1].toUpperCase()];
  if (match[2] === '#') value += 1;
  if (match[2] === 'b') value -= 1;
  return (value + 12) % 12;
}

export function parseSymbol(name) {
  let raw = String(name || '').trim();
  if (!raw || /^n$/i.test(raw)) return null;
  raw = raw.split('/')[0].trim();
  const match = raw.match(/^([A-G])([#b]?)(?::)?(.*)$/i);
  if (!match) return null;
  const root = pitchClass(match[1] + (match[2] || ''));
  if (root == null) return null;
  const rest = match[3].toLowerCase();
  let quality = 'M';
  if (/dim|aug|sus|°|ø|\+/.test(rest)) quality = '?';
  else if (/^(min|minor)\b/.test(rest) || /^m(?!aj)/.test(rest)) quality = 'm';
  return { root, quality };
}
