import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  buildWhatsAppExifPayload,
  injectExifIntoWebp,
} from './audioStickerProto';
import {
  clampTrimRange,
  sanitizePackMetadata,
  MAX_ANIMATED_WEBP_BYTES,
  MAX_STATIC_WEBP_BYTES,
  type CropMode,
  type SourceMode,
  type StickerRecord,
} from '../utils/stickerSpec';

const execFileAsync = promisify(execFile);

export const DATA_ROOT = path.resolve(process.cwd(), '.data');
export const STICKERS_DIR = path.resolve(DATA_ROOT, 'stickers');
export const STARTER_STICKERS_DIR = path.resolve(DATA_ROOT, 'starter-stickers');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveMediaBinary(envVar: string, baseName: 'ffmpeg' | 'ffprobe'): string {
  const fromEnv = process.env[envVar];
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();

  const exeName = process.platform === 'win32' ? `${baseName}.exe` : baseName;
  const adjacentPaths = [
    path.resolve(path.dirname(process.execPath), exeName),
    path.resolve(process.cwd(), exeName),
  ];
  for (const candidate of adjacentPaths) {
    if (fsSync.existsSync(candidate)) {
      return candidate;
    }
  }
  return baseName;
}

export const FFMPEG_BIN = resolveMediaBinary('FFMPEG_PATH', 'ffmpeg');
export const FFPROBE_BIN = resolveMediaBinary('FFPROBE_PATH', 'ffprobe');

// Strict server-side allowlist mapping preset IDs to non-AI graphic PNG sticker filenames
const PRESET_VISUAL_FILES: Record<string, string> = {
  'vinyl-drop': 'vinyl-drop.png',
  'cassette-rec': 'cassette-rec.png',
  'sound-on': 'sound-on.png',
};

