import { Pause, Play } from 'lucide-react';
import {
  formatSeconds,
  MAX_STICKER_DURATION_SEC,
  MIN_STICKER_DURATION_SEC,
} from '../utils/stickerSpec';

interface AudioTrimmerProps {
  waveform: number[];
  sourceDurationSec: number;
  startSec: number;
  durationSec: number;
  isPlaying: boolean;
  playProgress: number;
  onChangeStart: (nextStart: number) => void;
  onChangeDuration: (nextDuration: number) => void;
  onTogglePlay: () => void;
}

export function AudioTrimmer({
  waveform,
  sourceDurationSec,
  startSec,
  durationSec,
  isPlaying,
  playProgress,
  onChangeStart,
  onChangeDuration,
  onTogglePlay,
}: AudioTrimmerProps) {
  const safeSource = Math.max(MIN_STICKER_DURATION_SEC, sourceDurationSec);
  const maxAllowedDuration = Math.min(MAX_STICKER_DURATION_SEC, safeSource);
  const maxStart = Math.max(0, Number((safeSource - durationSec).toFixed(1)));

  const windowStartPct = (startSec / safeSource) * 100;
  const windowWidthPct = Math.min(100 - windowStartPct, (durationSec / safeSource) * 100);
  const playheadPct = windowStartPct + windowWidthPct * playProgress;

  const bars = waveform.length > 0 ? waveform : Array.from({ length: 48 }, () => 30);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Stop audio clip preview' : 'Play trimmed audio clip'}
            className="w-10 h-10 rounded-lg bg-zinc-200 text-zinc-950 hover:bg-white flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
            )}
          </button>
          <div>
            <p className="text-sm font-medium text-zinc-100">Trim audio window</p>
            <p className="text-xs text-zinc-400 font-mono tabular-nums">
              {formatSeconds(startSec)} – {formatSeconds(startSec + durationSec)} · {formatSeconds(durationSec)} clip
            </p>
          </div>
        </div>
        <span className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap">
          Source {formatSeconds(safeSource)}
        </span>
      </div>

      {/* Waveform Timeline */}
      <div
        className="relative h-20 rounded-lg bg-[#09090b] border border-zinc-800 px-3 py-2.5 overflow-hidden select-none"
        aria-label="Audio waveform trim preview"
      >
        {/* Active selection highlight */}
        <div
          className="absolute inset-y-0 bg-zinc-200/10 border-x border-zinc-400/50 pointer-events-none transition-all duration-100"
          style={{
            left: `${windowStartPct}%`,
            width: `${windowWidthPct}%`,
          }}
        />

        {/* Live playhead */}
        {isPlaying && (
          <div
            className="absolute inset-y-0 w-0.5 bg-white pointer-events-none"
            style={{ left: `${Math.min(100, playheadPct)}%` }}
          />
        )}

        {/* Bars */}
        <div className="relative z-10 h-full flex items-center gap-[3px]">
          {bars.map((amp, idx) => {
            const barPct = ((idx + 0.5) / bars.length) * 100;
            const inWindow = barPct >= windowStartPct && barPct <= windowStartPct + windowWidthPct;
            const heightPct = Math.max(14, Math.min(100, amp));
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors ${
                  inWindow ? 'bg-zinc-200' : 'bg-zinc-700'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            );
          })}
        </div>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="trim-start-slider" className="font-medium text-zinc-300">
              Start offset
            </label>
            <span className="font-mono tabular-nums text-zinc-400">
              {formatSeconds(startSec)}
            </span>
          </div>
          <input
            id="trim-start-slider"
            type="range"
            min={0}
            max={maxStart}
            step={0.1}
            value={Math.min(startSec, maxStart)}
            disabled={maxStart <= 0}
            onChange={(e) => onChangeStart(Number(e.target.value))}
            className="w-full studio-slider disabled:opacity-35"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="trim-duration-slider" className="font-medium text-zinc-300">
              Sticker duration
            </label>
            <span className="font-mono tabular-nums text-zinc-400">
              {formatSeconds(durationSec)} / {formatSeconds(maxAllowedDuration)}
            </span>
          </div>
          <input
            id="trim-duration-slider"
            type="range"
            min={MIN_STICKER_DURATION_SEC}
            max={maxAllowedDuration}
            step={0.1}
            value={Math.min(durationSec, maxAllowedDuration)}
            onChange={(e) => onChangeDuration(Number(e.target.value))}
            className="w-full studio-slider"
          />
        </div>
      </div>
    </div>
  );
}
