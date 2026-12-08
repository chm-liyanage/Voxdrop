import { CheckCircle2, QrCode, Volume2 } from 'lucide-react';
import type { NavTab, WhatsAppConnectionState } from '../utils/stickerSpec';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: NavTab;
  waState: WhatsAppConnectionState;
  onOpenLinkDevice: () => void;
}

const TAB_LABELS: Record<NavTab, string> = {
  studio: 'Sticker Studio',
  link: 'Link & Local',
  library: 'Saved Stickers',
};

export function TopBar({ activeTab, waState, onOpenLinkDevice }: TopBarProps) {
  const isConnected = waState.status === 'connected';

  return (
    <header className="h-16 bg-[#111114] border-b border-zinc-800/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="lg:hidden w-7 h-7 rounded-md bg-gradient-to-br from-zinc-100 via-zinc-300 to-zinc-500 text-zinc-950 flex items-center justify-center shrink-0">
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
        </div>
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-bold tracking-wider text-zinc-100 whitespace-nowrap shrink-0 font-[var(--font-display)]">
            VOXDROP
          </span>
          <span className="hidden sm:inline text-zinc-600" aria-hidden="true">/</span>
          <span className="hidden sm:inline text-zinc-400 font-medium truncate">
            {TAB_LABELS[activeTab]}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <PWAInstallButton compact />

        <button
          type="button"
          onClick={onOpenLinkDevice}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 ${
            isConnected
              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/80 hover:bg-emerald-900/60'
              : 'bg-zinc-200 text-zinc-950 hover:bg-white'
          }`}
        >
          {isConnected ? (
            <>
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-mono text-xs tabular-nums">
                {waState.user?.phone || 'Linked'}
              </span>
            </>
          ) : (
            <>
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Link WhatsApp</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
