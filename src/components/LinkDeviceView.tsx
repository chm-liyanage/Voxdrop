import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Hash,
  Laptop,
  Loader2,
  LogOut,
  Package,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { LocalNetworkInfo, WhatsAppConnectionState } from '../utils/stickerSpec';

interface LinkDeviceViewProps {
  waState: WhatsAppConnectionState;
  onStartQr: () => Promise<void>;
  onRequestPairingCode: (phone: string) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onGoToStudio: () => void;
}

export function LinkDeviceView({
  waState,
  onStartQr,
  onRequestPairingCode,
  onDisconnect,
  onGoToStudio,
}: LinkDeviceViewProps) {
  const [linkMethod, setLinkMethod] = useState<'qr' | 'phone'>('qr');
  const [phoneInput, setPhoneInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [networkInfo, setNetworkInfo] = useState<LocalNetworkInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<'local' | 'lan' | 'exe' | 'termux' | null>(null);

  const isConnected = waState.status === 'connected';
  const isConnecting = waState.status === 'connecting';

  useEffect(() => {
    let active = true;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LocalNetworkInfo | null) => {
        if (active && data) setNetworkInfo(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleCopy(text: string, key: 'local' | 'lan' | 'exe' | 'termux') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked in non-secure context; ignore gracefully
    }
  }

  async function handleGenerateQr() {
    setLocalError(null);
    setIsSubmitting(true);
    try {
      await onStartQr();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to start QR linking.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePairingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const digits = phoneInput.replace(/[^\d]/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setLocalError('Enter your WhatsApp phone number including country code (7 to 15 digits, e.g. +14155550199).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onRequestPairingCode(digits);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to request pairing code.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDisconnectClick() {
    setLocalError(null);
    setIsSubmitting(true);
    try {
      await onDisconnect();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to unlink device.');
    } finally {
      setIsSubmitting(false);
    }
  }

  const displayedError = localError || waState.errorMessage;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
          Link WhatsApp & Local Access
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Pair your WhatsApp companion session locally and access VOXDROP from your PC or mobile phone over Wi-Fi.
        </p>
      </div>

      {isConnected && waState.user ? (
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-950/70 border border-emerald-800/80 text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-zinc-100">
                  {waState.user.name}
                </h2>
                <p className="text-sm text-zinc-400 font-mono tabular-nums">
                  {waState.user.phone} · Linked Companion Ready
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onGoToStudio}
                className="px-4 py-2 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white transition-colors whitespace-nowrap"
              >
                Open Studio
              </button>
              <button
                type="button"
                onClick={handleDisconnectClick}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-sm font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Unlink Device</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-zinc-400">
            <div>
              <span className="block font-semibold text-zinc-100">Self-Chat Shortcut</span>
              <span className="mt-0.5 block">Send directly to your own WhatsApp chat and star the sticker to save it in your sticker tray.</span>
            </div>
            <div>
              <span className="block font-semibold text-zinc-100">Native Field-26 Protobuf</span>
              <span className="mt-0.5 block">Embeds the encrypted Ogg/Opus AudioMessage directly inside StickerMessage field 26.</span>
            </div>
            <div>
              <span className="block font-semibold text-zinc-100">Local-Only Credentials</span>
              <span className="mt-0.5 block">Auth keys stay on your own machine under .data/wa-auth. Unlink anytime from your phone.</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl overflow-hidden">
          {/* Method Switcher */}
          <div className="px-6 py-4 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-4">
            <div role="tablist" aria-label="Linking method" className="inline-flex p-1 bg-[#18181b] border border-zinc-800 rounded-lg">
              <button
                role="tab"
                type="button"
                aria-selected={linkMethod === 'qr'}
                onClick={() => {
                  setLinkMethod('qr');
                  setLocalError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  linkMethod === 'qr'
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Scan QR Code</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={linkMethod === 'phone'}
                onClick={() => {
                  setLinkMethod('phone');
                  setLocalError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  linkMethod === 'phone'
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Hash className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Link with Phone Number</span>
              </button>
            </div>

            <span className="text-xs text-zinc-400">
              {waState.status === 'qr'
                ? 'QR code ready · Scan within 60s'
                : waState.status === 'pairing'
                ? 'Waiting for code entry on phone'
                : waState.status === 'connecting'
                ? 'Connecting to WhatsApp...'
                : 'Ready to pair'}
            </span>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            {/* Left: Steps */}
            <div className="md:col-span-6 space-y-5">
              <h2 className="text-base font-semibold text-zinc-100">
                {linkMethod === 'qr' ? 'How to link via QR Code' : 'How to link with an 8-digit code'}
              </h2>

              <ol className="space-y-3.5 text-sm text-zinc-300">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold font-mono flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open <strong className="font-semibold text-zinc-100">WhatsApp</strong> on your phone and tap{' '}
                    <strong className="font-semibold text-zinc-100">Menu</strong> (Android) or{' '}
                    <strong className="font-semibold text-zinc-100">Settings</strong> (iPhone).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold font-mono flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Tap <strong className="font-semibold text-zinc-100">Linked Devices</strong> and select{' '}
                    <strong className="font-semibold text-zinc-100">Link a Device</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold font-mono flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    {linkMethod === 'qr'
                      ? 'Point your phone camera at the QR code on the right to authorize VOXDROP.'
                      : 'Tap "Link with phone number instead" on the scanner screen and enter the 8-digit code.'}
                  </span>
                </li>
              </ol>

              {displayedError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-red-950/60 border border-red-800/70 text-xs text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{displayedError}</span>
                </div>
              )}
            </div>

            {/* Right: QR Canvas or Phone Code Form */}
            <div className="md:col-span-6 flex flex-col items-center justify-center">
              {linkMethod === 'qr' ? (
                <div className="w-full max-w-[280px] flex flex-col items-center gap-4">
                  <div className="w-64 h-64 rounded-xl border border-zinc-700 bg-[#18181b] flex items-center justify-center overflow-hidden p-3">
                    {waState.qrDataUrl ? (
                      <img
                        src={waState.qrDataUrl}
                        alt="WhatsApp Link a Device QR Code"
                        className="w-full h-full object-contain rounded-lg"
                      />
                    ) : isConnecting || isSubmitting ? (
                      <div className="flex flex-col items-center gap-2.5 text-zinc-400">
                        <Loader2 className="w-7 h-7 animate-spin text-zinc-200" aria-hidden="true" />
                        <span className="text-xs font-medium">Requesting live QR code...</span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-center px-4">
                        <QrCode className="w-10 h-10 text-zinc-600" aria-hidden="true" />
                        <p className="text-xs text-zinc-400">
                          Generate a fresh WhatsApp multi-device QR code to link your account.
                        </p>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateQr}
                    disabled={isSubmitting || isConnecting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {waState.qrDataUrl ? (
                      <>
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                        <span>Refresh QR Code</span>
                      </>
                    ) : (
                      <>
                        <QrCode className="w-4 h-4" aria-hidden="true" />
                        <span>Generate QR Code</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <form onSubmit={handlePairingSubmit} className="w-full max-w-sm space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="pairing-phone-input" className="block text-xs font-medium text-zinc-300">
                      Your WhatsApp phone number (with country code)
                    </label>
                    <input
                      id="pairing-phone-input"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setLocalError(null);
                      }}
                      placeholder="+94 77 123 4567"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-700 bg-[#18181b] text-sm font-mono tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-400/20"
                    />
                  </div>

                  {waState.pairingCode && (
                    <div className="p-4 rounded-xl bg-[#18181b] border border-zinc-700 text-center space-y-1">
                      <span className="block text-xs font-medium text-zinc-400">
                        Enter this code in WhatsApp
                      </span>
                      <p className="text-2xl font-bold font-mono tracking-widest tabular-nums text-zinc-100">
                        {waState.pairingCode}
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Requesting Code...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4" aria-hidden="true" />
                        <span>Get 8-Digit Pairing Code</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Localhost PC (127.0.0.1) & Same-Wi-Fi Mobile LAN Access Card */}
      <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Run Locally on PC & Mobile Wi-Fi
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              No public server required — run directly on 127.0.0.1 or open from your phone on the same Wi-Fi network.
            </p>
          </div>
          {networkInfo && (
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              FFmpeg: {networkInfo.ffmpegAvailable ? 'Ready' : 'Not detected'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-8 space-y-3">
            {/* Local PC URL */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#18181b] border border-zinc-800">
              <div className="flex items-center gap-3 min-w-0">
                <Laptop className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-zinc-400">Local PC address</span>
                  <span className="block text-sm font-mono tabular-nums text-zinc-100 truncate">
                    {networkInfo?.localUrl || 'http://127.0.0.1:3000'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(networkInfo?.localUrl || 'http://127.0.0.1:3000', 'local')}
                aria-label="Copy localhost URL"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
              >
                {copiedKey === 'local' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{copiedKey === 'local' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {/* Mobile LAN URL */}
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#18181b] border border-zinc-800">
              <div className="flex items-center gap-3 min-w-0">
                <Wifi className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-[11px] font-medium text-zinc-400">Mobile same-Wi-Fi LAN address</span>
                  <span className="block text-sm font-mono tabular-nums text-zinc-100 truncate">
                    {networkInfo?.lanUrl || 'Run on your PC to detect Wi-Fi IP'}
                  </span>
                </div>
              </div>
              {networkInfo?.lanUrl && (
                <button
                  type="button"
                  onClick={() => handleCopy(networkInfo.lanUrl!, 'lan')}
                  aria-label="Copy mobile LAN URL"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'lan' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{copiedKey === 'lan' ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Run <code className="font-mono text-zinc-200">npm install</code> then{' '}
              <code className="font-mono text-zinc-200">npm run dev</code> in your terminal to launch locally on{' '}
              <code className="font-mono text-zinc-200">127.0.0.1:3000</code>. Everything stays 100% private on your local network.
            </p>
          </div>

          {networkInfo?.lanQrDataUrl && (
            <div className="md:col-span-4 flex flex-col items-center gap-2">
              <div className="w-36 h-36 rounded-lg border border-zinc-700 bg-[#e4e4e7] p-2 flex items-center justify-center">
                <img
                  src={networkInfo.lanQrDataUrl}
                  alt="Scan to open VOXDROP on mobile over Wi-Fi"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-[11px] text-zinc-400 text-center">
                Scan on phone (same Wi-Fi)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Android App (Installable PWA + Standalone Termux) & Windows Single .exe */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Android Card */}
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#18181b] border border-zinc-800 flex items-center justify-center text-zinc-200 shrink-0">
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-zinc-100">
                    Use on Android
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Installable Home Screen App (PWA) or Standalone Termux
                  </p>
                </div>
              </div>
              <PWAInstallButton compact />
            </div>

            <div className="space-y-2.5 text-xs text-zinc-400 leading-relaxed">
              <p>
                <strong className="font-semibold text-zinc-200">Option 1 — Over Wi-Fi (Fastest):</strong>{' '}
                Scan the LAN QR code above in Chrome on Android, then tap{' '}
                <strong className="font-semibold text-zinc-200">Install App</strong> to add VOXDROP as a full-screen Android app.
              </p>
              <p>
                <strong className="font-semibold text-zinc-200">Option 2 — Standalone on Android (No PC):</strong>{' '}
                Install <strong className="font-semibold text-zinc-200">Termux</strong> (from F-Droid), open the project folder, run the command below, then open{' '}
                <code className="font-mono text-zinc-200">http://127.0.0.1:3000</code> in Chrome and install the app.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5 p-3 rounded-lg bg-[#18181b] border border-zinc-800">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
              <code className="text-xs font-mono text-zinc-200 truncate">
                pkg update -y && pkg install -y nodejs-lts ffmpeg && npm install && npm run dev
              </code>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  'pkg update -y && pkg install -y nodejs-lts ffmpeg && npm install && npm run dev',
                  'termux'
                )
              }
              aria-label="Copy Android Termux command"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'termux' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{copiedKey === 'termux' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Single-File Windows .exe Card */}
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#18181b] border border-zinc-800 flex items-center justify-center text-zinc-200 shrink-0">
                <Package className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  Single-File Windows Executable
                </h2>
                <p className="text-xs text-zinc-400">
                  Self-contained portable release/VOXDROP.exe
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-zinc-400 leading-relaxed">
              <p>
                Package the entire studio UI, PWA assets, starter stickers, and WhatsApp engine into one standalone{' '}
                <code className="font-mono text-zinc-200">release/VOXDROP.exe</code> using Node.js SEA.
              </p>
              <p>
                Double-clicking <code className="font-mono text-zinc-200">VOXDROP.exe</code> starts the local studio and opens your browser automatically — no source folder or terminal needed. Keep FFmpeg on PATH or drop{' '}
                <code className="font-mono text-zinc-200">ffmpeg.exe</code> beside it.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2.5 p-3 rounded-lg bg-[#18181b] border border-zinc-800">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
              <code className="text-xs font-mono text-zinc-200 truncate">
                npm run build:exe
              </code>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('npm run build:exe', 'exe')}
              aria-label="Copy Windows exe build command"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0"
            >
              {copiedKey === 'exe' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{copiedKey === 'exe' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Protocol Note */}
      <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-5 flex items-start gap-3.5">
        <ShieldCheck className="w-5 h-5 text-zinc-300 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 text-xs text-zinc-400 leading-relaxed">
          <h3 className="text-sm font-semibold text-zinc-100">
            Native Beta Field-26 Audio Sticker Protocol
          </h3>
          <p>
            WhatsApp beta sound stickers embed an encrypted Ogg/Opus <code className="font-mono text-zinc-200">AudioMessage</code> inside protobuf field 26 (<code className="font-mono text-zinc-200">audioMessage</code>) of a standard 512×512 <code className="font-mono text-zinc-200">StickerMessage</code>. Beta clients show the speaker icon and play sound on tap; non-beta clients still display the sticker cleanly (or use Compatibility Pair).
          </p>
        </div>
      </div>
    </div>
  );
}
