import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTrimRange,
  normalizePhoneToJid,
  sanitizePackMetadata,
  evaluateStickerCompliance,
  formatBytes,
  formatPairingCode,
} from './stickerSpec';

test('clampTrimRange clamps start and duration within source and max sticker length', () => {
  const result = clampTrimRange(8, 10, 12, 6);
  assert.deepEqual(result, { startSec: 6, durationSec: 6 });

  const shortSource = clampTrimRange(1, 5, 2.5, 6);
  assert.deepEqual(shortSource, { startSec: 0, durationSec: 2.5 });

  const negative = clampTrimRange(-3, 0.1, 10, 6);
  assert.deepEqual(negative, { startSec: 0, durationSec: 0.5 });
});

test('normalizePhoneToJid formats international numbers and self chat safely', () => {
  const intl = normalizePhoneToJid('+1 (415) 555-0199');
  assert.equal(intl.ok, true);
  assert.equal(intl.jid, '14155550199@s.whatsapp.net');

  const selfOk = normalizePhoneToJid('self', '94771234567:12@s.whatsapp.net');
  assert.equal(selfOk.ok, true);
  assert.equal(selfOk.jid, '94771234567@s.whatsapp.net');

  const selfUnlinked = normalizePhoneToJid('self', null);
  assert.equal(selfUnlinked.ok, false);

  const tooShort = normalizePhoneToJid('12345');
  assert.equal(tooShort.ok, false);

  const empty = normalizePhoneToJid('   ');
  assert.equal(empty.ok, false);
});

test('sanitizePackMetadata applies sensible defaults and trims control chars', () => {
  const fallback = sanitizePackMetadata('', '  ', '');
  assert.equal(fallback.packName, 'VOXDROP Pack');
  assert.equal(fallback.author, 'Chamalsha Liyanage');
  assert.equal(fallback.emoji, '🔊');

  const cleaned = sanitizePackMetadata('  Party\nHits  ', 'DJ\tWave', '🎵');
  assert.equal(cleaned.packName, 'Party Hits');
  assert.equal(cleaned.author, 'DJ Wave');
  assert.equal(cleaned.emoji, '🎵');
});

test('evaluateStickerCompliance enforces animated vs static WebP and duration budgets', () => {
  const staticPass = evaluateStickerCompliance({
    webpBytes: 64 * 1024,
    oggBytes: 24 * 1024,
    durationSec: 3.2,
    isAnimated: false,
  });
  assert.equal(staticPass.ok, true);

  const staticTooBig = evaluateStickerCompliance({
    webpBytes: 180 * 1024,
    oggBytes: 24 * 1024,
    durationSec: 3.2,
    isAnimated: false,
  });
  assert.equal(staticTooBig.ok, false);

  const animPass = evaluateStickerCompliance({
    webpBytes: 340 * 1024,
    oggBytes: 42 * 1024,
    durationSec: 5.5,
    isAnimated: true,
  });
  assert.equal(animPass.ok, true);
});

test('formatBytes and formatPairingCode format outputs cleanly', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatPairingCode('abcd1234'), 'ABCD-1234');
});
