export function matches(played, song, transpose) {
  if (!played || !song) return false;
  if (played.root !== (song.root + transpose) % 12) return false;
  if (played.quality === '?' || song.quality === '?') return played.quality === song.quality;
  return played.quality === song.quality;
}

export function sameChord(a, b) {
  return Boolean(a && b && a.root === b.root && a.quality === b.quality);
}

function alignmentScore(played, song, transpose) {
  let best = -Infinity;
  for (let start = 0; start < song.length; start += 1) {
    let score = 0;
    let index = start;
    for (const chord of played) {
      if (index >= song.length) {
        score -= 0.5;
        break;
      }
      if (matches(chord, song[index], transpose)) {
        score += 1;
        index += 1;
      } else if (index + 1 < song.length && matches(chord, song[index + 1], transpose)) {
        score += 0.65;
        index += 2;
      } else {
        score -= 0.55;
        index += 1;
      }
    }
    if (score > best) best = score;
  }
  return best;
}

export function detectTranspose(played, song) {
  if (!played?.length || !song?.length) return 0;
  let bestTranspose = 0;
  let best = -Infinity;
  for (let transpose = 0; transpose < 12; transpose += 1) {
    const score = alignmentScore(played, song, transpose);
    if (score > best) {
      best = score;
      bestTranspose = transpose;
    }
  }
  return bestTranspose;
}

function exactRun(chords, run, start, transpose) {
  if (start < 0) return false;
  for (let i = 0; i < run.length; i += 1) {
    const song = chords[start + i];
    if (!song || !matches(run[i], song, transpose)) return false;
  }
  return true;
}

function findJump(chords, pending, index, transpose) {
  const tail = pending.slice(-3);
  if (tail.length < 3 || index < 0) return null;
  let best = null;
  for (let start = 0; start < chords.length; start += 1) {
    if (!chords[start].sectionStart || start >= index) continue;
    for (let next = 0; next < 12; next += 1) {
      if (!exactRun(chords, tail, start, next)) continue;
      const score = 3 + (next === transpose ? 0.15 : 0);
      if (!best || start > best.start || (start === best.start && next === transpose)) {
        best = { start, index: start + tail.length - 1, transpose: next, score };
      }
    }
  }
  return best;
}

function matchesEarlierSection(chords, index, chord, transpose) {
  return chords.some((song, songIndex) => {
    return songIndex < index && song.sectionStart && matches(chord, song, transpose);
  });
}

// One new-key chord can move the line when we already know the next song chord
// and this note is that chord shifted, not a chord still coming up in the old key.
function modulationOf(chords, index, transpose, chord) {
  const next = chords[index + 1];
  if (!next || next.quality === '?' || chord.quality === '?' || next.quality !== chord.quality) return null;
  const nextTranspose = (chord.root - next.root + 12) % 12;
  if (nextTranspose === transpose) return null;
  for (let step = 1; step <= 3; step += 1) {
    if (chords[index + step] && matches(chord, chords[index + step], transpose)) return null;
  }
  if (matchesEarlierSection(chords, index, chord, transpose) || matchesEarlierSection(chords, index, chord, 0)) {
    return null;
  }
  return nextTranspose;
}

function findRelock(chords, pending, index, transpose) {
  if (pending.length < 2 || index < 0) return null;
  let best = null;
  for (let length = Math.min(4, pending.length); length >= 2; length -= 1) {
    const tail = pending.slice(-length);
    for (let next = 0; next < 12; next += 1) {
      for (let end = index + 1; end < chords.length && end <= index + 4; end += 1) {
        const start = end - tail.length + 1;
        if (start <= index) continue;
        if (!exactRun(chords, tail, start, next)) continue;
        let score = tail.length;
        if (next === transpose) score += 0.4;
        if (start === index + 1) score += 0.25;
        if (!best || score > best.score) best = { index: end, transpose: next, score };
      }
    }
    if (best) break;
  }
  return best;
}

export function createFollower(chords) {
  let index = -1;
  let transpose = 0;
  let last = null;
  let silenced = true;
  let pending = [];

  function snapshot() {
    const line = index >= 0 && chords[index] ? chords[index].line : 0;
    return { index, transpose, line };
  }

  function commit(nextIndex, nextTranspose, memory) {
    index = nextIndex;
    transpose = nextTranspose;
    const tail = memory[memory.length - 1];
    if (tail) last = tail;
    pending = [];
    silenced = false;
  }

  return {
    get state() {
      return snapshot();
    },
    push(chord) {
      if (!chords.length) return snapshot();
      if (!chord) {
        silenced = true;
        return snapshot();
      }
      if (pending.length === 0 && last && !silenced && sameChord(last, chord)) return snapshot();

      if (index < 0) {
        for (let i = 0; i < chords.length; i += 1) {
          for (let next = 0; next < 12; next += 1) {
            if (matches(chord, chords[i], next)) {
              commit(i, next, [chord]);
              return snapshot();
            }
          }
        }
        return snapshot();
      }

      if (silenced && last && sameChord(last, chord) && chords[index + 1] && matches(chord, chords[index + 1], transpose)) {
        commit(index + 1, transpose, [chord]);
        return snapshot();
      }

      if (chords[index + 1] && matches(chord, chords[index + 1], transpose)) {
        commit(index + 1, transpose, [chord]);
        return snapshot();
      }

      if (pending.length === 0 && matches(chord, chords[index], transpose)) {
        last = chord;
        silenced = false;
        return snapshot();
      }

      if (last) {
        const nextTranspose = modulationOf(chords, index, transpose, chord);
        if (nextTranspose != null) {
          commit(index + 1, nextTranspose, [chord]);
          return snapshot();
        }
      }

      pending.push(chord);
      const opensEarlierSection = chords.some((song, songIndex) => {
        return songIndex < index && song.sectionStart && matches(chord, song, transpose);
      });
      const jump = pending.length >= 3 ? findJump(chords, pending, index, transpose) : null;
      const relock = pending.length >= 2 ? findRelock(chords, pending, index, transpose) : null;
      if (jump && (!relock || jump.score > relock.score)) {
        commit(jump.index, jump.transpose, pending.slice(-3));
        return snapshot();
      }
      if (relock && relock.score >= 2) {
        commit(relock.index, relock.transpose, pending);
        return snapshot();
      }
      if (!opensEarlierSection && (pending.length === 1 || pending.length === 2) && chords[index + 2] && matches(chord, chords[index + 2], transpose)) {
        commit(index + 2, transpose, [chord]);
        return snapshot();
      }
      if (pending.length > 5) pending.shift();
      silenced = false;
      return snapshot();
    },
  };
}

export function trace(chords, events) {
  const follower = createFollower(chords);
  return events.map((event) => follower.push(event));
}
