import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppExifPayload,
  injectExifIntoWebp,
  buildAudioStickerMessage,
  verifyAudioStickerField26,
} from './audioStickerProto';

function makeMinimalSimpleWebp(): Buffer {
  // Minimal synthetic RIFF/WEBP with a dummy VP8L chunk (12 bytes payload)
  const vp8lData = Buffer.alloc(12, 0x2f);
  const vp8lHeader = Buffer.alloc(8);
  vp8lHeader.write('VP8L', 0, 4, 'ascii');
  vp8lHeader.writeUInt32LE(vp8lData.length, 4);

  const body = Buffer.concat([vp8lHeader, vp8lData]);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 4, 'ascii');
  riff.writeUInt32LE(4 + body.length, 4);
  riff.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([riff, body]);
}

test('buildWhatsAppExifPayload embeds UTF-8 JSON with valid TIFF length header', () => {
  const exif = buildWhatsAppExifPayload({
    packId: 'pack-123',
    packName: 'Beta Beats',
    author: 'Chamalsha Liyanage',
    emojis: ['🔊'],
  });

  assert.equal(exif.subarray(0, 4).toString('hex'), '49492a00');
  const declaredLen = exif.readUInt32LE(14);
  const jsonText = exif.subarray(22).toString('utf8');
  assert.equal(Buffer.byteLength(jsonText, 'utf8'), declaredLen);
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed['sticker-pack-name'], 'Beta Beats');
  assert.equal(parsed['sticker-pack-publisher'], 'Chamalsha Liyanage');
});

test('injectExifIntoWebp upgrades simple VP8L WebP to VP8X with EXIF bit and updates RIFF size', () => {
  const simpleWebp = makeMinimalSimpleWebp();
  const exif = buildWhatsAppExifPayload({
    packId: 'test-pack',
    packName: 'Test Pack',
    author: 'Tester',
    emojis: ['🎧'],
  });

  const withExif = injectExifIntoWebp(simpleWebp, exif, 512, 512);
  assert.equal(withExif.toString('ascii', 0, 4), 'RIFF');
  assert.equal(withExif.toString('ascii', 8, 12), 'WEBP');
  assert.equal(withExif.readUInt32LE(4), withExif.length - 8);
  assert.equal(withExif.toString('ascii', 12, 16), 'VP8X');
  // EXIF bit (0x08) and Alpha bit (0x10 for VP8L) must be set
  const vp8xFlags = withExif[20];
  assert.equal((vp8xFlags & 0x08) !== 0, true);
  assert.equal((vp8xFlags & 0x10) !== 0, true);
  assert.notEqual(withExif.indexOf(Buffer.from('EXIF', 'ascii')), -1);
});

test('buildAudioStickerMessage embeds AudioMessage inside StickerMessage protobuf field 26', () => {
  const waMsg = buildAudioStickerMessage({
    stickerMessage: {
      url: 'https://mmg.whatsapp.net/v/t62.15575-24/sample',
      directPath: '/v/t62.15575-24/sample',
      fileSha256: Buffer.alloc(32, 1),
      fileEncSha256: Buffer.alloc(32, 2),
      mediaKey: Buffer.alloc(32, 3),
      fileLength: 48120,
    },
    audioMessage: {
      url: 'https://mmg.whatsapp.net/v/t62.7117-24/sample-audio',
      directPath: '/v/t62.7117-24/sample-audio',
      fileSha256: Buffer.alloc(32, 4),
      fileEncSha256: Buffer.alloc(32, 5),
      mediaKey: Buffer.alloc(32, 6),
      fileLength: 18400,
      mimetype: 'audio/ogg; codecs=opus',
    },
    durationSec: 3.4,
    isAnimated: false,
    emojis: ['🔊'],
    waveform: [12, 44, 78, 92, 51, 20],
  });

  assert.ok(waMsg.stickerMessage);
  const inspection = verifyAudioStickerField26(waMsg.stickerMessage);
  assert.equal(inspection.hasField26Tag, true);
  assert.equal(inspection.audioSeconds, 3);
  assert.equal(inspection.audioMimetype, 'audio/ogg; codecs=opus');
});
