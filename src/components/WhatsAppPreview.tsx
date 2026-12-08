import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Download,
  Loader2,
  QrCode,
  Send,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  evaluateStickerCompliance,
  formatBytes,
  formatSeconds,
  normalizePhoneToJid,
  type DeliveryMode,
  type StickerRecord,
  type WhatsAppConnectionState,
} from '../utils/stickerSpec';

interface WhatsAppPreviewProps {
  previewImageUrl: string;
  previewIsVideo?: boolean;
  builtSticker: StickerRecord | null;
  packName: string;
  author: string;
  emoji: string;
  durationSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  waState: WhatsAppConnectionState;
  onOpenLinkDevice: () => void;
  onSendSticker: (params: {
    stickerId: string;
    recipient: string;
    deliveryMode: DeliveryMode;
  }) => Promise<void>;
}

export function WhatsAppPreview({
  previewImageUrl,
  previewIsVideo,
  builtSticker,
  packName,
  author,
  emoji,
  durationSec,
  isPlaying,
  onTogglePlay,
  waState,
  onOpenLinkDevice,
  onSendSticker,
}: WhatsAppPreviewProps) {
  const [recipientMode, setRecipientMode] = useState<'self' | 'custom'>('self');
  const [customPhone, setCustomPhone] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('beta-field-26');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);

  const isConnected = waState.status === 'connected';
  const displayVisual = builtSticker ? builtSticker.webpUrl : previewImageUrl;
  const displayDuration = builtSticker ? builtSticker.durationSec : durationSec;
  const compliance = builtSticker
    ? evaluateStickerCompliance({
        webpBytes: builtSticker.webpBytes,
        oggBytes: builtSticker.oggBytes,
        durationSec: builtSticker.durationSec,
        isAnimated: builtSticker.isAnimated,
      })
    : null;

  async function handleSendSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSendError(null);
    setLastReceipt(null);

    if (!builtSticker) {
      setSendError('Build the audio sticker first before sending to WhatsApp.');
      return;
    }

    if (!isConnected) {
      setSendError('Link your WhatsApp device first to send stickers.');
      return;
    }

    const targetInput = recipientMode === 'self' ? 'self' : customPhone;
    const normalized = normalizePhoneToJid(targetInput, waState.user?.id);
    if (!normalized.ok) {
      setSendError(normalized.error || 'Enter a valid WhatsApp phone number.');
      return;
    }

    setIsSending(true);
    try {
      await onSendSticker({
        stickerId: builtSticker.id,
        recipient: targetInput,
        deliveryMode,
      });
      setLastReceipt(`Sent to ${normalized.display}`);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send audio sticker.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="bg-[#111114] border border-zinc-800/90 rounded-xl overflow-hidden flex flex-col">
      {/* Preview Header */}
      <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">WhatsApp Dark Preview</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Tap the sticker below to preview audio playback
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-zinc-400 whitespace-nowrap">
          512×512 · {formatSeconds(displayDuration)}
        </span>
      </div>

      {/* Simulated Dark-Mode WhatsApp Chat Canvas */}
      <div className="wa-chat-surface p-5 sm:p-6 flex flex-col gap-3 min-h-[300px] justify-center">
        {/* Incoming Chat Context Bubble */}
        <div className="self-start max-w-[82%] bg-[#1f2c34] rounded-lg rounded-tl-none px-3.5 py-2 border border-white/5">
          <p className="text-xs text-zinc-200 leading-relaxed">
            Tap the audio sticker to play its sound track right inside chat.
          </p>
          <span className="block text-[10px] text-zinc-400 text-right mt-1 font-mono tabular-nums">
            18:04
          </span>
        </div>

        {/* Outgoing Audio Sticker */}
        <div className="self-end flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Stop audio sticker playback' : 'Play audio sticker preview'}
            className="group relative w-44 h-44 sm:w-48 sm:h-48 rounded-2xl flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 transition-transform active:scale-[0.98]"
          >
            {previewIsVideo && !builtSticker ? (
              <video
                src={displayVisual}
                muted
                loop
                autoPlay
                playsInline
                className="w-full h-full object-contain rounded-xl drop-shadow-md"
              />
            ) : displayVisual ? (
              <img
                src={displayVisual}
                alt={`${packName || 'Audio sticker'} preview`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-xl drop-shadow-md"
              />
            ) : (
              <div className="w-full h-full rounded-xl bg-zinc-900/80 border border-dashed border-zinc-700 flex items-center justify-center text-xs text-zinc-400 p-4 text-center">
                Choose artwork or upload media
              </div>
            )}

            {/* Native WhatsApp Sound Sticker Speaker Overlay */}
            <span
              className={`absolute bottom-2 right-2 w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-colors ${
                isPlaying
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'bg-zinc-900/90 text-zinc-100 border border-zinc-700 group-hover:bg-zinc-200 group-hover:text-zinc-950'
              }`}
            >
              {isPlaying ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {/* Timestamp & Read Receipt */}
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1f2c34]/95 text-[11px] text-zinc-300 font-mono tabular-nums border border-white/5">
            <span>{isPlaying ? 'Playing' : formatSeconds(displayDuration)}</span>
            <span aria-hidden="true">·</span>
            <span>18:05</span>
            <CheckCheck className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Output Specifications */}
      <div className="px-5 py-4 border-t border-zinc-800/90 bg-[#141418] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="font-medium text-zinc-100 truncate">
            {builtSticker ? builtSticker.packName : packName || 'VOXDROP Pack'}
          </span>
          <span className="text-zinc-400 truncate">
            by {builtSticker ? builtSticker.author : author || 'Chamalsha Liyanage'} · {emoji || '🔊'}
          </span>
        </div>

        {builtSticker && compliance ? (
          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-zinc-400">
              <span>WebP {formatBytes(builtSticker.webpBytes)}</span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span>Opus {formatBytes(builtSticker.oggBytes)}</span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span>{builtSticker.isAnimated ? 'Animated' : 'Static'}</span>
              <span aria-hidden="true" className="text-zinc-700">·</span>
              <span className={compliance.ok ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                {compliance.ok ? 'WhatsApp Ready' : 'Check Limits'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={`${builtSticker.webpUrl}?download=1`}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download .webp</span>
              </a>
              <a
                href={`${builtSticker.oggUrl}?download=1`}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download .ogg</span>
              </a>
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            Click <span className="font-medium text-zinc-200">Build Audio Sticker</span> to encode the 512×512 WebP (with EXIF metadata) and Ogg/Opus sound track.
          </p>
        )}
      </div>

      {/* Direct Send to WhatsApp Form */}
      <form onSubmit={handleSendSubmit} className="p-5 border-t border-zinc-800/90 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-100">Send via Linked Device</h3>
          {!isConnected && (
            <button
              type="button"
              onClick={onOpenLinkDevice}
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Link Device</span>
            </button>
          )}
        </div>

        {/* Recipient Mode Segmented Control */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#18181b] border border-zinc-800 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setRecipientMode('self');
              setSendError(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              recipientMode === 'self'
                ? 'bg-zinc-200 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Message Yourself
          </button>
          <button
            type="button"
            onClick={() => {
              setRecipientMode('custom');
              setSendError(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              recipientMode === 'custom'
                ? 'bg-zinc-200 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Phone Number
          </button>
        </div>

        {recipientMode === 'self' ? (
          <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-[#18181b] border border-zinc-800 text-xs text-zinc-300">
            <User className="w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isConnected
                ? `Your self-chat (${waState.user?.phone}) — tap sticker in WhatsApp to Favorite it`
                : 'Link WhatsApp to send directly to your own chat'}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="wa-recipient-phone" className="block text-xs font-medium text-zinc-300">
              Recipient phone (with country code)
            </label>
            <input
              id="wa-recipient-phone"
              type="tel"
              value={customPhone}
              onChange={(e) => {
                setCustomPhone(e.target.value);
                setSendError(null);
              }}
              placeholder="+1 415 555 0199"
              className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181b] text-sm font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
            />
            {waState.recentChats.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {waState.recentChats.slice(0, 4).map((chat) => (
                  <button
                    key={chat.jid}
                    type="button"
                    onClick={() => setCustomPhone(chat.jid)}
                    className="px-2.5 py-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300 truncate max-w-[160px]"
                  >
                    {chat.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Delivery Protocol Selector */}
        <div className="space-y-1.5">
          <label htmlFor="wa-delivery-mode" className="block text-xs font-medium text-zinc-300">
            Delivery format
          </label>
          <select
            id="wa-delivery-mode"
            value={deliveryMode}
            onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
            className="w-full px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181b] text-xs font-medium text-zinc-200 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
          >
            <option value="beta-field-26">Native Beta Audio Sticker (Field 26 Embedded Opus)</option>
            <option value="compat-pair">Compatibility Pair (WebP Sticker + Voice Note)</option>
          </select>
        </div>

        {sendError && (
          <div
            role="alert"
            className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-950/60 border border-red-800/70 text-xs text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{sendError}</span>
          </div>
        )}

        {lastReceipt && (
          <div
            role="status"
            className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-emerald-950/60 border border-emerald-800/70 text-xs text-emerald-300 font-medium"
          >
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{lastReceipt}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSending}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
        >
          {isSending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Sending to WhatsApp...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Send Audio Sticker</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
