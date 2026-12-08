export type SourceMode = 'image-audio' | 'video' | 'record';
export type DeliveryMode = 'beta-field-26' | 'compat-pair';
export type CropMode = 'contain' | 'cover';
export type NavTab = 'studio' | 'link' | 'library';

export interface StickerRecord {
  id: string;
  title: string;
  packName: string;
  author: string;
  emoji: string;
  webpUrl: string;
  oggUrl: string;
  webpBytes: number;
  oggBytes: number;
  durationSec: number;
  isAnimated: boolean;
  waveform: number[];
  createdAt: string;
  sourceMode: SourceMode;
  sentCount: number;
}

export interface WhatsAppContact {
  jid: string;
  name: string;
  phone: string;
}

export interface WhatsAppConnectionState {
  status: 'disconnected' | 'connecting' | 'qr' | 'pairing' | 'connected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  user: {
    id: string;
    name: string;
    phone: string;
  } | null;
  errorMessage: string | null;
  recentChats: WhatsAppContact[];
  updatedAt: number;
}

export interface TrimRange {
  startSec: number;
  durationSec: number;
}

export interface ComplianceCheck {
  label: string;
  detail: string;
  passed: boolean;
}

export interface ComplianceReport {
  ok: boolean;
  checks: ComplianceCheck[];
}

export const MAX_STICKER_DURATION_SEC = 6;
export const MIN_STICKER_DURATION_SEC = 0.5;
export const MAX_ANIMATED_WEBP_BYTES = 500 * 1024;
export const MAX_STATIC_WEBP_BYTES = 100 * 1024;
export const MAX_AUDIO_OGG_BYTES = 256 * 1024;

export function clampTrimRange(
  startSec: number,
  durationSec: number,
  sourceDurationSec: number,
  maxDurationSec = MAX_STICKER_DURATION_SEC
): TrimRange {
  const safeSource = Number.isFinite(sourceDurationSec) && sourceDurationSec > 0
    ? sourceDurationSec
    : maxDurationSec;
  const effectiveMax = Math.min(maxDurationSec, Math.max(MIN_STICKER_DURATION_SEC, safeSource));

  const clampedDuration = roundTenth(
    Math.min(effectiveMax, Math.max(MIN_STICKER_DURATION_SEC, Number.isFinite(durationSec) ? durationSec : 3))
  );

  const maxStart = Math.max(0, roundTenth(safeSource - clampedDuration));
  const clampedStart = roundTenth(
    Math.min(maxStart, Math.max(0, Number.isFinite(startSec) ? startSec : 0))
  );

  return {
    startSec: clampedStart,
    durationSec: clampedDuration,
  };
}

export function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface NormalizedRecipient {
  ok: boolean;
  jid?: string;
  display?: string;
  error?: string;
}

export function normalizePhoneToJid(
  rawInput: string,
  selfJid?: string | null
): NormalizedRecipient {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter a recipient phone number with country code, or choose Message Yourself.',
    };
  }

  if (trimmed.toLowerCase() === 'self') {
    if (!selfJid) {
      return {
        ok: false,
        error: 'Link your WhatsApp device first to send to your own chat.',
      };
    }
    const baseUser = selfJid.split('@')[0].split(':')[0];
    const cleanSelfJid = `${baseUser}@s.whatsapp.net`;
    return {
      ok: true,
      jid: cleanSelfJid,
      display: `Message Yourself (+${baseUser})`,
    };
  }

  if (trimmed.endsWith('@s.whatsapp.net') || trimmed.endsWith('@g.us')) {
    const localPart = trimmed.split('@')[0].split(':')[0];
    if (!/^[0-9-]+$/.test(localPart)) {
      return {
        ok: false,
        error: 'Invalid WhatsApp chat identifier.',
      };
    }
    return {
      ok: true,
      jid: trimmed.endsWith('@g.us') ? trimmed : `${localPart}@s.whatsapp.net`,
      display: trimmed.endsWith('@g.us') ? `Group (${localPart})` : `+${localPart}`,
    };
  }

  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    return {
      ok: false,
      error: 'Phone number must include country code and contain 7 to 15 digits (e.g. +14155550199).',
    };
  }

  return {
    ok: true,
    jid: `${digitsOnly}@s.whatsapp.net`,
    display: `+${digitsOnly}`,
  };
}

export interface SanitizedPackMeta {
  packName: string;
  author: string;
  emoji: string;
}

export interface LocalNetworkInfo {
  port: number;
  localUrl: string;
  lanUrl: string | null;
  lanIp: string | null;
  lanQrDataUrl: string | null;
  ffmpegAvailable: boolean;
}

export function sanitizePackMetadata(
  packName: string,
  author: string,
  emoji: string
): SanitizedPackMeta {
  const cleanPack = (packName || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48) || 'VOXDROP Pack';
  const cleanAuthor = (author || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 48) || 'Chamalsha Liyanage';
  const cleanEmoji = (emoji || '').trim().slice(0, 8) || '🔊';
  return {
    packName: cleanPack,
    author: cleanAuthor,
    emoji: cleanEmoji,
  };
}

export function evaluateStickerCompliance(params: {
  webpBytes: number;
  oggBytes: number;
  durationSec: number;
  isAnimated: boolean;
}): ComplianceReport {
  const webpLimit = params.isAnimated ? MAX_ANIMATED_WEBP_BYTES : MAX_STATIC_WEBP_BYTES;
  const webpOk = params.webpBytes > 0 && params.webpBytes <= webpLimit;
  const oggOk = params.oggBytes > 0 && params.oggBytes <= MAX_AUDIO_OGG_BYTES;
  const durationOk =
    params.durationSec >= MIN_STICKER_DURATION_SEC &&
    params.durationSec <= MAX_STICKER_DURATION_SEC + 0.25;

  const checks: ComplianceCheck[] = [
    {
      label: params.isAnimated ? 'Animated WebP size' : 'Static WebP size',
      detail: `${formatBytes(params.webpBytes)} / ${formatBytes(webpLimit)} max`,
      passed: webpOk,
    },
    {
      label: 'Ogg/Opus audio size',
      detail: `${formatBytes(params.oggBytes)} / ${formatBytes(MAX_AUDIO_OGG_BYTES)} max`,
      passed: oggOk,
    },
    {
      label: 'Clip duration',
      detail: `${formatSeconds(params.durationSec)} / ${formatSeconds(MAX_STICKER_DURATION_SEC)} max`,
      passed: durationOk,
    },
  ];

  return {
    ok: checks.every((c) => c.passed),
    checks,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0.0s';
  return `${sec.toFixed(1)}s`;
}

export function formatPairingCode(code: string): string {
  const clean = (code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}
