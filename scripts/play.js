import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseMidi } from './midi.js';

export function playMidi(buffer, port = 17645) {
  const events = parseMidi(buffer);
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', async () => {
      const started = Date.now();
      for (const event of events) {
        const wait = event.sec * 1000 - (Date.now() - started);
        if (wait > 12) await new Promise((done) => setTimeout(done, wait));
        socket.write(Buffer.from(event.bytes));
      }
      setTimeout(() => {
        socket.end();
        resolve(events.at(-1)?.sec || 0);
      }, 600);
    });
    socket.on('error', reject);
  });
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === entry) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node scripts/play.js <file.mid>');
    process.exit(1);
  }
  playMidi(fs.readFileSync(file))
    .then((seconds) => console.log(`Played ${seconds.toFixed(1)}s`))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
