import { normName } from './song.js';

const HOST = 'https://lrclib.net';
const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'Stanza/1.0 (piano lyrics for a lesson)',
};

async function readJson(url) {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`LRCLIB failed (${response.status})`);
  return response.json();
}

function titleRank(track, title) {
  const left = normName(track);
  const right = normName(title);
  if (!left || !right) return 9;
  if (left === right) return 0;
  const words = right.split(' ').filter((word) => word.length > 1);
  const have = new Set(left.split(' ').filter((word) => word.length > 1));
  const hit = words.filter((word) => have.has(word)).length;
  if (words.length && hit / words.length >= 0.8) return 1;
  return 9;
}

function artistHit(rowArtist, artist) {
  const left = normName(rowArtist);
  const right = normName(artist);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

export function rankLyrics(rows, { artist = '', title = '', duration = null } = {}) {
  const seen = new Set();
  const usable = [];
  for (const row of rows || []) {
    if (!row || row.instrumental) continue;
    if (!row.syncedLyrics && !row.plainLyrics) continue;
    if (row.id != null) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
    }
    const rank = titleRank(row.trackName, title);
    if (rank > 2) continue;
    usable.push({
      row,
      rank,
      artist: artistHit(row.artistName, artist),
      diff: duration ? Math.abs(Number(row.duration) - duration) : 0,
      synced: Boolean(row.syncedLyrics),
    });
  }
  usable.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.artist !== b.artist) return a.artist ? -1 : 1;
    if (duration) {
      const closeA = a.diff <= 2;
      const closeB = b.diff <= 2;
      if (closeA !== closeB) return closeA ? -1 : 1;
      if (a.diff !== b.diff) return a.diff - b.diff;
    }
    if (a.synced !== b.synced) return a.synced ? -1 : 1;
    return 0;
  });
  return usable.map((item) => item.row);
}

function pack(row) {
  if (!row) return null;
  return {
    id: row.id ?? null,
    artist: row.artistName || '',
    title: row.trackName || '',
    album: row.albumName || '',
    duration: Number(row.duration) || null,
    syncedLyrics: row.syncedLyrics || '',
    plainLyrics: row.plainLyrics || '',
  };
}

export async function searchSongs(artist, title) {
  const track = String(title || '').trim();
  const name = String(artist || '').trim();
  if (!track) return [];
  const rows = [];
  let duration = null;
  try {
    const url = new URL('/api/get', HOST);
    url.searchParams.set('track_name', track);
    url.searchParams.set('artist_name', name);
    const exact = await readJson(url);
    if (exact && !exact.instrumental && (exact.syncedLyrics || exact.plainLyrics)) {
      rows.push(exact);
      duration = Number(exact.duration) || null;
    }
  } catch {
    // Search is the fallback when the exact lookup misses.
  }
  const searchUrl = new URL('/api/search', HOST);
  searchUrl.searchParams.set('track_name', track);
  if (name) searchUrl.searchParams.set('artist_name', name);
  let found = [];
  try {
    found = await readJson(searchUrl);
  } catch {
    found = [];
  }
  if (!Array.isArray(found) || !found.length) {
    const broad = new URL('/api/search', HOST);
    broad.searchParams.set('q', `${track} ${name}`.trim());
    try {
      found = await readJson(broad);
    } catch {
      found = [];
    }
  }
  if (Array.isArray(found)) rows.push(...found);
  return rankLyrics(rows, { artist: name, title: track, duration }).slice(0, 8).map(pack);
}
