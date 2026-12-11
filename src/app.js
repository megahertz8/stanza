import { WINDOW_MS, createChordWindow } from '../lib/chord.js';
import { createFollower } from '../lib/align.js';
import { buildPerformance, linesFromRecord, manualFromChords, pageFor, spellChord } from '../lib/song.js';

const findView = document.querySelector('#find');
const stage = document.querySelector('#stage');
const editor = document.querySelector('#editor');
const results = document.querySelector('#results');
const status = document.querySelector('#status');
const page = document.querySelector('#page');
const banner = document.querySelector('#banner');
const now = document.querySelector('#now');
const back = document.querySelector('#back');
const edit = document.querySelector('#edit');
const midiSelect = document.querySelector('#midi');
const rows = document.querySelector('#rows');
const pianoStatus = document.querySelector('#piano-status');
const copied = document.querySelector('#copied');

let version = '1.1.0';
const seenDevices = [];
const recentChords = [];
const errors = [];

let zoom = 56;
let song = null;
let line = 0;
let follower = null;
let inputs = [];
let selectedId = '';
let nativeInput = null;
let chordWindow = createChordWindow({ windowMs: WINDOW_MS });
let heard = false;
let stableKey = '';
let stableSince = 0;
let lastEmitted = '';
const SILENCE_MS = 500;
const STEADY_MS = 180;

function noteError(message) {
  const text = String(message || 'unknown error');
  errors.push(text);
  if (errors.length > 8) errors.shift();
}

function rememberDevice(name) {
  if (name && !seenDevices.includes(name)) seenDevices.push(name);
}

function rememberChord(chord) {
  if (!chord) return;
  recentChords.push(spellChord(chord));
  if (recentChords.length > 12) recentChords.shift();
}

function showPiano(connected) {
  const en = connected ? 'Piano connected' : 'No piano found - check the USB cable';
  const he = connected ? 'הפסנתר מחובר' : 'לא נמצא פסנתר - בדקו את כבל ה-USB';
  pianoStatus.className = connected ? 'ok' : 'bad';
  pianoStatus.innerHTML = `${esc(en)}<span class="he" dir="rtl">${esc(he)}</span>`;
}