function resolvePresetVisualPath(presetId: string): string | null {
  const fileName = PRESET_VISUAL_FILES[presetId];
  if (!fileName) return null;

  const candidates = [
    path.resolve(process.cwd(), 'src/assets/stickers', fileName),
    path.resolve(process.cwd(), 'dist/src/assets/stickers', fileName),
    path.resolve(STARTER_STICKERS_DIR, fileName),
  ];
  for (const candidate of candidates) {
    if (fsSync.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync(FFMPEG_BIN, ['-version']);
    return true;
  } catch {
    return false;
  }
}

export function isValidStickerId(id: string): boolean {
  return UUID_PATTERN.test(id);
}

export function resolveConfinedStickerPath(id: string, filename: 'sticker.webp' | 'audio.ogg' | 'meta.json'): string {
  if (!isValidStickerId(id)) {
    throw new Error('Invalid sticker ID.');
  }
  const target = path.resolve(STICKERS_DIR, id, filename);
  if (!target.startsWith(STICKERS_DIR + path.sep)) {
    throw new Error('Path traversal rejected.');
  }
  return target;
}

/**
 * Synthesizes crisp, musical 16-bit PCM WAV buffers for the 3 built-in starter sound presets
 * so users can build and preview genuine Ogg/Opus audio stickers immediately.
 */
function synthesizeStarterWav(presetId: string): Buffer {
  const sampleRate = 48000;
  let durationSec = 2.6;
  if (presetId === 'hype-horn') durationSec = 2.2;
  if (presetId === 'cozy-chime') durationSec = 2.8;

  const numSamples = Math.floor(sampleRate * durationSec);
  const pcm = Buffer.alloc(numSamples * 2);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    if (presetId === 'hype-horn') {
      // Energetic staccato triple synth brass blast
      const hit1 = t >= 0.05 && t < 0.25;
      const hit2 = t >= 0.3 && t < 0.5;
      const hit3 = t >= 0.55 && t < 1.85;
      const active = hit1 || hit2 || hit3;
      if (active) {
        const localT = hit1 ? t - 0.05 : hit2 ? t - 0.3 : t - 0.55;
        const hitDur = hit3 ? 1.3 : 0.2;
        const env = Math.min(1, localT / 0.015) * Math.max(0, 1 - Math.max(0, localT - (hitDur - 0.12)) / 0.12);
        const f1 = 440;
        const f2 = 554.37;
        const f3 = 659.25;
        const raw =
          0.45 * Math.sin(2 * Math.PI * f1 * t) +
          0.25 * Math.sin(2 * Math.PI * f1 * 2 * t) +
          0.3 * Math.sin(2 * Math.PI * f2 * t) +
          0.25 * Math.sin(2 * Math.PI * f3 * t) +
          0.12 * Math.sin(2 * Math.PI * f3 * 3 * t);
        sample = Math.tanh(raw * 1.4) * env * 0.68;
      }
    } else if (presetId === 'cozy-chime') {
      // Warm Rhodes-like ascending major 9th arpeggio
      const notes = [
        { freq: 392.0, start: 0.05 }, // G4
        { freq: 493.88, start: 0.28 }, // B4
        { freq: 587.33, start: 0.52 }, // D5
        { freq: 739.99, start: 0.78 }, // F#5
        { freq: 880.0, start: 1.05 }, // A5
      ];
      for (const note of notes) {
        if (t >= note.start) {
          const dt = t - note.start;
          const env = Math.min(1, dt / 0.012) * Math.exp(-dt * 2.1);
          sample +=
            env *
            (0.28 * Math.sin(2 * Math.PI * note.freq * dt) +
              0.08 * Math.sin(2 * Math.PI * note.freq * 2 * dt));
        }
      }
      sample = Math.tanh(sample) * 0.75;
    } else {
      // Default 'lo-fi-groove': bouncy bass + chord pluck groove
      const beat = t % 0.6;
      const kickEnv = Math.exp(-beat * 18);
      const kickFreq = 58 + 90 * Math.exp(-beat * 34);
      const kick = Math.sin(2 * Math.PI * kickFreq * beat) * kickEnv * 0.55;

      const chordNotes = t < 1.2 ? [261.63, 329.63, 392.0, 493.88] : [293.66, 349.23, 440.0, 523.25];
      const chordPos = t % 1.2;
      const chordEnv = Math.min(1, chordPos / 0.02) * Math.exp(-chordPos * 2.2);
      let chord = 0;
      for (const freq of chordNotes) {
        chord += Math.sin(2 * Math.PI * freq * t) * 0.14;
      }
      const tailFade = Math.min(1, Math.max(0, (durationSec - t) / 0.25));
      sample = Math.tanh((kick + chord * chordEnv) * 1.1) * tailFade * 0.78;
    }

    const int16 = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    pcm.writeInt16LE(int16, i * 2);
  }

  // Standard 44-byte RIFF/WAVE PCM header
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  header.writeUInt16LE(2, 32); // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

async function probeMediaInfo(filePath: string): Promise<{ durationSec: number; hasAudio: boolean; isAnimated: boolean }> {
  try {
    const { stdout } = await execFileAsync(FFPROBE_BIN, [
      '-v', 'error',
      '-show_entries', 'format=duration:stream=codec_type,nb_frames,r_frame_rate',
      '-of', 'json',
      filePath,
    ]);
    const parsed = JSON.parse(stdout || '{}');
    const durationSec = Number(parsed?.format?.duration || 0);
    const streams: Array<{ codec_type?: string; nb_frames?: string }> = parsed?.streams || [];
    const hasAudio = streams.some((s) => s.codec_type === 'audio');
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const nbFrames = Number(videoStream?.nb_frames || 0);
    const isAnimated = Boolean(videoStream && (nbFrames > 1 || durationSec > 0.3));
    return {
      durationSec: Number.isFinite(durationSec) ? durationSec : 0,
      hasAudio,
      isAnimated,
    };
  } catch {
    return { durationSec: 0, hasAudio: false, isAnimated: false };
  }
}

async function computeWaveformFromAudio(audioPath: string, bars = 48): Promise<number[]> {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG_BIN,
      ['-i', audioPath, '-ac', '1', '-ar', '4000', '-f', 's16le', '-'],
      { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 }
    );
    const raw = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
    const totalSamples = Math.floor(raw.length / 2);
    if (totalSamples < bars) {
      return Array.from({ length: bars }, (_, idx) => Math.round(25 + 45 * Math.abs(Math.sin(idx * 0.45))));
    }
    const chunkSize = Math.floor(totalSamples / bars);
    const amplitudes: number[] = [];
    let maxRms = 1;

    for (let b = 0; b < bars; b++) {
      let sumSq = 0;
      const start = b * chunkSize;
      for (let j = 0; j < chunkSize; j++) {
        const sample = raw.readInt16LE((start + j) * 2);
        sumSq += sample * sample;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, chunkSize));
      amplitudes.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    return amplitudes.map((amp) => Math.max(8, Math.min(100, Math.round((amp / maxRms) * 100))));
  } catch {
    return Array.from({ length: bars }, (_, idx) => Math.round(28 + 48 * Math.abs(Math.sin(idx * 0.4))));
  }
}

function buildVisualFilter(cropMode: CropMode, removeWhiteBg: boolean, isAnimated: boolean, fps = 12): string {
  const filters: string[] = [];
  if (isAnimated) {
    filters.push(`fps=${fps}`);
  }
  if (cropMode === 'cover') {
    filters.push('scale=512:512:force_original_aspect_ratio=increase,crop=512:512');
  } else {
    filters.push('scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000');
  }
  if (removeWhiteBg) {
    filters.push('format=rgba,colorkey=0xffffff:0.12:0.06');
  } else {
    filters.push('format=rgba');
  }
  return filters.join(',');
}

