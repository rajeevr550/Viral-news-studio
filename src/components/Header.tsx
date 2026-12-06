import {
  Newspaper,
  Image as ImageIcon,
  IndianRupee,
  SlidersHorizontal,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";
import type { StudioTab } from "../types";

interface HeaderProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  pageName: string;
  onPageNameChange: (name: string) => void;
  showWatermark: boolean;
  onToggleWatermark: () => void;
}

const NAV_ITEMS: Array<{
  id: StudioTab;
  label: string;
  mobileLabel: string;
  icon: typeof Newspaper;
}> = [
  { id: "generator", label: "Post Generator", mobileLabel: "Post AI", icon: Newspaper },
  { id: "designer", label: "Card Designer", mobileLabel: "Card Studio", icon: ImageIcon },
  { id: "earnings", label: "Earnings Planner", mobileLabel: "Earnings", icon: IndianRupee },
  { id: "admin", label: "Admin Panel", mobileLabel: "Admin", icon: SlidersHorizontal },
];

export function Header({
  activeTab,
  onTabChange,
  pageName,
  onPageNameChange,
  showWatermark,
  onToggleWatermark,
}: HeaderProps) {
  return (
    <>
      <header className="border-b border-[#1E2636] bg-[#0D1118]/95 backdrop-blur-md md:sticky md:top-0 md:z-40">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:h-16 md:flex-row md:items-center md:justify-between md:gap-8 md:px-6 md:py-0">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onTabChange("generator")}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] rounded-md"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#DC2626] text-sm font-extrabold tracking-tight text-white">
                VN
              </span>
              <span className="text-base font-extrabold tracking-tight text-white md:text-lg">
                ViralNews Studio <span className="text-[#FACC15]">AI</span>
              </span>
            </button>

            <div className="md:hidden">
              <PWAInstallButton compact onFallbackAction={() => onTabChange("admin")} />
            </div>
          </div>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav
            aria-label="Studio workspace navigation"
            className="hidden md:flex items-center md:gap-5 lg:gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative py-5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] ${
                    isActive ? "text-white" : "text-[#94A3B8] hover:text-[#E2E8F0]"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#EF4444]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Customizable Page/Brand Identity & Watermark Toggle */}
          <div className="flex items-center gap-2.5 shrink-0">
            <label className="sr-only" htmlFor="studio-page-brand-name">
              Page or Brand Name
            </label>
            <div className="flex flex-1 items-center rounded-lg border border-[#242E42] bg-[#131924] px-3 focus-within:border-[#EF4444] md:w-40 lg:w-44 md:flex-none">
              <span className="mr-2 text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0">
                Page
              </span>
              <input
                id="studio-page-brand-name"
                type="text"
                value={pageName}
                onChange={(e) => onPageNameChange(e.target.value)}
                maxLength={40}
                placeholder="Bihar Samvad"
                className="h-10 w-full bg-transparent text-sm font-semibold text-white placeholder-[#475569] focus:outline-none md:h-9"
              />
            </div>

            <button
              type="button"
              onClick={onToggleWatermark}
              aria-pressed={showWatermark}
              title={showWatermark ? "Brand watermark enabled on cards" : "Brand watermark hidden on cards"}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 md:h-9 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] ${
                showWatermark
                  ? "border-[#EAB308]/50 bg-[#EAB308]/12 text-[#FACC15] hover:bg-[#EAB308]/20"
                  : "border-[#242E42] bg-[#131924] text-[#94A3B8] hover:text-white"
              }`}
            >
              {showWatermark ? (
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{showWatermark ? "Watermark On" : "Watermark Off"}</span>
            </button>

            <div className="hidden md:flex">
              <PWAInstallButton compact onFallbackAction={() => onTabChange("admin")} />
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Thumb Navigation (< 8% viewport height, strictly within 15% cap) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1E2636] bg-[#0D1118]/95 backdrop-blur-md md:hidden pb-safe"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive ? "text-[#EF4444]" : "text-[#94A3B8]"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
