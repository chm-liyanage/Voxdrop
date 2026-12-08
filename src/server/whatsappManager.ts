import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  generateWAMessageFromContent,
  prepareWAMessageMedia,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  buildAudioStickerMessage,
  verifyAudioStickerField26,
} from './audioStickerProto';
import {
  formatPairingCode,
  type DeliveryMode,
  type WhatsAppConnectionState,
  type WhatsAppContact,
} from '../utils/stickerSpec';

const AUTH_DIR = path.resolve(process.cwd(), '.data', 'wa-auth');

class WhatsAppDeviceManager {
  private sock: WASocket | null = null;
  private isInitializing = false;
  private intentionalDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private contactsMap = new Map<string, WhatsAppContact>();

  private state: WhatsAppConnectionState = {
    status: 'disconnected',
    qrDataUrl: null,
    pairingCode: null,
    user: null,
    errorMessage: null,
    recentChats: [],
    updatedAt: Date.now(),
  };

  public getState(): WhatsAppConnectionState {
    return {
      ...this.state,
      recentChats: Array.from(this.contactsMap.values()).slice(0, 12),
    };
  }

  private setState(patch: Partial<WhatsAppConnectionState>) {
    this.state = {
      ...this.state,
      ...patch,
      updatedAt: Date.now(),
    };
  }

  private upsertContact(jid?: string | null, name?: string | null) {
    if (!jid || (!jid.endsWith('@s.whatsapp.net') && !jid.endsWith('@g.us'))) return;
    if (jid === 'status@broadcast') return;
    const phone = jid.split('@')[0].split(':')[0];
    if (!phone) return;
    const existing = this.contactsMap.get(jid);
    this.contactsMap.set(jid, {
      jid,
      phone: jid.endsWith('@g.us') ? 'Group' : `+${phone}`,
      name: (name && name.trim()) || existing?.name || (jid.endsWith('@g.us') ? `Group ${phone.slice(-4)}` : `+${phone}`),
    });
  }

