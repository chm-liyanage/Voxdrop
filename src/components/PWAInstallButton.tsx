import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#18181b] text-zinc-100 hover:bg-zinc-800 hover:border-zinc-500 transition-colors font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS || isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#18181b] text-zinc-200 hover:bg-zinc-800 transition-colors font-medium whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-sm'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{isAndroid ? 'Add to Home' : 'Install on iOS'}</span>
        </button>

        {showGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install VOXDROP on mobile"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div className="w-full max-w-sm rounded-xl bg-[#111114] border border-zinc-800 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-zinc-100">
                  {isAndroid ? 'Install VOXDROP on Android' : 'Install VOXDROP on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="text-zinc-400 hover:text-zinc-100"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              {isAndroid ? (
                <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed list-decimal list-inside">
                  <li>
                    Open this address in <strong className="text-zinc-100">Google Chrome</strong> on Android.
                  </li>
                  <li>
                    Tap the <strong className="text-zinc-100">⋮ Menu</strong> icon in the top-right corner.
                  </li>
                  <li>
                    Tap <strong className="text-zinc-100">Add to Home screen</strong> or{' '}
                    <strong className="text-zinc-100">Install app</strong> to run VOXDROP full-screen.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2 text-xs text-zinc-300 leading-relaxed list-decimal list-inside">
                  <li>
                    Tap the <strong className="text-zinc-100">Share</strong> button in Safari.
                  </li>
                  <li>
                    Scroll down and tap <strong className="text-zinc-100">Add to Home Screen</strong>.
                  </li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2 rounded-lg bg-zinc-200 text-zinc-950 text-xs font-semibold hover:bg-white transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
