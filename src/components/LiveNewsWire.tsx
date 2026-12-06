import { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  Sparkles,
  Image as ImageIcon,
  ExternalLink,
  AlertCircle,
  Clock,
} from "lucide-react";
import {
  LIVE_NEWS_REGIONS,
  type LiveNewsItem,
  type LiveNewsRegion,
  type LiveNewsSource,
  type OutputLanguage,
} from "../types";
import { safeFetchJson } from "../utils/safeFetchJson";

interface LiveNewsWireProps {
  language: OutputLanguage;
  defaultRegion?: LiveNewsRegion;
  autoRefreshEnabled?: boolean;
  onGenerateFromNews: (item: LiveNewsItem) => void;
  onMakeCardFromNews: (item: LiveNewsItem) => void;
  isGeneratingPost: boolean;
  activeGeneratingId: string | null;
}

const REGION_STORAGE_KEY = "viralnews_live_region_v1";
const AUTO_REFRESH_MS = 10 * 60 * 1000;

export function LiveNewsWire({
  language,
  defaultRegion,
  autoRefreshEnabled,
  onGenerateFromNews,
  onMakeCardFromNews,
  isGeneratingPost,
  activeGeneratingId,
}: LiveNewsWireProps) {
  const [region, setRegion] = useState<LiveNewsRegion>(() => {
    try {
      const saved = localStorage.getItem(REGION_STORAGE_KEY) as LiveNewsRegion | null;
      if (saved && LIVE_NEWS_REGIONS.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return defaultRegion || "Bihar";
  });

  const [items, setItems] = useState<LiveNewsItem[]>([]);
  const [sources, setSources] = useState<LiveNewsSource[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(autoRefreshEnabled ?? true);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (defaultRegion && LIVE_NEWS_REGIONS.includes(defaultRegion)) {
      setRegion(defaultRegion);
    }
  }, [defaultRegion]);

  useEffect(() => {
    if (typeof autoRefreshEnabled === "boolean") {
      setAutoRefresh(autoRefreshEnabled);
    }
  }, [autoRefreshEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(REGION_STORAGE_KEY, region);
    } catch {
      // Ignore storage errors
    }
  }, [region]);

  const fetchLiveNews = useCallback(
    async (force = false) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          region,
          language,
          ...(force ? { force: "1" } : {}),
        });
        const response = await safeFetchJson<{
          items?: LiveNewsItem[];
          sources?: LiveNewsSource[];
          fetchedAt?: string;
        }>(`/api/live-news?${params.toString()}`);
        const data = response.data;
        if (!response.ok) {
          throw new Error(data?.error || "Could not load latest news.");
        }
        setFailedImageIds({});
        setItems(Array.isArray(data.items) ? data.items : []);
        setSources(Array.isArray(data.sources) ? data.sources : []);
        setFetchedAt(data.fetchedAt || new Date().toISOString());
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to fetch live news.";
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [region, language]
  );

  // Automatically fetch live news on mount and whenever region or language changes
  useEffect(() => {
    fetchLiveNews(false);
  }, [fetchLiveNews]);

  // Background auto-refresh timer every 10 minutes
  useEffect(() => {
    if (!autoRefresh) return;
    const intervalId = window.setInterval(() => {
      fetchLiveNews(true);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(intervalId);
  }, [autoRefresh, fetchLiveNews]);

  const formattedTime = fetchedAt
    ? new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(fetchedAt))
    : null;

  return (
    <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Live Auto-News Feed
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Fresh web headlines load automatically — tap any story to write a viral post or design a
            news card.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {formattedTime && (
            <span className="font-mono-num inline-flex items-center gap-1 text-xs text-[#64748B] whitespace-nowrap">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Updated {formattedTime}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            aria-pressed={autoRefresh}
            className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              autoRefresh
                ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#6EE7B7]"
                : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8] hover:text-white"
            }`}
          >
            {autoRefresh ? "Auto-Refresh: 10m" : "Auto-Refresh: Off"}
          </button>

          <button
            type="button"
            onClick={() => fetchLiveNews(true)}
            disabled={isLoading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#161E2E] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{isLoading ? "Fetching..." : "Refresh News"}</span>
          </button>
        </div>
      </div>

      {/* Region Selector */}
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {LIVE_NEWS_REGIONS.map((reg) => {
          const isSelected = region === reg;
          return (
            <button
              key={reg}
              type="button"
              onClick={() => setRegion(reg)}
              className={`min-h-[40px] rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isSelected
                  ? "border-[#EF4444] bg-[#DC2626] text-white"
                  : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8] hover:border-[#334155] hover:text-white"
              }`}
            >
              {reg}
            </button>
          );
        })}
      </div>

      {/* Error State */}
      {error && !isLoading && (
        <div
          role="alert"
          className="mt-4 flex flex-col gap-3 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 text-sm text-[#FCA5A5]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchLiveNews(true)}
            className="min-h-[40px] rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] whitespace-nowrap shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Loading Skeleton Grid */}
      {isLoading && (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-xl border border-[#1E2636] bg-[#0B0F17] p-4"
            >
              <div className="space-y-2.5">
                <div className="aspect-video w-full animate-pulse rounded-lg bg-[#161E2E]" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-[#1B2435]" />
                <div className="h-5 w-11/12 animate-pulse rounded bg-[#1F293D]" />
                <div className="h-5 w-4/5 animate-pulse rounded bg-[#1F293D]" />
                <div className="h-3.5 w-full animate-pulse rounded bg-[#151D2C]" />
              </div>
              <div className="mt-4 flex gap-2">
                <div className="h-10 flex-1 animate-pulse rounded-lg bg-[#1A2233]" />
                <div className="h-10 w-28 animate-pulse rounded-lg bg-[#151D2C]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Populated Live News Grid */}
      {!isLoading && !error && items.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const isThisGenerating = isGeneratingPost && activeGeneratingId === item.id;
            const showThumb = Boolean(item.newsImageUrl) && !failedImageIds[item.id];
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-[#1E2636] bg-[#0B0F17] p-4 transition-colors hover:border-[#2E3B55]"
              >
                <div>
                  {showThumb && item.newsImageUrl && (
                    <div className="mb-3 aspect-video w-full overflow-hidden rounded-lg border border-[#1E2636] bg-[#141B29]">
                      <img
                        src={item.newsImageUrl}
                        alt={item.headline}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImageIds((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="h-full w-full object-cover object-top"
                      />
                    </div>
                  )}

                  {/* Quiet Unboxed Metadata */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#94A3B8]">
                    <span className="font-semibold text-[#FACC15]">{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.sourceName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.publishedHint}</span>
                  </div>

                  <h3 className="font-devanagari mt-2 text-[15px] font-bold leading-snug text-white">
                    {item.headline}
                  </h3>

                  <p className="font-devanagari mt-2 line-clamp-3 text-xs leading-relaxed text-[#94A3B8]">
                    {item.summary}
                  </p>
                </div>

                {/* One-Tap Action Buttons */}
                <div className="mt-4 flex items-center gap-2 pt-2 border-t border-[#161D2B]">
                  <button
                    type="button"
                    disabled={isGeneratingPost}
                    onClick={() => onGenerateFromNews(item)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isThisGenerating ? "Writing..." : "Write Viral Post"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onMakeCardFromNews(item)}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#2A364F] bg-[#141B29] px-3 py-2 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#EAB308]/60 hover:text-[#FACC15] whitespace-nowrap shrink-0"
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Make Card</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Grounded Source Citations */}
      {!isLoading && sources.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#1E2636] pt-3 text-[11px] text-[#64748B]">
          <span className="font-semibold text-[#94A3B8]">Sources:</span>
          {sources.map((src, idx) => (
            <a
              key={`${src.uri}-${idx}`}
              href={src.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#94A3B8] hover:text-white hover:underline max-w-[200px] truncate"
            >
              <span className="truncate">{src.title}</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