  private async cleanupSocket() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.sock) {
      try {
        this.sock.ev.removeAllListeners('connection.update');
        this.sock.ev.removeAllListeners('creds.update');
        this.sock.ev.removeAllListeners('contacts.upsert');
        this.sock.ev.removeAllListeners('chats.upsert');
        this.sock.end(undefined);
      } catch {
        // Ignore teardown errors
      }
      this.sock = null;
    }
  }

  public async connectWithQr(): Promise<WhatsAppConnectionState> {
    if (this.state.status === 'connected' && this.sock) {
      return this.getState();
    }
    if (this.isInitializing) {
      return this.getState();
    }
    await this.startSocket();
    return this.getState();
  }

  public async connectWithPairingCode(rawPhone: string): Promise<WhatsAppConnectionState> {
    const digits = (rawPhone || '').replace(/[^\d]/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw new Error('Enter a valid phone number with country code (7 to 15 digits, e.g. 14155550199).');
    }

    // Pairing code requires a fresh unregistered auth state
    this.intentionalDisconnect = true;
    await this.cleanupSocket();
    await fs.rm(AUTH_DIR, { recursive: true, force: true }).catch(() => {});
    this.intentionalDisconnect = false;

    this.setState({
      status: 'pairing',
      qrDataUrl: null,
      pairingCode: null,
      errorMessage: null,
    });

    await this.startSocket(digits);
    return this.getState();
  }

  private async startSocket(pairingPhoneDigits?: string): Promise<void> {
    this.isInitializing = true;
    this.intentionalDisconnect = false;

    try {
      await this.cleanupSocket();
      await fs.mkdir(AUTH_DIR, { recursive: true });
      const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);

      let waVersion: [number, number, number] = [2, 3000, 1020969273];
      try {
        const fetched = await fetchLatestBaileysVersion();
        if (fetched?.version) {
          waVersion = fetched.version;
        }
      } catch {
        // Use fallback WA Web version if version check is unreachable
      }

      this.setState({
        status: pairingPhoneDigits ? 'pairing' : 'connecting',
        errorMessage: null,
      });

      const sock = makeWASocket({
        version: waVersion,
        auth: authState,
        logger: pino({ level: 'silent' }),
        browser: Browsers.ubuntu('VOXDROP'),
        markOnlineOnConnect: false,
        syncFullHistory: false,
        connectTimeoutMs: 30_000,
      });

      this.sock = sock;

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('contacts.upsert', (contacts) => {
        for (const c of contacts) {
          this.upsertContact(c.id, c.name || c.notify || c.verifiedName);
        }
      });

      sock.ev.on('chats.upsert', (chats) => {
        for (const ch of chats) {
          this.upsertContact(ch.id, ch.name);
        }
      });

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr && !pairingPhoneDigits) {
          try {
            const qrDataUrl = await QRCode.toDataURL(qr, {
              width: 280,
              margin: 2,
              color: {
                dark: '#09090b',
                light: '#e4e4e7',
              },
            });
            this.setState({
              status: 'qr',
              qrDataUrl,
              pairingCode: null,
              errorMessage: null,
            });
          } catch {
            this.setState({
              status: 'error',
              errorMessage: 'Failed to render QR code image.',
            });
          }
        }

        if (connection === 'open') {
          const rawId = sock.user?.id || '';
          const phoneDigits = rawId.split('@')[0].split(':')[0];
          this.setState({
            status: 'connected',
            qrDataUrl: null,
            pairingCode: null,
            errorMessage: null,
            user: {
              id: rawId,
              name: sock.user?.name || 'Linked WhatsApp',
              phone: phoneDigits ? `+${phoneDigits}` : 'Connected',
            },
          });
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode;
          const loggedOut = statusCode === DisconnectReason.loggedOut;

          if (this.intentionalDisconnect) {
            return;
          }

          if (loggedOut) {
            await fs.rm(AUTH_DIR, { recursive: true, force: true }).catch(() => {});
            this.contactsMap.clear();
            this.setState({
              status: 'disconnected',
              qrDataUrl: null,
              pairingCode: null,
              user: null,
              errorMessage: 'Device was unlinked from WhatsApp on your phone. Link again to send stickers.',
            });
          } else if (statusCode === DisconnectReason.restartRequired || statusCode === 515) {
            // WhatsApp requests a clean reconnect right after QR pairing completes
            this.setState({
              status: 'connecting',
              errorMessage: null,
            });
            this.reconnectTimer = setTimeout(() => {
              this.startSocket().catch(() => {});
            }, 1200);
          } else {
            this.setState({
              status: 'disconnected',
              qrDataUrl: null,
              pairingCode: null,
              user: null,
              errorMessage:
                statusCode === DisconnectReason.timedOut
                  ? 'QR session timed out. Click Generate QR Code to try again.'
                  : 'WhatsApp connection closed. Click Generate QR Code to reconnect.',
            });
          }
        }
      });

      // Request 8-digit pairing code once socket initializes if requested
      if (pairingPhoneDigits && !authState.creds.registered) {
        await new Promise((resolve) => setTimeout(resolve, 1600));
        if (this.sock === sock) {
          const rawCode = await sock.requestPairingCode(pairingPhoneDigits);
          this.setState({
            status: 'pairing',
            pairingCode: formatPairingCode(rawCode),
            qrDataUrl: null,
            errorMessage: null,
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach WhatsApp servers.';
      this.setState({
        status: 'error',
        qrDataUrl: null,
        pairingCode: null,
        errorMessage: msg,
      });
    } finally {
      this.isInitializing = false;
    }
  }

  public async disconnect(): Promise<WhatsAppConnectionState> {
    this.intentionalDisconnect = true;
    if (this.sock) {
      try {
        if (this.state.status === 'connected') {
          await this.sock.logout();
        }
      } catch {
        // Proceed with local auth cleanup even if logout timed out
      }
    }
    await this.cleanupSocket();
    await fs.rm(AUTH_DIR, { recursive: true, force: true }).catch(() => {});
    this.contactsMap.clear();
    this.setState({
      status: 'disconnected',
      qrDataUrl: null,
      pairingCode: null,
      user: null,
      errorMessage: null,
    });
    return this.getState();
  }

  public async sendAudioSticker(params: {
    jid: string;
    webpBuffer: Buffer;
    oggBuffer: Buffer;
    durationSec: number;
    isAnimated: boolean;
    waveform: number[];
    emojis: string[];
    title: string;
    deliveryMode: DeliveryMode;
  }): Promise<{
    messageId: string;
    deliveryMode: DeliveryMode;
    field26Verified: boolean;
    encodedProtobufBytes: number;
  }> {
    const sock = this.sock;
    const userJid = sock?.user?.id;
    if (!sock || this.state.status !== 'connected' || !userJid) {
      throw new Error('No linked WhatsApp device. Link your device first before sending.');
    }

    const upload = sock.waUploadToServer;

    if (params.deliveryMode === 'compat-pair') {
      const stickerRes = await sock.sendMessage(params.jid, {
        sticker: params.webpBuffer,
      });
      await sock.sendMessage(params.jid, {
        audio: params.oggBuffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: true,
      });
      return {
        messageId: stickerRes?.key?.id || `compat-${Date.now()}`,
        deliveryMode: 'compat-pair',
        field26Verified: false,
        encodedProtobufBytes: 0,
      };
    }

    // Native WhatsApp Beta Audio Sticker (Field 26: StickerMessage.audioMessage)
    const [stickerMedia, audioMedia] = await Promise.all([
      prepareWAMessageMedia({ sticker: params.webpBuffer }, { upload }),
      prepareWAMessageMedia(
        {
          audio: params.oggBuffer,
          mimetype: 'audio/ogg; codecs=opus',
          ptt: false,
        },
        { upload }
      ),
    ]);

    if (!stickerMedia.stickerMessage || !audioMedia.audioMessage) {
      throw new Error('Failed to upload encrypted media payload to WhatsApp servers.');
    }

    const combinedContent = buildAudioStickerMessage({
      stickerMessage: stickerMedia.stickerMessage,
      audioMessage: audioMedia.audioMessage,
      durationSec: params.durationSec,
      isAnimated: params.isAnimated,
      emojis: params.emojis,
      waveform: params.waveform,
      accessibilityLabel: params.title,
    });

    const verification = verifyAudioStickerField26(combinedContent.stickerMessage!);

    const waMessage = generateWAMessageFromContent(
      params.jid,
      combinedContent,
      { userJid }
    );

    const messageId = await sock.relayMessage(
      params.jid,
      waMessage.message!,
      { messageId: waMessage.key.id || undefined }
    );

    return {
      messageId: messageId || waMessage.key.id || `audio-sticker-${Date.now()}`,
      deliveryMode: 'beta-field-26',
      field26Verified: verification.hasField26Tag,
      encodedProtobufBytes: verification.encodedBytes,
    };
  }
}

export const whatsappManager = new WhatsAppDeviceManager();