function reportText() {
  const songLine = song ? `${song.title} — ${song.artist}` : 'none';
  return [
    `Stanza ${version}`,
    pianoStatus.classList.contains('ok') ? 'Piano connected' : 'No piano found - check the USB cable',
    `Devices: ${seenDevices.join(', ') || 'none'}`,
    `Selected: ${midiSelect.selectedOptions[0]?.textContent || 'none'}`,
    `Song: ${songLine}`,
    `Line: ${song ? line + 1 : '-'}`,
    `Transpose: ${follower ? follower.state.transpose : '-'}`,
    `Last chords: ${recentChords.join(' ') || 'none'}`,
    'Recent errors:',
    errors.join('\n') || 'none',
  ].join('\n');
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

function clock(seconds) {
  const whole = Math.round(Number(seconds) || 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function publish() {
  const lines = song ? song.lines : [];
  const current = lines[line];
  const performance = song ? song.performance : null;
  window.__stanza = {
    view: editor.hidden ? (stage.hidden ? 'search' : 'lyrics') : 'edit',
    title: song?.title || '',
    artist: song?.artist || '',
    source: performance?.source || '',
    line,
    text: current?.text || '',
    pageStart: song ? pageFor(performance.pages, line).start : 0,
    index: follower ? follower.state.index : -1,
    transpose: follower ? follower.state.transpose : 0,
    banner: banner.textContent,
    midi: midiSelect.selectedOptions[0]?.textContent || '',
    piano: pianoStatus.textContent,
    lines: lines.map((item) => item.text),
  };
}

function showSearch() {
  song = null;
  follower = null;
  findView.hidden = false;
  stage.hidden = true;
  editor.hidden = true;
  back.hidden = true;
  edit.hidden = true;
  now.textContent = '';
  publish();
}

function setZoom(next) {
  zoom = Math.max(40, Math.min(120, next));
  document.documentElement.style.setProperty('--size', `${zoom}px`);
  window.stanza.saveZoom(zoom);
}

function renderLyrics() {
  const performance = song.performance;
  const view = pageFor(performance.pages, line);
  const slice = song.lines.slice(view.start, view.end);
  page.innerHTML = slice.map((item, offset) => {
    const index = view.start + offset;
    const on = index === line ? ' on' : '';
    const current = index === line ? ' aria-current="true"' : '';
    return `<div class="line${on}" dir="${item.dir}" data-line="${index}"${current}>${esc(item.text)}</div>`;
  }).join('');
  if (performance.source === 'songle') {
    banner.className = 'songle';
    banner.innerHTML = 'Chords: Songle<br>Chords fetched automatically - may be wrong';
  } else if (performance.source === 'manual') {
    banner.className = 'manual';
    banner.textContent = 'Chords entered by hand';
  } else {
    banner.className = 'none';
    banner.textContent = 'No chords for this song. Arrow keys move the line.';
  }
  now.textContent = `${song.title} — ${song.artist}`;
  publish();
}

function openLyrics() {
  findView.hidden = true;
  editor.hidden = true;
  stage.hidden = false;
  back.hidden = false;
  edit.hidden = false;
  line = 0;
  follower = createFollower(song.performance.chords);
  heard = false;
  stableKey = '';
  lastEmitted = '';
  chordWindow = createChordWindow({ windowMs: WINDOW_MS });
  renderLyrics();
}

async function choose(record) {
  status.textContent = 'Loading…';
  let saved = null;
  let songle = null;
  try {
    [saved, songle] = await Promise.all([
      window.stanza.loadSong(record.artist, record.title),
      window.stanza.songle(record.artist, record.title, record.duration),
    ]);
  } catch (error) {
    noteError(error.message);
    status.textContent = 'Could not load that song.';
    return;
  }
  const lines = linesFromRecord(record);
  if (!lines.length) {
    status.textContent = 'No lyrics in that result.';
    return;
  }
  const performance = buildPerformance(lines, {
    timed: songle?.chords || [],
    manual: saved?.manual || null,
    prefer: saved?.prefer || null,
  });
  song = {
    artist: record.artist,
    title: record.title,
    duration: record.duration,
    lines,
    songle,
    saved,
    performance,
  };
  status.textContent = '';
  openLyrics();
}

function move(step) {
  if (!song || song.performance.source !== 'none') return;
  const next = Math.max(0, Math.min(song.lines.length - 1, line + step));
  if (next === line) return;
  line = next;
  renderLyrics();
}

function onChord(chord) {
  rememberChord(chord);
  if (!song || song.performance.source === 'none' || !follower) return;
  const before = line;
  const state = follower.push(chord);
  if (state.index >= 0) {
    const next = song.performance.chords[state.index]?.line ?? line;
    if (next !== before) {
      line = next;
      renderLyrics();
    } else publish();
  }
}

function ingest(data, time) {
  if (!data || data.length < 2) return;
  const statusByte = data[0];
  const command = statusByte & 0xf0;
  if (command === 0x90 && data[2] > 0) chordWindow.noteOn(data[1], time);
  else if (command === 0x80 || (command === 0x90 && data[2] === 0)) chordWindow.noteOff(data[1], time);
  else if (command === 0xb0 && data[1] === 64) chordWindow.pedal(data[2] >= 64, time);
}

function tick() {
  const time = performance.now();
  const chord = chordWindow.chord(time);
  const key = chord ? `${chord.root}:${chord.quality}` : '';
  if (key !== stableKey) {
    stableKey = key;
    stableSince = time;
    return;
  }
  if (time - stableSince < (key ? STEADY_MS : SILENCE_MS)) return;
  if (!key && !heard) return;
  if (key) heard = true;
  if (key === lastEmitted) return;
  lastEmitted = key;
  onChord(key ? chord : null);
}

function attach(id) {
  if (nativeInput) nativeInput.onmidimessage = null;
  nativeInput = null;
  selectedId = id;
  const found = inputs.find((item) => item.id === id);
  if (found?.input) {
    nativeInput = found.input;
    nativeInput.onmidimessage = (event) => ingest(event.data, performance.now());
  }
  publish();
}

async function scanMidi(virtual) {
  inputs = [];
  try {
    const access = await Promise.race([
      navigator.requestMIDIAccess(),
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('midi timeout')), 2000)),
    ]);
    for (const input of access.inputs.values()) {
      inputs.push({ id: input.id, name: input.name || 'Piano', input });
    }
    access.onstatechange = () => scanMidi(virtual);
  } catch (error) {
    noteError(`MIDI: ${error.message}`);
  }
  if (virtual) inputs.push({ id: 'virtual', name: 'Virtual Piano', input: null });
  inputs.forEach((item) => rememberDevice(item.name));
  const previous = selectedId;
  midiSelect.innerHTML = inputs.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
  if (!inputs.length) {
    midiSelect.innerHTML = '<option value="">No piano found</option>';
    selectedId = '';
    showPiano(false);
    publish();
    return;
  }
  const keep = inputs.some((item) => item.id === previous) ? previous : inputs[0].id;
  midiSelect.value = keep;
  attach(keep);
  showPiano(true);
}

