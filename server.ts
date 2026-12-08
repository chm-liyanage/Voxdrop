import 'dotenv/config';
import express from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import multer from 'multer';
import QRCode from 'qrcode';
import {
  STARTER_STICKERS_DIR,
  checkFfmpegAvailable,
  deleteStoredSticker,
  incrementStickerSentCount,
  isValidStickerId,
  listStoredStickers,
  processAudioSticker,
  readStoredStickerMeta,
  resolveConfinedStickerPath,
} from './src/server/mediaProcessor';
import { whatsappManager } from './src/server/whatsappManager';
import {
  normalizePhoneToJid,
  type CropMode,
  type DeliveryMode,
  type SourceMode,
} from './src/utils/stickerSpec';

const parsedPort = Number(process.env.PORT || 3000);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_SEA_BUNDLE = process.env.VOXDROP_SEA_BUNDLE === '1';

type EmbeddedAssetMap = Record<string, { mime: string; b64: string }>;

async function loadSeaEmbeddedAssets(): Promise<EmbeddedAssetMap | null> {
  try {
    const sea = await import('node:sea');
    if (typeof sea.isSea !== 'function' || !sea.isSea()) {
      return null;
    }
    const raw = sea.getAsset('assets.json', 'utf8');
    const parsed = JSON.parse(raw) as EmbeddedAssetMap;

    // Extract starter sticker PNGs to disk so FFmpeg can read them in standalone .exe mode
    const starterEntries = Object.entries(parsed).filter(([key]) =>
      key.startsWith('/src/assets/stickers/') && key.endsWith('.png')
    );
    if (starterEntries.length > 0) {
      await fs.mkdir(STARTER_STICKERS_DIR, { recursive: true });
      for (const [key, asset] of starterEntries) {
        const fileName = path.basename(key);
        const dest = path.resolve(STARTER_STICKERS_DIR, fileName);
        await fs.writeFile(dest, Buffer.from(asset.b64, 'base64'));
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function detectLocalLanIp(): string | null {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];
  for (const name of Object.keys(nets)) {
    const entries = nets[name] || [];
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push(net.address);
      }
    }
  }
  // Prefer home/office Wi-Fi private subnets over link-local (169.254.x.x)
  const preferred = candidates.find(
    (ip) =>
      ip.startsWith('192.168.') ||
      ip.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
  return preferred || candidates.find((ip) => !ip.startsWith('169.254.')) || candidates[0] || null;
}

function openLocalBrowserOnceReady(localUrl: string, isSeaRuntime: boolean) {
  if (process.env.NO_OPEN === '1') return;
  if (!isSeaRuntime && process.env.AUTO_OPEN !== '1') return;
  try {
    if (process.platform === 'win32') {
      execFile('rundll32', ['url.dll,FileProtocolHandler', localUrl], () => {});
    } else if (process.platform === 'darwin') {
      execFile('open', [localUrl], () => {});
    } else if (process.platform === 'linux') {
      execFile('xdg-open', [localUrl], () => {});
    }
  } catch {
    // Headless or restricted environments can simply open the printed URL manually
  }
}

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max per media file
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase().split(';')[0].trim();
    if (
      ALLOWED_UPLOAD_MIMES.has(mime) ||
      mime.startsWith('image/') ||
      mime.startsWith('audio/') ||
      mime.startsWith('video/')
    ) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

async function startServer() {
  const seaAssets = await loadSeaEmbeddedAssets();
  const isSeaRuntime = seaAssets !== null;
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: isSeaRuntime ? 'standalone-exe' : IS_PROD ? 'production' : 'development' });
  });

  app.get('/voxdrop-intro.html', (_req, res) => {
    if (seaAssets && seaAssets['/voxdrop-intro.html']) {
      res.setHeader('Content-Type', seaAssets['/voxdrop-intro.html'].mime);
      res.send(Buffer.from(seaAssets['/voxdrop-intro.html'].b64, 'base64'));
      return;
    }
    res.sendFile(path.resolve(process.cwd(), 'voxdrop-intro.html'));
  });

  app.get('/api/network-info', async (_req, res) => {
    const lanIp = detectLocalLanIp();
    const localUrl = `http://127.0.0.1:${PORT}`;
    const lanUrl = lanIp ? `http://${lanIp}:${PORT}` : null;
    const ffmpegAvailable = await checkFfmpegAvailable();
    let lanQrDataUrl: string | null = null;
    if (lanUrl) {
      try {
        lanQrDataUrl = await QRCode.toDataURL(lanUrl, {
          width: 220,
          margin: 2,
          color: { dark: '#09090b', light: '#e4e4e7' },
        });
      } catch {
        lanQrDataUrl = null;
      }
    }
    res.json({
      port: PORT,
      localUrl,
      lanUrl,
      lanIp,
      lanQrDataUrl,
      ffmpegAvailable,
    });
  });

  // List processed stickers stored on the server
  app.get('/api/stickers', async (_req, res) => {
    const stickers = await listStoredStickers();
    res.json({ stickers });
  });

  // Build an audio sticker (512x512 WebP with EXIF + Ogg/Opus audio) via FFmpeg
  app.post(
    '/api/stickers/process',
    upload.fields([
      { name: 'visual', maxCount: 1 },
      { name: 'audio', maxCount: 1 },
    ]),
    async (req, res) => {
      try {
        const files = req.files as Record<string, Express.Multer.File[]> | undefined;
        const visualFile = files?.visual?.[0];
        const audioFile = files?.audio?.[0];

        const rawMode = String(req.body.mode || 'image-audio');
        const mode: SourceMode =
          rawMode === 'video' || rawMode === 'record' ? rawMode : 'image-audio';
        const cropMode: CropMode = req.body.cropMode === 'cover' ? 'cover' : 'contain';

        const record = await processAudioSticker({
          mode,
          visualFile: visualFile
            ? {
                buffer: visualFile.buffer,
                originalname: visualFile.originalname,
                mimetype: visualFile.mimetype,
              }
            : undefined,
          audioFile: audioFile
            ? {
                buffer: audioFile.buffer,
                originalname: audioFile.originalname,
                mimetype: audioFile.mimetype,
              }
            : undefined,
          presetVisualId: req.body.presetVisualId ? String(req.body.presetVisualId) : undefined,
          presetAudioId: req.body.presetAudioId ? String(req.body.presetAudioId) : undefined,
          title: req.body.title ? String(req.body.title) : undefined,
          packName: String(req.body.packName || ''),
          author: String(req.body.author || ''),
          emoji: String(req.body.emoji || '🔊'),
          trimStartSec: Number(req.body.trimStartSec ?? 0),
          trimDurationSec: Number(req.body.trimDurationSec ?? 3),
          cropMode,
          removeWhiteBg: req.body.removeWhiteBg === 'true' || req.body.removeWhiteBg === true,
          normalizeAudio: req.body.normalizeAudio !== 'false',
        });

        res.status(201).json({ sticker: record });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to process audio sticker.';
        res.status(400).json({ error: message });
      }
    }
  );

  // Serve processed WebP or Ogg/Opus sticker assets strictly from confined directory
  app.get('/api/stickers/files/:id/:kind', async (req, res) => {
    try {
      const { id, kind } = req.params;
      if (!isValidStickerId(id)) {
        res.status(400).json({ error: 'Invalid sticker ID.' });
        return;
      }
      if (kind !== 'webp' && kind !== 'ogg') {
        res.status(400).json({ error: 'Unsupported asset type.' });
        return;
      }

      const filename = kind === 'webp' ? 'sticker.webp' : 'audio.ogg';
      const filePath = resolveConfinedStickerPath(id, filename);
      const buffer = await fs.readFile(filePath);

      res.setHeader('Content-Type', kind === 'webp' ? 'image/webp' : 'audio/ogg');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      if (req.query.download === '1') {
        const downloadName = kind === 'webp' ? `voxdrop-${id.slice(0, 8)}.webp` : `voxdrop-${id.slice(0, 8)}.ogg`;
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      }
      res.send(buffer);
    } catch {
      res.status(404).json({ error: 'Sticker asset not found.' });
    }
  });

  app.delete('/api/stickers/:id', async (req, res) => {
    const { id } = req.params;
    if (!isValidStickerId(id)) {
      res.status(400).json({ error: 'Invalid sticker ID.' });
      return;
    }
    await deleteStoredSticker(id);
    res.json({ ok: true });
  });

  // WhatsApp Linked Device endpoints
  app.get('/api/whatsapp/status', (_req, res) => {
    res.json(whatsappManager.getState());
  });

  app.post('/api/whatsapp/connect', async (_req, res) => {
    try {
      const state = await whatsappManager.connectWithQr();
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start WhatsApp linking session.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/whatsapp/pairing-code', async (req, res) => {
    try {
      const phone = String(req.body?.phone || '');
      const state = await whatsappManager.connectWithPairingCode(phone);
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate pairing code.';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/whatsapp/disconnect', async (_req, res) => {
    try {
      const state = await whatsappManager.disconnect();
      res.json(state);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to disconnect device.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    try {
      const stickerId = String(req.body?.stickerId || '');
      const rawRecipient = String(req.body?.recipient || '');
      const rawDelivery = String(req.body?.deliveryMode || 'beta-field-26');
      const deliveryMode: DeliveryMode =
        rawDelivery === 'compat-pair' ? 'compat-pair' : 'beta-field-26';

      if (!isValidStickerId(stickerId)) {
        res.status(400).json({ error: 'Build or select a valid audio sticker first.' });
        return;
      }

      const waState = whatsappManager.getState();
      if (waState.status !== 'connected' || !waState.user?.id) {
        res.status(409).json({
          error: 'Link your WhatsApp device first before sending audio stickers.',
        });
        return;
      }

      const normalized = normalizePhoneToJid(rawRecipient, waState.user.id);
      if (!normalized.ok || !normalized.jid) {
        res.status(400).json({ error: normalized.error || 'Invalid recipient.' });
        return;
      }

      const meta = await readStoredStickerMeta(stickerId);
      if (!meta) {
        res.status(404).json({ error: 'Sticker files were not found on the server. Rebuild the sticker and try again.' });
        return;
      }

      const webpBuffer = await fs.readFile(resolveConfinedStickerPath(stickerId, 'sticker.webp'));
      const oggBuffer = await fs.readFile(resolveConfinedStickerPath(stickerId, 'audio.ogg'));

      const receipt = await whatsappManager.sendAudioSticker({
        jid: normalized.jid,
        webpBuffer,
        oggBuffer,
        durationSec: meta.durationSec,
        isAnimated: meta.isAnimated,
        waveform: meta.waveform,
        emojis: [meta.emoji],
        title: meta.title,
        deliveryMode,
      });

      const updatedSticker = await incrementStickerSentCount(stickerId);

      res.json({
        ok: true,
        recipient: normalized.display,
        receipt,
        sticker: updatedSticker || meta,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send audio sticker.';
      res.status(500).json({ error: message });
    }
  });

  // Multer & JSON error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Invalid request.' });
  });

  if (seaAssets) {
    // Serve embedded frontend, PWA manifest/icons, and SPA fallback directly from VOXDROP.exe memory
    const decodedCache = new Map<string, { mime: string; buf: Buffer }>();
    const getEmbedded = (assetPath: string) => {
      if (!seaAssets[assetPath]) return null;
      let cached = decodedCache.get(assetPath);
      if (!cached) {
        cached = {
          mime: seaAssets[assetPath].mime,
          buf: Buffer.from(seaAssets[assetPath].b64, 'base64'),
        };
        decodedCache.set(assetPath, cached);
      }
      return cached;
    };

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const normalized = req.path === '/' ? '/index.html' : req.path;
      const hit = getEmbedded(normalized) || getEmbedded('/index.html');
      if (!hit) {
        res.status(404).send('Not found');
        return;
      }
      res.setHeader('Content-Type', hit.mime);
      if (normalized.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (normalized === '/sw.js') {
        res.setHeader('Cache-Control', 'no-cache');
      }
      res.send(hit.buf);
    });
  } else if (IS_PROD || IS_SEA_BUNDLE) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, async () => {
    const lanIp = detectLocalLanIp();
    const localUrl = `http://127.0.0.1:${PORT}`;
    const hasFfmpeg = await checkFfmpegAvailable();
    console.log('');
    console.log(isSeaRuntime ? '  VOXDROP Standalone App Ready' : '  VOXDROP Local Studio Ready');
    console.log(`  Local PC:   ${localUrl}`);
    if (lanIp) {
      console.log(`  Mobile LAN: http://${lanIp}:${PORT}`);
    }
    if (!hasFfmpeg) {
      console.log('  Note: FFmpeg not detected yet. Install via "winget install Gyan.FFmpeg" or place ffmpeg.exe beside VOXDROP.exe.');
    }
    console.log('');
    openLocalBrowserOnceReady(localUrl, isSeaRuntime);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VOXDROP server:', err);
  process.exit(1);
});
