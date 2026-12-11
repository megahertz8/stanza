import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { englishCase, hebrewCase, manualCase } from './cases.js';
import { playMidi } from './play.js';

const mode = process.argv[2] || 'english';
const midiPath = process.argv[3] || '';
const shot = process.argv[4] || '';
const makers = { english: englishCase, hebrew: hebrewCase, manual: manualCase };
const spec = await makers[mode]();
if (spec.midi && midiPath) fs.writeFileSync(midiPath, spec.midi);

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.STANZA_DEBUG_PORT || 9222}`);
const page = browser.contexts().flatMap((context) => context.pages()).find((item) => item.url().includes('index.html'));
if (!page) throw new Error('Stanza window not found');
await page.setViewportSize({ width: 1440, height: 960 });

await page.fill('#title', spec.title);
await page.fill('#artist', spec.artist);
await page.click('#search button[type="submit"]');
await page.waitForSelector('.hit', { timeout: 20000 });
const hits = page.locator('.hit');
const count = await hits.count();
let clicked = false;
for (let i = 0; i < count; i += 1) {
  const text = await hits.nth(i).innerText();
  if (text.includes(spec.title)) {
    await hits.nth(i).click();
    clicked = true;
    break;
  }
}
if (!clicked) await hits.first().click();
await page.waitForFunction(() => window.__stanza && window.__stanza.view === 'lyrics' && window.__stanza.lines.length > 2, null, { timeout: 20000 });

if (mode === 'hebrew') {
  await page.click('#edit');
  await page.waitForSelector('.chord');
  await page.evaluate((manual) => {
    document.querySelectorAll('.chord').forEach((input, index) => {
      input.value = manual[index] || '';
    });
    document.querySelector('#rows').scrollTop = 0;
  }, spec.manual);
  await page.waitForTimeout(1200);
  if (shot) await page.screenshot({ path: shot.replace(/\.png$/, '-edit.png') });
  await page.click('#save-chords');
  await page.waitForFunction(() => window.__stanza.source === 'manual');
}

if (mode === 'manual') {
  const source = await page.evaluate(() => window.__stanza.source);
  if (source !== 'none') {
    await page.click('#edit');
    await page.click('#clear-chords');
    await page.waitForFunction(() => window.__stanza.source === 'none');
  }
}

await page.click('#larger');
await page.click('#larger');
await page.click('#full');
await page.waitForTimeout(400);
const loaded = await page.evaluate(() => window.__stanza);
console.log(JSON.stringify({ source: loaded.source, lines: loaded.lines.length, banner: loaded.banner, midi: loaded.midi, line: loaded.line }));
if (shot) await page.screenshot({ path: shot });

if (spec.midi && process.argv.includes('--play')) {
  const samples = [];
  const timer = setInterval(async () => {
    const state = await page.evaluate(() => window.__stanza).catch(() => null);
    if (state) samples.push({ t: Date.now(), line: state.line, index: state.index, transpose: state.transpose, page: state.pageStart, text: state.text });
  }, 700);
  await playMidi(spec.midi);
  clearInterval(timer);
  const lines = [...new Set(samples.map((sample) => sample.line))];
  const pages = [...new Set(samples.map((sample) => sample.page))];
  console.log(JSON.stringify({
    samples: samples.length,
    lines,
    pages,
    transpose: [...new Set(samples.map((sample) => sample.transpose))],
    last: samples.at(-1),
  }));
}

if (mode === 'manual' && process.argv.includes('--play')) {
  await page.click('#page');
  const startPage = await page.evaluate(() => window.__stanza.pageStart);
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(280);
  }
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(280);
  await page.keyboard.press('ArrowUp');
  const end = await page.evaluate(() => window.__stanza);
  console.log(JSON.stringify({ startPage, page: end.pageStart, line: end.line, text: end.text, source: end.source }));
  if (shot) await page.screenshot({ path: shot.replace(/\.png$/, '-moved.png') });
}

if (!process.argv.includes('--hold')) await browser.close();