function openEditor() {
  if (!song) return;
  const saved = song.saved?.manual;
  const prefill = saved && saved.some((row) => String(row || '').trim())
    ? saved
    : manualFromChords(song.lines, song.performance.source === 'songle' ? song.performance.chords : []);
  rows.innerHTML = song.lines.map((item, index) => `
    <div class="pair">
      <input class="chord" dir="ltr" value="${esc(prefill[index] || '')}" aria-label="Chords for line ${index + 1}">
      <div class="hint" dir="${item.dir}">${esc(item.text)}</div>
    </div>
  `).join('');
  stage.hidden = true;
  editor.hidden = false;
  publish();
}

async function store(prefer) {
  const manual = [...rows.querySelectorAll('.chord')].map((input) => input.value.trim());
  await window.stanza.saveSong(song.artist, song.title, { prefer, manual });
  song.saved = { prefer, manual };
  song.performance = buildPerformance(song.lines, {
    timed: song.songle?.chords || [],
    manual,
    prefer,
  });
  openLyrics();
}

document.querySelector('#search').addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = document.querySelector('#title').value.trim();
  const artist = document.querySelector('#artist').value.trim();
  status.textContent = 'Searching…';
  results.innerHTML = '';
  try {
    const hits = await window.stanza.search(artist, title);
    if (!hits.length) {
      status.textContent = 'No lyrics found.';
      return;
    }
    status.textContent = '';
    results.innerHTML = hits.map((hit, index) => `
      <button class="hit" type="button" data-index="${index}">
        ${esc(hit.title)} — ${esc(hit.artist)}
        <small>${clock(hit.duration)} · ${hit.syncedLyrics ? 'synced' : 'plain'}${hit.album ? ` · ${esc(hit.album)}` : ''}</small>
      </button>
    `).join('');
    [...results.querySelectorAll('.hit')].forEach((button) => {
      button.addEventListener('click', () => choose(hits[Number(button.dataset.index)]));
    });
  } catch (error) {
    noteError(error.message);
    status.textContent = 'Could not reach LRCLIB.';
    console.error(error);
  }
});

document.querySelector('#report').addEventListener('click', async () => {
  const text = reportText();
  try {
    await window.stanza.copyText(text);
    copied.textContent = 'Copied. Paste it into WhatsApp. הועתק. הדביקו בוואטסאפ.';
  } catch (error) {
    noteError(error.message);
    copied.textContent = 'Could not copy.';
  }
});

back.addEventListener('click', showSearch);
edit.addEventListener('click', openEditor);
document.querySelector('#save-chords').addEventListener('click', () => store('manual'));
document.querySelector('#clear-chords').addEventListener('click', () => store('none'));
document.querySelector('#auto-chords').addEventListener('click', () => store('songle'));
document.querySelector('#smaller').addEventListener('click', () => setZoom(zoom - 8));
document.querySelector('#larger').addEventListener('click', () => setZoom(zoom + 8));
document.querySelector('#full').addEventListener('click', () => window.stanza.fullscreen());
midiSelect.addEventListener('change', () => attach(midiSelect.value));

window.addEventListener('keydown', (event) => {
  if (event.target.matches('input, textarea, select')) return;
  if (event.key === 'F11') {
    event.preventDefault();
    window.stanza.fullscreen();
  }
  if (event.key === '+' || event.key === '=') setZoom(zoom + 8);
  if (event.key === '-' || event.key === '_') setZoom(zoom - 8);
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
    event.preventDefault();
    move(1);
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.key === 'PageUp') {
    event.preventDefault();
    move(-1);
  }
});

window.stanza.onMidi((bytes) => {
  if (selectedId === 'virtual') ingest(bytes, performance.now());
});

setInterval(tick, 40);

window.addEventListener('error', (event) => noteError(event.message));

window.stanza.boot().then((boot) => {
  version = boot.version || version;
  zoom = boot.zoom || 56;
  document.documentElement.style.setProperty('--size', `${zoom}px`);
  pianoStatus.textContent = 'Looking for a piano…';
  scanMidi(boot.virtual);
  publish();
});
