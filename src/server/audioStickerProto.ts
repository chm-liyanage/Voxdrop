import { proto } from '@whiskeysockets/baileys';

export interface WhatsAppExifOptions {
  packId: string;
  packName: string;
  author: string;
  emojis: string[];
}

/**
 * Builds the binary TIFF/EXIF payload recognized by WhatsApp for sticker pack metadata.
 */
export function buildWhatsAppExifPayload(options: WhatsAppExifOptions): Buffer {
  const jsonPayload = JSON.stringify({
    'sticker-pack-id': options.packId,
    'sticker-pack-name': options.packName,
    'sticker-pack-publisher': options.author,
    emojis: options.emojis.length > 0 ? options.emojis : ['🔊'],
  });

  const jsonBuffer = Buffer.from(jsonPayload, 'utf8');
  const exifHeader = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, // Little-endian TIFF header
    0x08, 0x00, 0x00, 0x00, // Offset to first IFD
    0x01, 0x00,             // Number of directory entries (1)
    0x41, 0x57,             // Tag 0x5741 (WhatsApp Sticker EXIF)
    0x07, 0x00,             // Type: UNDEFINED
    0x00, 0x00, 0x00, 0x00, // Count (filled below with jsonBuffer.length)
    0x16, 0x00, 0x00, 0x00, // Offset to JSON data (22 bytes)
  ]);

  exifHeader.writeUInt32LE(jsonBuffer.length, 14);
  return Buffer.concat([exifHeader, jsonBuffer]);
}

function makeRiffChunk(fourCC: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(fourCC, 0, 4, 'ascii');
  header.writeUInt32LE(payload.length, 4);
  const pad = payload.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  return Buffer.concat([header, payload, pad]);
}

/**
 * Injects a WhatsApp EXIF chunk into any valid RIFF/WEBP image (static or animated).
 * Upgrades simple VP8/VP8L containers to VP8X with the EXIF flag bit (0x08) set.
 */
export function injectExifIntoWebp(
  webpBuffer: Buffer,
  exifPayload: Buffer,
  canvasWidth = 512,
  canvasHeight = 512
): Buffer {
  if (
    webpBuffer.length < 12 ||
    webpBuffer.toString('ascii', 0, 4) !== 'RIFF' ||
    webpBuffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    throw new Error('Input buffer is not a valid RIFF/WEBP container.');
  }

  const chunks: Array<{ fourCC: string; data: Buffer }> = [];
  let offset = 12;
  while (offset + 8 <= webpBuffer.length) {
    const fourCC = webpBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = webpBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(dataStart + chunkSize, webpBuffer.length);
    const data = webpBuffer.subarray(dataStart, dataEnd);
    if (fourCC !== 'EXIF') {
      chunks.push({ fourCC, data: Buffer.from(data) });
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  const hasVp8x = chunks.length > 0 && chunks[0].fourCC === 'VP8X';
  if (hasVp8x) {
    // Ensure EXIF bit (0x08) is set on VP8X feature flags byte
    chunks[0].data[0] = chunks[0].data[0] | 0x08;
  } else {
    // Upgrade simple VP8 / VP8L container to extended VP8X
    const vp8xPayload = Buffer.alloc(10, 0);
    const hasAlpha = chunks.some((c) => c.fourCC === 'VP8L' || c.fourCC === 'ALPH');
    const flags = 0x08 | (hasAlpha ? 0x10 : 0x00);
    vp8xPayload[0] = flags;
    const wMinus1 = Math.max(0, Math.min(0xffffff, canvasWidth - 1));
    const hMinus1 = Math.max(0, Math.min(0xffffff, canvasHeight - 1));
    vp8xPayload[4] = wMinus1 & 0xff;
    vp8xPayload[5] = (wMinus1 >> 8) & 0xff;
    vp8xPayload[6] = (wMinus1 >> 16) & 0xff;
    vp8xPayload[7] = hMinus1 & 0xff;
    vp8xPayload[8] = (hMinus1 >> 8) & 0xff;
    vp8xPayload[9] = (hMinus1 >> 16) & 0xff;
    chunks.unshift({ fourCC: 'VP8X', data: vp8xPayload });
  }

  chunks.push({ fourCC: 'EXIF', data: exifPayload });

  const body = Buffer.concat(chunks.map((c) => makeRiffChunk(c.fourCC, c.data)));
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 4, 'ascii');
  riffHeader.writeUInt32LE(4 + body.length, 4);
  riffHeader.write('WEBP', 8, 4, 'ascii');

  return Buffer.concat([riffHeader, body]);
}

export interface AudioStickerBuildParams {
  stickerMessage: proto.Message.IStickerMessage;
  audioMessage: proto.Message.IAudioMessage;
  durationSec: number;
  isAnimated: boolean;
  emojis?: string[];
  waveform?: number[];
  accessibilityLabel?: string;
}

/**
 * Constructs a native WhatsApp Beta Audio Sticker message payload by embedding
 * the encrypted Ogg/Opus AudioMessage into StickerMessage field 26 (`audioMessage`).
 */
export function buildAudioStickerMessage(
  params: AudioStickerBuildParams
): proto.IMessage {
  const waveformBytes =
    params.waveform && params.waveform.length > 0
      ? new Uint8Array(
          params.waveform.slice(0, 64).map((v) => Math.max(0, Math.min(100, Math.round(v))))
        )
      : undefined;

  const embeddedAudio: proto.Message.IAudioMessage = {
    ...params.audioMessage,
    mimetype: params.audioMessage.mimetype || 'audio/ogg; codecs=opus',
    seconds: Math.max(1, Math.round(params.durationSec)),
    ptt: false,
    ...(waveformBytes ? { waveform: waveformBytes } : {}),
  };

  const combinedSticker: proto.Message.IStickerMessage = {
    ...params.stickerMessage,
    mimetype: 'image/webp',
    width: 512,
    height: 512,
    isAnimated: params.isAnimated,
    stickerSentTs: Date.now(),
    emojis: params.emojis && params.emojis.length > 0 ? params.emojis.join('') : '🔊',
    accessibilityLabel: params.accessibilityLabel || 'Audio sticker',
    audioMessage: embeddedAudio,
  };

  return {
    stickerMessage: combinedSticker,
  };
}

/**
 * Verifies that an encoded StickerMessage protobuf contains wire field 26 (tag 0xd2 0x01)
 * and decodes back with its nested audioMessage intact.
 */
export function verifyAudioStickerField26(stickerMessage: proto.Message.IStickerMessage): {
  hasField26Tag: boolean;
  encodedBytes: number;
  audioSeconds: number;
  audioMimetype: string;
} {
  const encoded = Buffer.from(
    proto.Message.StickerMessage.encode(
      proto.Message.StickerMessage.create(stickerMessage)
    ).finish()
  );

  // Protobuf wire tag for field 26, wire type 2 (length-delimited): (26 << 3) | 2 = 210 = 0xd2 0x01
  const field26Tag = Buffer.from([0xd2, 0x01]);
  const hasField26Tag = encoded.indexOf(field26Tag) !== -1;
  const decoded = proto.Message.StickerMessage.decode(encoded);

  return {
    hasField26Tag,
    encodedBytes: encoded.length,
    audioSeconds: Number(decoded.audioMessage?.seconds || 0),
    audioMimetype: String(decoded.audioMessage?.mimetype || ''),
  };
}
