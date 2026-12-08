export interface VisualPreset {
  id: string;
  label: string;
  subtitle: string;
  imageUrl: string;
  defaultEmoji: string;
  defaultAudioId: string;
}

export interface AudioPreset {
  id: string;
  label: string;
  durationSec: number;
  summary: string;
  waveform: number[];
}

export const VISUAL_PRESETS: VisualPreset[] = [
  {
    id: 'vinyl-drop',
    label: 'Bass Drop',
    subtitle: '33 RPM vinyl badge',
    imageUrl: '/src/assets/stickers/vinyl-drop.png',
    defaultEmoji: '💿',
    defaultAudioId: 'lo-fi-groove',
  },
  {
    id: 'cassette-rec',
    label: 'Vox Tape',
    subtitle: 'C-60 deck sticker',
    imageUrl: '/src/assets/stickers/cassette-rec.png',
    defaultEmoji: '📼',
    defaultAudioId: 'cozy-chime',
  },
  {
    id: 'sound-on',
    label: 'Sound On',
    subtitle: 'Equalizer badge',
    imageUrl: '/src/assets/stickers/sound-on.png',
    defaultEmoji: '🔊',
    defaultAudioId: 'hype-horn',
  },
];

export const AUDIO_PRESETS: AudioPreset[] = [
  {
    id: 'lo-fi-groove',
    label: 'Sub Bass Loop',
    durationSec: 2.6,
    summary: 'Deep kick & dark chord pluck',
    waveform: [
      82, 54, 34, 48, 62, 41, 26, 22, 86, 58, 36, 52, 68, 44, 28, 24,
      90, 62, 40, 56, 72, 48, 32, 26, 84, 54, 38, 50, 64, 42, 28, 20,
      78, 50, 32, 46, 58, 38, 24, 18, 64, 42, 28, 22, 18, 14, 10, 8,
    ],
  },
  {
    id: 'hype-horn',
    label: 'Triple Synth Horn',
    durationSec: 2.2,
    summary: 'Punchy celebratory brass blast',
    waveform: [
      12, 88, 94, 86, 40, 12, 90, 96, 88, 42, 14, 92, 98, 96, 94, 92,
      90, 88, 86, 84, 82, 80, 78, 76, 74, 72, 70, 68, 66, 64, 62, 60,
      56, 52, 48, 44, 40, 36, 32, 28, 24, 18, 14, 10, 8, 8, 8, 8,
    ],
  },
  {
    id: 'cozy-chime',
    label: 'Analog Keys',
    durationSec: 2.8,
    summary: 'Electric piano tape arpeggio',
    waveform: [
      16, 48, 42, 34, 28, 62, 54, 44, 36, 74, 66, 56, 46, 84, 74, 64,
      54, 92, 82, 72, 64, 58, 52, 48, 44, 40, 36, 33, 30, 28, 25, 23,
      21, 19, 17, 16, 14, 13, 12, 11, 10, 9, 9, 8, 8, 8, 8, 8,
    ],
  },
];

export const QUICK_EMOJIS = ['🔊', '💿', '📼', '🎧', '🔥', '🎵', '⚡', '👏'];