export interface ProcessStickerInput {
  mode: SourceMode;
  visualFile?: { buffer: Buffer; originalname: string; mimetype: string };
  audioFile?: { buffer: Buffer; originalname: string; mimetype: string };
  presetVisualId?: string;
  presetAudioId?: string;
  title?: string;
  packName: string;
  author: string;
  emoji: string;
  trimStartSec: number;
  trimDurationSec: number;
  cropMode: CropMode;
  removeWhiteBg: boolean;
  normalizeAudio: boolean;
}

export async function processAudioSticker(input: ProcessStickerInput): Promise<StickerRecord> {
  await fs.mkdir(STICKERS_DIR, { recursive: true });
  const id = crypto.randomUUID();
  const workDir = path.resolve(STICKERS_DIR, id);
  const tmpDir = path.resolve(DATA_ROOT, 'tmp', id);
  await fs.mkdir(workDir, { recursive: true });
  await fs.mkdir(tmpDir, { recursive: true });

  const meta = sanitizePackMetadata(input.packName, input.author, input.emoji);

  try {
    // 1. Resolve visual input file safely
    let visualInputPath: string;
    let visualIsVideoOrGif = false;

    if (input.visualFile) {
      const safeExt = path.extname(input.visualFile.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 8) || '.bin';
      visualInputPath = path.resolve(tmpDir, `visual${safeExt}`);
      await fs.writeFile(visualInputPath, input.visualFile.buffer);
      visualIsVideoOrGif =
        input.mode === 'video' ||
        input.visualFile.mimetype.startsWith('video/') ||
        input.visualFile.mimetype === 'image/gif' ||
        safeExt.toLowerCase() === '.gif';
    } else if (input.presetVisualId) {
      const resolvedPreset = resolvePresetVisualPath(input.presetVisualId);
      if (!resolvedPreset) {
        throw new Error('Select a starter visual or upload an image or video first.');
      }
      visualInputPath = resolvedPreset;
      visualIsVideoOrGif = false;
    } else {
      throw new Error('Select a starter visual or upload an image or video first.');
    }

    // 2. Resolve audio input file safely
    let audioInputPath: string;
    if (input.mode === 'video' && input.visualFile && !input.audioFile) {
      // Extract audio directly from the uploaded video
      const probe = await probeMediaInfo(visualInputPath);
      if (!probe.hasAudio) {
        throw new Error('The uploaded video does not contain an audio track. Upload an audio clip or switch to Image + Audio mode.');
      }
      audioInputPath = visualInputPath;
    } else if (input.audioFile) {
      const safeExt = path.extname(input.audioFile.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 8) || '.audio';
      audioInputPath = path.resolve(tmpDir, `audio${safeExt}`);
      await fs.writeFile(audioInputPath, input.audioFile.buffer);
    } else if (input.presetAudioId) {
      const wavBuf = synthesizeStarterWav(input.presetAudioId);
      audioInputPath = path.resolve(tmpDir, 'starter.wav');
      await fs.writeFile(audioInputPath, wavBuf);
    } else {
      throw new Error('Provide an audio file, record a voice clip, or choose a built-in sound.');
    }

    // 3. Probe media durations and clamp trim range
    const audioProbe = await probeMediaInfo(audioInputPath);
    const visualProbe = visualIsVideoOrGif ? await probeMediaInfo(visualInputPath) : { durationSec: 0, hasAudio: false, isAnimated: false };
    const isAnimated = visualIsVideoOrGif && visualProbe.isAnimated;

    const sourceDuration = audioProbe.durationSec > 0 ? audioProbe.durationSec : 6;
    const trim = clampTrimRange(input.trimStartSec, input.trimDurationSec, sourceDuration);

    // 4. Encode 512x512 WebP (static or animated) with automatic quality fit under WhatsApp limits
    const rawWebpPath = path.resolve(tmpDir, 'raw.webp');
    const targetMaxWebp = isAnimated ? MAX_ANIMATED_WEBP_BYTES : MAX_STATIC_WEBP_BYTES;
    const qualitySteps = isAnimated ? [68, 52, 38, 28] : [85, 72, 58];
    const fpsSteps = isAnimated ? [12, 10, 8, 8] : [1];

    let webpBuffer: Buffer | null = null;
    for (let attempt = 0; attempt < qualitySteps.length; attempt++) {
      const q = qualitySteps[attempt];
      const fps = fpsSteps[attempt];
      const vf = buildVisualFilter(input.cropMode, input.removeWhiteBg, isAnimated, fps);

      const args: string[] = ['-y'];
      if (isAnimated) {
        args.push('-ss', String(trim.startSec), '-t', String(trim.durationSec));
      }
      args.push('-i', visualInputPath, '-vf', vf, '-vcodec', 'libwebp', '-lossless', '0', '-compression_level', '4', '-q:v', String(q));
      if (isAnimated) {
        args.push('-loop', '0', '-preset', 'default', '-an', '-vsync', '0');
      } else {
        args.push('-frames:v', '1');
      }
      args.push(rawWebpPath);

      await execFileAsync(FFMPEG_BIN, args);
      const candidate = await fs.readFile(rawWebpPath);
      webpBuffer = candidate;
      if (candidate.length <= targetMaxWebp) {
        break;
      }
    }

    if (!webpBuffer) {
      throw new Error('Failed to encode WebP sticker visual.');
    }

    // 5. Inject WhatsApp Sticker EXIF metadata into the WebP container
    const exifPayload = buildWhatsAppExifPayload({
      packId: `voxdrop.${id.slice(0, 8)}`,
      packName: meta.packName,
      author: meta.author,
      emojis: [meta.emoji],
    });
    const finalWebpBuffer = injectExifIntoWebp(webpBuffer, exifPayload, 512, 512);
    const finalWebpPath = resolveConfinedStickerPath(id, 'sticker.webp');
    await fs.writeFile(finalWebpPath, finalWebpBuffer);

    // 6. Encode trimmed mono 48kHz Ogg/Opus audio track
    const finalOggPath = resolveConfinedStickerPath(id, 'audio.ogg');
    const audioArgs: string[] = [
      '-y',
      '-ss', String(trim.startSec),
      '-t', String(trim.durationSec),
      '-i', audioInputPath,
      '-vn',
      '-ac', '1',
      '-ar', '48000',
    ];
    if (input.normalizeAudio) {
      audioArgs.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11');
    }
    audioArgs.push('-c:a', 'libopus', '-b:a', '32k', '-vbr', 'on', '-application', 'audio', finalOggPath);

    await execFileAsync(FFMPEG_BIN, audioArgs);

    const oggStat = await fs.stat(finalOggPath);
    const finalAudioProbe = await probeMediaInfo(finalOggPath);
    const waveform = await computeWaveformFromAudio(finalOggPath, 48);

    const cleanTitle =
      (input.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48) ||
      `${meta.packName} #${id.slice(0, 4).toUpperCase()}`;

    const record: StickerRecord = {
      id,
      title: cleanTitle,
      packName: meta.packName,
      author: meta.author,
      emoji: meta.emoji,
      webpUrl: `/api/stickers/files/${id}/webp`,
      oggUrl: `/api/stickers/files/${id}/ogg`,
      webpBytes: finalWebpBuffer.length,
      oggBytes: oggStat.size,
      durationSec: Number((finalAudioProbe.durationSec || trim.durationSec).toFixed(1)),
      isAnimated,
      waveform,
      createdAt: new Date().toISOString(),
      sourceMode: input.mode,
      sentCount: 0,
    };

    const metaPath = resolveConfinedStickerPath(id, 'meta.json');
    await fs.writeFile(metaPath, JSON.stringify(record, null, 2), 'utf8');
    return record;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function listStoredStickers(): Promise<StickerRecord[]> {
  try {
    await fs.mkdir(STICKERS_DIR, { recursive: true });
    const entries = await fs.readdir(STICKERS_DIR, { withFileTypes: true });
    const records: StickerRecord[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !isValidStickerId(entry.name)) continue;
      try {
        const metaPath = resolveConfinedStickerPath(entry.name, 'meta.json');
        const raw = await fs.readFile(metaPath, 'utf8');
        records.push(JSON.parse(raw) as StickerRecord);
      } catch {
        // Skip incomplete folders
      }
    }
    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function readStoredStickerMeta(id: string): Promise<StickerRecord | null> {
  if (!isValidStickerId(id)) return null;
  try {
    const metaPath = resolveConfinedStickerPath(id, 'meta.json');
    const raw = await fs.readFile(metaPath, 'utf8');
    return JSON.parse(raw) as StickerRecord;
  } catch {
    return null;
  }
}

export async function incrementStickerSentCount(id: string): Promise<StickerRecord | null> {
  const existing = await readStoredStickerMeta(id);
  if (!existing) return null;
  const updated: StickerRecord = {
    ...existing,
    sentCount: (existing.sentCount || 0) + 1,
  };
  const metaPath = resolveConfinedStickerPath(id, 'meta.json');
  await fs.writeFile(metaPath, JSON.stringify(updated, null, 2), 'utf8');
  return updated;
}

export async function deleteStoredSticker(id: string): Promise<boolean> {
  if (!isValidStickerId(id)) return false;
  const dir = path.resolve(STICKERS_DIR, id);
  if (!dir.startsWith(STICKERS_DIR + path.sep)) return false;
  await fs.rm(dir, { recursive: true, force: true });
  return true;
}
