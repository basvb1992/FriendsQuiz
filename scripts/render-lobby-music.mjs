import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Original 8-bar Roundmates loop, synthesized locally without third-party recordings.
const rate = 22050, seconds = 16;
const samples = new Float64Array(rate * seconds);
const chords = [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 52]];
const melody = [72, 76, 74, 79, 76, 71, 74, 72, 69, 72, 76, 74, 72, 67, 69, 71];
function note(midi, start, duration, level) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  for (let index = 0; index < duration * rate && start * rate + index < samples.length; index++) {
    const time = index / rate;
    const envelope = Math.min(1, time / .025) * Math.max(0, 1 - time / duration) ** 2;
    const tone = Math.sin(2 * Math.PI * frequency * time) + .15 * Math.sin(4 * Math.PI * frequency * time);
    samples[Math.round(start * rate) + index] += tone * envelope * level;
  }
}
for (let bar = 0; bar < 8; bar++) {
  const chord = chords[bar % chords.length];
  chord.forEach((midi, index) => note(midi + 12, bar * 2 + index * .04, 1.7, .055));
  for (let beat = 0; beat < 4; beat++) note(chord[beat % 2 === 0 ? 0 : 2], bar * 2 + beat * .5, .35, .1);
  for (let step = 0; step < 4; step++) note(melody[(bar * 4 + step) % melody.length], bar * 2 + step * .5 + .125, .35, .11);
}
const wav = Buffer.alloc(44 + samples.length * 2);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(samples.length * 2, 40);
samples.forEach((sample, index) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + index * 2));
const folder = fileURLToPath(new URL('../client/public/music/', import.meta.url));
mkdirSync(folder, { recursive: true });
writeFileSync(fileURLToPath(new URL('../client/public/music/at-the-table.wav', import.meta.url)), wav);
console.log('Rendered original Roundmates lobby loop: 16 seconds, mono PCM WAV.');
