import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, WifiOff, X } from 'lucide-react';
import { LibraryView } from './components/LibraryView';
import { LinkDeviceView } from './components/LinkDeviceView';
import { Sidebar } from './components/Sidebar';
import { StudioView } from './components/StudioView';
import { TopBar } from './components/TopBar';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  DeliveryMode,
  NavTab,
  StickerRecord,
  WhatsAppConnectionState,
} from './utils/stickerSpec';

const STORAGE_KEY = 'voxdrop_library_v1';

const INITIAL_WA_STATE: WhatsAppConnectionState = {
  status: 'disconnected',
  qrDataUrl: null,
  pairingCode: null,
  user: null,
  errorMessage: null,
  recentChats: [],
  updatedAt: 0,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('studio');
  const [waState, setWaState] = useState<WhatsAppConnectionState>(INITIAL_WA_STATE);
  const [stickers, setStickers] = useState<StickerRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as StickerRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [activeSticker, setActiveSticker] = useState<StickerRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Hydrate server-stored stickers on mount
  useEffect(() => {
    let active = true;
    fetch('/api/stickers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.stickers) return;
        setStickers(data.stickers);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data.stickers));
        } catch {
          // Ignore storage quota errors
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Poll WhatsApp Linked Device status cleanly
  const fetchWaStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/whatsapp/status');
      if (res.ok) {
        const next: WhatsAppConnectionState = await res.json();
        setWaState(next);
      }
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    fetchWaStatus();
  }, [fetchWaStatus]);

  useEffect(() => {
    const isLinking =
      waState.status === 'connecting' ||
      waState.status === 'qr' ||
      waState.status === 'pairing';
    const intervalMs = isLinking ? 2000 : waState.status === 'connected' ? 8000 : 12000;
    const timer = setInterval(fetchWaStatus, intervalMs);
    return () => clearInterval(timer);
  }, [waState.status, fetchWaStatus]);

  function persistStickers(next: StickerRecord[]) {
    setStickers(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }

  function handleStickerBuilt(sticker: StickerRecord) {
    setActiveSticker(sticker);
    const next = [sticker, ...stickers.filter((s) => s.id !== sticker.id)];
    persistStickers(next);
    showToast(`Built "${sticker.title}" (512×512 WebP + Opus)`);
  }

  async function handleStartQr() {
    const res = await fetch('/api/whatsapp/connect', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to initiate QR session.');
    setWaState(data);
  }

  async function handleRequestPairingCode(phone: string) {
    const res = await fetch('/api/whatsapp/pairing-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to generate pairing code.');
    setWaState(data);
  }

  async function handleDisconnect() {
    const res = await fetch('/api/whatsapp/disconnect', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to disconnect device.');
    setWaState(data);
    showToast('WhatsApp device unlinked.');
  }

  async function handleSendSticker(params: {
    stickerId: string;
    recipient: string;
    deliveryMode: DeliveryMode;
  }) {
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to send audio sticker.');
    }
    if (data.sticker) {
      const updatedList = stickers.map((s) => (s.id === data.sticker.id ? data.sticker : s));
      persistStickers(updatedList);
      setActiveSticker(data.sticker);
    }
    showToast(`Audio sticker sent to ${data.recipient}`);
  }

  async function handleDeleteSticker(id: string) {
    await fetch(`/api/stickers/${id}`, { method: 'DELETE' }).catch(() => {});
    const next = stickers.filter((s) => s.id !== id);
    persistStickers(next);
    if (activeSticker?.id === id) {
      setActiveSticker(null);
    }
    showToast('Sticker removed from library.');
  }

  function handleLoadInStudio(sticker: StickerRecord) {
    setActiveSticker(sticker);
    setActiveTab('studio');
  }

  return (
    <div className="min-h-screen flex bg-[#09090b] text-zinc-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        waState={waState}
        stickerCount={stickers.length}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          waState={waState}
          onOpenLinkDevice={() => setActiveTab('link')}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-20 lg:pb-10">
          {activeTab === 'studio' && (
            <StudioView
              waState={waState}
              activeSticker={activeSticker}
              onStickerBuilt={handleStickerBuilt}
              onOpenLinkDevice={() => setActiveTab('link')}
              onSendSticker={handleSendSticker}
            />
          )}

          {activeTab === 'link' && (
            <LinkDeviceView
              waState={waState}
              onStartQr={handleStartQr}
              onRequestPairingCode={handleRequestPairingCode}
              onDisconnect={handleDisconnect}
              onGoToStudio={() => setActiveTab('studio')}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              stickers={stickers}
              onLoadInStudio={handleLoadInStudio}
              onDeleteSticker={handleDeleteSticker}
              onCreateNew={() => setActiveTab('studio')}
            />
          )}
        </main>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-4 sm:left-6 z-40 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-950/95 border border-amber-700/80 text-amber-200 text-xs font-medium shadow-xl"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Offline mode — reconnect to link or send via WhatsApp</span>
        </div>
      )}

      {/* Subtle Floating Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-medium shadow-xl max-w-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-zinc-900 shrink-0" aria-hidden="true" />
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-zinc-600 hover:text-zinc-950 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
