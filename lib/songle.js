import { normName } from './song.js';

const HOSTS = ['https://api.songle.jp/api/v1', 'https://widget.songle.jp/api/v1'];
const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'Stanza/1.0 (piano lyrics for a lesson)',
};

async function readJson(url) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
  if (!response.ok) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function secondsOf(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return number > 1000 ? number / 1000 : number;
}

function titleClose(track, title) {
  const left = normName(track);
  const right = normName(title);
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left)) return true;
  const words = right.split(' ').filter((word) => word.length > 1);
  const have = new Set(left.split(' ').filter((word) => word.length > 1));
  const hit = words.filter((word) => have.has(word)).length;
  return words.length > 0 && hit / words.length >= 0.6;
}

export function fromSongle(body) {
  const list = body && body.chords;
  if (!Array.isArray(list)) return [];
  return list
    .filter((chord) => chord && chord.name && chord.name !== 'N')
    .map((chord) => ({ t: Number(chord.start) / 1000, name: String(chord.name) }))
    .filter((chord) => Number.isFinite(chord.t) && chord.name);
}

export function pickSongle(rows, { title = '', artist = '', duration = null } = {}) {
  const scored = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const rowTitle = row.title || '';
    const rowArtist = row.artist && row.artist.name ? row.artist.name : row.artistName || '';
    if (!titleClose(rowTitle, title) && !titleClose(rowArtist, artist) && !titleClose(rowTitle, `${title} ${artist}`)) {
      continue;
    }
    const sec = secondsOf(row.duration);
    const diff = duration && sec ? Math.abs(sec - duration) : 0;
    scored.push({
      row,
      diff,
      title: titleClose(rowTitle, title),
      artist: titleClose(rowArtist, artist),
    });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => {
    if (a.title !== b.title) return a.title ? -1 : 1;
    if (duration) {
      const closeA = a.diff <= 2;
      const closeB = b.diff <= 2;
      if (closeA !== closeB) return closeA ? -1 : 1;
      if (a.diff !== b.diff) return a.diff - b.diff;
    }
    if (a.artist !== b.artist) return a.artist ? -1 : 1;
    return 0;
  });
  if (duration && scored[0].diff > 30) return null;
  return scored[0].row;
}

async function getJson(pathAndQuery) {
  for (const host of HOSTS) {
    const body = await readJson(host + pathAndQuery);
    if (body) return body;
  }
  return null;
}

export async function findChords({ title, artist, duration }) {
  const query = [title, artist].filter(Boolean).join(' ').trim();
  if (!query) return null;
  const list = await getJson('/songs/search.json?q=' + encodeURIComponent(query));
  const chosen = pickSongle(list, { title, artist, duration });
  if (!chosen) return null;
  const page = chosen.permalink || chosen.url;
  if (!page) return null;
  const chords = fromSongle(await getJson('/song/chord.json?url=' + encodeURIComponent(page)));
  if (!chords.length) return null;
  const rowArtist = chosen.artist && chosen.artist.name ? chosen.artist.name : '';
  return {
    source: 'songle',
    title: chosen.title || '',
    artist: rowArtist,
    url: page,
    chords,
  };
}
