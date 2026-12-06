import { useState } from "react";
import { Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
  onFallbackAction?: () => void;
}

export function PWAInstallButton({ compact = false, onFallbackAction }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#10B981] font-bold text-[#052E16] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0 ${
          compact ? "h-8 px-2.5 text-xs" : "min-h-[42px] px-4 py-2 text-xs"
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#131924] font-semibold text-white transition-colors hover:bg-[#1E293E] whitespace-nowrap shrink-0 ${
            compact ? "h-8 px-2.5 text-xs" : "min-h-[42px] px-4 py-2 text-xs"
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" aria-hidden="true" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[#242E42] bg-[#111620] p-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-white">Install on iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[#CBD5E1]">
                1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{" "}
                <strong className="text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 min-h-[40px] w-full rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (onFallbackAction) {
    return (
      <button
        type="button"
        onClick={onFallbackAction}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#131924] font-semibold text-[#E2E8F0] transition-colors hover:bg-[#1E293E] whitespace-nowrap shrink-0 ${
          compact ? "h-8 px-2.5 text-xs" : "min-h-[42px] px-4 py-2 text-xs"
        }`}
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
        <span>Get APK</span>
      </button>
    );
  }

  return null;
}
