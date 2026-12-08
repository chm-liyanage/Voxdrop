import { AudioWaveform, Library, QrCode, Smartphone, Volume2 } from 'lucide-react';
import type { NavTab, WhatsAppConnectionState } from '../utils/stickerSpec';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  waState: WhatsAppConnectionState;
  stickerCount: number;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: typeof AudioWaveform;
}> = [
  { id: 'studio', label: 'Sticker Studio', mobileLabel: 'Studio', icon: AudioWaveform },
  { id: 'link', label: 'Link & Local', mobileLabel: 'Link', icon: QrCode },
  { id: 'library', label: 'Saved Stickers', mobileLabel: 'Library', icon: Library },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  waState,
  stickerCount,
}: SidebarProps) {
  const isConnected = waState.status === 'connected';

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-[#111114] border-r border-zinc-800/90 min-h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-zinc-800/90">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-zinc-100 via-zinc-300 to-zinc-500 text-zinc-950 flex items-center justify-center shrink-0">
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-bold text-base tracking-wider text-zinc-100 whitespace-nowrap shrink-0 font-[var(--font-display)]">
            VOXDROP
          </span>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 ${
                  active
                    ? 'bg-zinc-200 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'library' && stickerCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-zinc-700' : 'text-zinc-500'
                    }`}
                  >
                    {stickerCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom WhatsApp Linked Device Summary & Developer Credit */}
        <div className="p-4 border-t border-zinc-800/90 space-y-3">
          <button
            type="button"
            onClick={() => onSelectTab('link')}
            className="w-full text-left p-3 rounded-lg bg-[#18181b] border border-zinc-800 hover:border-zinc-600 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-400">WhatsApp Device</span>
              <Smartphone
                className={`w-3.5 h-3.5 ${isConnected ? 'text-emerald-400' : 'text-zinc-500'}`}
                aria-hidden="true"
              />
            </div>
            <p className="mt-1 text-sm font-semibold text-zinc-100 truncate">
              {isConnected ? waState.user?.name || 'Connected' : 'Not linked'}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400 font-mono tabular-nums truncate">
              {isConnected
                ? waState.user?.phone
                : waState.status === 'qr'
                ? 'Waiting for QR scan'
                : waState.status === 'pairing'
                ? 'Pairing code active'
                : 'Scan QR to send'}
            </p>
          </button>

          <div className="px-1 flex items-center justify-between text-[11px] text-zinc-500">
            <span className="uppercase tracking-wider font-mono text-[10px]">Dev</span>
            <span className="text-zinc-300 font-medium truncate">Chamalsha Liyanage</span>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Bottom Navigation (<15% viewport height) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#111114]/95 backdrop-blur-md border-t border-zinc-800 grid grid-cols-3"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors ${
                active ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
