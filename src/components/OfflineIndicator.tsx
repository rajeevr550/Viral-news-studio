import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../hooks/usePWAInstall";

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 left-4 z-50 flex items-center gap-2 rounded-xl border border-[#F59E0B]/40 bg-[#1F170A]/95 px-3 py-2 text-xs font-semibold text-[#FDE68A] shadow-xl md:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
      <span>Offline Mode — Cached interface ready</span>
    </div>
  );
}
