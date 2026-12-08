import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  AudioWaveform,
  Download,
  Pause,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatBytes,
  formatSeconds,
  type StickerRecord,
} from '../utils/stickerSpec';

interface LibraryViewProps {
  stickers: StickerRecord[];
  onLoadInStudio: (sticker: StickerRecord) => void;
  onDeleteSticker: (id: string) => Promise<void>;
  onCreateNew: () => void;
}

export function LibraryView({
  stickers,
  onLoadInStudio,
  onDeleteSticker,
  onCreateNew,
}: LibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'static' | 'animated'>('all');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const filtered = stickers.filter((item) => {
    if (typeFilter === 'animated' && !item.isAnimated) return false;
    if (typeFilter === 'static' && item.isAnimated) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.packName.toLowerCase().includes(q) ||
      item.author.toLowerCase().includes(q)
    );
  });

  function handleTogglePlay(item: StickerRecord) {
    if (playingId === item.id) {
      audioRef.current?.pause();
      audioRef.current = null;
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(item.oggUrl);
    audioRef.current = audio;
    audio.onended = () => {
      setPlayingId(null);
      audioRef.current = null;
    };
    audio.play().catch(() => {
      setPlayingId(null);
    });
    setPlayingId(item.id);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Saved Audio Stickers
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Preview, download, or reload your locally encoded WebP + Opus audio stickers into the Studio.
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <AudioWaveform className="w-4 h-4" aria-hidden="true" />
          <span>New Sticker</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="library-search" className="sr-only">
            Search saved stickers
          </label>
          <input
            id="library-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, pack, or author..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-800 bg-[#111114] text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500/20"
          />
        </div>

        <div role="tablist" aria-label="Filter sticker type" className="inline-flex p-1 bg-[#141418] border border-zinc-800 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'static', label: 'Static' },
              { id: 'animated', label: 'Animated' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              role="tab"
              type="button"
              aria-selected={typeFilter === opt.id}
              onClick={() => setTypeFilter(opt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                typeFilter === opt.id
                  ? 'bg-zinc-200 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Populated List or Empty State */}
      {stickers.length === 0 ? (
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#18181b] border border-zinc-800 text-zinc-400 flex items-center justify-center mx-auto">
            <AudioWaveform className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-zinc-100">
            No built audio stickers yet
          </h2>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">
            Build your first 512×512 WebP + Ogg/Opus sticker in the Studio and it will appear here for instant re-sending or download.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onCreateNew}
              className="px-4 py-2 rounded-lg bg-zinc-200 text-zinc-950 text-sm font-semibold hover:bg-white transition-colors"
            >
              Create First Audio Sticker
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl p-10 text-center text-sm text-zinc-400">
          No stickers match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="bg-[#111114] border border-zinc-800/90 rounded-xl divide-y divide-zinc-800/90 overflow-hidden">
          {filtered.map((item) => {
            const isPlaying = playingId === item.id;
            return (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-900/60 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="relative w-14 h-14 rounded-lg bg-[#09090b] border border-zinc-800 shrink-0 overflow-hidden flex items-center justify-center p-1">
                    <img
                      src={item.webpUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-zinc-100 truncate">
                        {item.title}
                      </h3>
                      <span className="text-sm" aria-hidden="true">
                        {item.emoji}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                      {item.packName} · by {item.author}
                    </p>
                    <p className="text-xs text-zinc-400 font-mono tabular-nums mt-1">
                      {item.isAnimated ? 'Animated' : 'Static'} · WebP {formatBytes(item.webpBytes)} · Opus {formatBytes(item.oggBytes)} · {formatSeconds(item.durationSec)}
                      {item.sentCount > 0 ? ` · Sent ${item.sentCount}×` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleTogglePlay(item)}
                    aria-label={isPlaying ? `Stop '${item.title}'` : `Play '${item.title}'`}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
                      isPlaying
                        ? 'bg-zinc-200 border-zinc-200 text-zinc-950'
                        : 'bg-[#18181b] border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                    )}
                  </button>

                  <a
                    href={`${item.webpUrl}?download=1`}
                    download
                    aria-label={`Download WebP for '${item.title}'`}
                    className="w-9 h-9 rounded-lg border border-zinc-700 bg-[#18181b] text-zinc-200 hover:bg-zinc-800 flex items-center justify-center transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onLoadInStudio(item)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-zinc-700 bg-[#18181b] text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors whitespace-nowrap"
                  >
                    <span>Send / Edit</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteSticker(item.id)}
                    aria-label={`Delete '${item.title}'`}
                    className="w-9 h-9 rounded-lg border border-zinc-800 bg-[#18181b] text-zinc-400 hover:text-red-400 hover:border-red-900 hover:bg-red-950/50 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
