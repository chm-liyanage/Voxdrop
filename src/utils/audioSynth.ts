/**
 * Decodes an uploaded or recorded audio/video file in the browser to extract
 * its duration and a normalized 48-bar waveform for the interactive trimmer.
 */
export async function analyzeAudioBlob(blob: Blob, bars = 48): Promise<{
  durationSec: number;
  waveform: number[];
}> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const chunkSize = Math.max(1, Math.floor(channelData.length / bars));
    const rmsValues: number[] = [];
    let maxRms = 0.001;

    for (let b = 0; b < bars; b++) {
      let sum = 0;
      const start = b * chunkSize;
      const end = Math.min(channelData.length, start + chunkSize);
      for (let i = start; i < end; i++) {
        sum += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sum / Math.max(1, end - start));
      rmsValues.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    const waveform = rmsValues.map((val) =>
      Math.max(10, Math.min(100, Math.round((val / maxRms) * 100)))
    );

    return {
      durationSec: Math.max(0.5, Number(audioBuffer.duration.toFixed(1))),
      waveform,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Generates an in-memory WAV Blob matching the server's starter presets
 * so users can audition starter sounds cleanly in the Studio before building.
 */
export function buildPreviewStarterWavBlob(presetId: string): Blob {
  const sampleRate = 24000;
  const durationSec = presetId === 'hype-horn' ? 2.2 : presetId === 'cozy-chime' ? 2.8 : 2.6;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    if (presetId === 'hype-horn') {
      const hit1 = t >= 0.05 && t < 0.25;
      const hit2 = t >= 0.3 && t < 0.5;
      const hit3 = t >= 0.55 && t < 1.85;
      if (hit1 || hit2 || hit3) {
        const localT = hit1 ? t - 0.05 : hit2 ? t - 0.3 : t - 0.55;
        const hitDur = hit3 ? 1.3 : 0.2;
        const env = Math.min(1, localT / 0.015) * Math.max(0, 1 - Math.max(0, localT - (hitDur - 0.12)) / 0.12);
        const raw =
          0.45 * Math.sin(2 * Math.PI * 440 * t) +
          0.25 * Math.sin(2 * Math.PI * 880 * t) +
          0.3 * Math.sin(2 * Math.PI * 554.37 * t) +
          0.25 * Math.sin(2 * Math.PI * 659.25 * t);
        sample = Math.tanh(raw * 1.4) * env * 0.65;
      }
    } else if (presetId === 'cozy-chime') {
      const notes = [
        { freq: 392.0, start: 0.05 },
        { freq: 493.88, start: 0.28 },
        { freq: 587.33, start: 0.52 },
        { freq: 739.99, start: 0.78 },
        { freq: 880.0, start: 1.05 },
      ];
      for (const note of notes) {
        if (t >= note.start) {
          const dt = t - note.start;
          const env = Math.min(1, dt / 0.012) * Math.exp(-dt * 2.1);
          sample += env * (0.28 * Math.sin(2 * Math.PI * note.freq * dt) + 0.08 * Math.sin(2 * Math.PI * note.freq * 2 * dt));
        }
      }
      sample = Math.tanh(sample) * 0.72;
    } else {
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
      sample = Math.tanh((kick + chord * chordEnv) * 1.1) * tailFade * 0.75;
    }

    const int16 = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    view.setInt16(44 + i * 2, int16, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
