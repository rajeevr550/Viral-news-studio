import { useCallback, useEffect, useRef, useState } from "react";
import {
  Play,
  Square,
  Zap,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Share2,
  Trash2,
  Clock,
} from "lucide-react";
import {
  CARD_BADGES,
  LIVE_NEWS_REGIONS,
  PRESET_BACKGROUNDS,
  formatPageHandle,
  type CardBadge,
  type CardDesignState,
  type GeneratedPostResult,
  type LiveNewsItem,
  type LiveNewsRegion,
  type OutputLanguage,
  type PresetBackgroundId,
  type ThemePresetId,
} from "../types";
import { renderNewsCardToDataUrl } from "../utils/renderNewsCard";
import { safeFetchJson } from "../utils/safeFetchJson";

interface AutoPostHistoryItem {
  id: string;
  headline: string;
  caption: string;
  cardImageDataUrl: string;
  cardDesign: CardDesignState;
  post: GeneratedPostResult;
  region: LiveNewsRegion;
  createdAt: string;
  status: "published" | "ready";
  permalinkUrl?: string;
}

interface AutoPostPanelProps {
  pageName: string;
  showWatermark: boolean;
  themeId: ThemePresetId;
  fbDirectConfigured: boolean;
  enabled: boolean;
  onEnabledChange: (next: boolean) => void;
  intervalMinutes: number;
  onIntervalChange: (mins: number) => void;
  region: LiveNewsRegion;
  onRegionChange: (region: LiveNewsRegion) => void;
  language: OutputLanguage;
  onLanguageChange: (lang: OutputLanguage) => void;
  runNowSignal: number;
  clearHistorySignal: number;
  onStatusChange?: (isRunning: boolean, stageMessage: string | null) => void;
  onSyncGeneratedOutput: (
    post: GeneratedPostResult,
    cardDesign: CardDesignState,
    caption: string
  ) => void;
  onOpenInCardStudio: (
    post: GeneratedPostResult,
    cardDesign: CardDesignState,
    caption: string
  ) => void;
  onToast: (message: string) => void;
}

const INTERVAL_OPTIONS = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 60, label: "1 hr" },
  { minutes: 120, label: "2 hr" },
] as const;

const POSTED_KEYS_STORAGE = "viralnews_autopost_seen_v1";

function normalizeHeadlineKey(headline: string): string {
  return headline.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 65);
}

function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, secondsLeft);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function buildCaptionFromPost(post: GeneratedPostResult): string {
  return [
    post.headline,
    "",
    ...post.paragraphs.flatMap((p) => [p, ""]),
    post.engagementQuestion,
    "",
    post.hashtags.join(" "),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function AutoPostPanel({
  pageName,
  showWatermark,
  themeId,
  fbDirectConfigured,
  enabled,
  onEnabledChange,
  intervalMinutes,
  onIntervalChange,
  region,
  onRegionChange,
  language,
  onLanguageChange,
  runNowSignal,
  clearHistorySignal,
  onStatusChange,
  onSyncGeneratedOutput,
  onOpenInCardStudio,
  onToast,
}: AutoPostPanelProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [stageMessage, setStageMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [secondsToNextRun, setSecondsToNextRun] = useState<number>(0);
  const [history, setHistory] = useState<AutoPostHistoryItem[]>([]);

  const [postedKeys, setPostedKeys] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(POSTED_KEYS_STORAGE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage issues
    }
    return [];
  });

  const runningRef = useRef(false);
  const postedKeysRef = useRef<string[]>(postedKeys);
  postedKeysRef.current = postedKeys;

  useEffect(() => {
    try {
      localStorage.setItem(POSTED_KEYS_STORAGE, JSON.stringify(postedKeys.slice(-50)));
    } catch {
      // Ignore storage issues
    }
  }, [postedKeys]);

  const runAutoPostCycle = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setIsRunning(true);
    setErrorMessage(null);

    try {
      // Step 1: Fetch fresh live news from server RSS wire
      setStageMessage(`Fetching latest ${region} news...`);
      const newsParams = new URLSearchParams({
        region,
        language,
        force: "1",
      });
      const newsResp = await safeFetchJson<{ items?: LiveNewsItem[] }>(
        `/api/live-news?${newsParams.toString()}`
      );
      const newsData = newsResp.data;
      if (!newsResp.ok || !Array.isArray(newsData.items) || newsData.items.length === 0) {
        throw new Error(newsData?.error || "No live news stories returned right now.");
      }

      const liveItems = newsData.items;
      const seenSet = new Set(postedKeysRef.current);
      const picked =
        liveItems.find((item) => !seenSet.has(normalizeHeadlineKey(item.headline))) ?? null;

      if (!picked) {
        setStageMessage(null);
        onToast("All latest headlines in this region were already auto-posted.");
        return;
      }

      // Step 2: Generate viral Hindi/Hinglish post via Gemini API
      setStageMessage("Writing viral Hindi/Hinglish post with AI...");
      const cleanPageName = pageName.trim() || "Bihar Samvad";
      const genResp = await safeFetchJson<GeneratedPostResult>("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: `${picked.headline}${picked.summary ? ` — ${picked.summary}` : ""} (Source: ${picked.sourceName}, Category: ${picked.category})`,
          category: picked.category,
          language,
          pageName: cleanPageName,
          newsImageUrl: picked.newsImageUrl ?? null,
        }),
      });
      const genData = genResp.data;
      if (!genResp.ok) {
        throw new Error(genData?.error || "AI post generation failed.");
      }

      const matchedNewsImage = picked.newsImageUrl || genData.newsImageUrl || null;
      const matchedThemeId: ThemePresetId =
        genData.suggestedThemeId || picked.suggestedThemeId || themeId;

      const post: GeneratedPostResult = {
        headline: genData.headline,
        paragraphs: genData.paragraphs || [],
        engagementQuestion: genData.engagementQuestion || "",
        hashtags: genData.hashtags || [],
        cardHeadline: genData.cardHeadline || picked.headline,
        cardSubheadline:
          genData.cardSubheadline || `${picked.category} · ${picked.sourceName}`,
        suggestedBadge: CARD_BADGES.includes(genData.suggestedBadge)
          ? (genData.suggestedBadge as CardBadge)
          : CARD_BADGES.includes(picked.suggestedBadge)
            ? picked.suggestedBadge
            : "बड़ी खबर",
        suggestedBgId: PRESET_BACKGROUNDS.some((bg) => bg.id === genData.suggestedBgId)
          ? (genData.suggestedBgId as PresetBackgroundId)
          : PRESET_BACKGROUNDS.some((bg) => bg.id === picked.suggestedBgId)
            ? picked.suggestedBgId
            : "studio",
        suggestedThemeId: matchedThemeId,
        suggestedDateline: genData.suggestedDateline || picked.suggestedDateline,
        newsImageUrl: matchedNewsImage,
      };

      const fullCaption = buildCaptionFromPost(post);

      // Step 3: Render 1080x1350 News Graphic Card offscreen matched to the story
      setStageMessage("Designing story-matched 1080×1350 news card...");
      const todayLabel = new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
        .format(new Date())
        .toUpperCase();

      const builtCardDesign: CardDesignState = {
        headline: post.cardHeadline,
        subheadline: post.cardSubheadline,
        badge: post.suggestedBadge,
        themeId: matchedThemeId,
        cardLayout: matchedNewsImage ? "split" : "overlay",
        backgroundType: matchedNewsImage ? "news" : "preset",
        newsImageUrl: matchedNewsImage,
        presetBgId: post.suggestedBgId,
        uploadedImageUrl: null,
        socialHandle: formatPageHandle(cleanPageName),
        dateline: post.suggestedDateline || `${region.toUpperCase()} · ${todayLabel}`,
        headlineSize: 64,
        highlightColor: "gold",
        scrimStrength: 90,
      };

      const cardImageDataUrl = await renderNewsCardToDataUrl({
        cardDesign: builtCardDesign,
        pageName: cleanPageName,
        showWatermark,
        mimeType: "image/jpeg",
        quality: 0.92,
      });

      // Sync latest output into Post Preview + Card Designer tabs
      onSyncGeneratedOutput(post, builtCardDesign, fullCaption);

      // Step 4: Auto-Publish directly to Facebook Page if secrets are configured
      let status: "published" | "ready" = "ready";
      let permalinkUrl: string | undefined;

      if (fbDirectConfigured) {
        setStageMessage("Publishing Photo + Post to Facebook Page...");
        const pubResp = await safeFetchJson<{ permalinkUrl?: string; code?: string }>(
          "/api/facebook/publish",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              caption: fullCaption,
              imageDataUrl: cardImageDataUrl,
            }),
          }
        );
        const pubData = pubResp.data;
        if (pubResp.ok) {
          status = "published";
          permalinkUrl = pubData.permalinkUrl;
        } else {
          // Keep the generated Photo + Post in the ready-to-share queue while showing the FB token message
          setErrorMessage(pubData?.error || "Facebook Page auto-publish failed.");
        }
      }

      const newKey = normalizeHeadlineKey(picked.headline);
      setPostedKeys((prev) => [...prev, newKey].slice(-50));

      const historyEntry: AutoPostHistoryItem = {
        id: `auto-${Date.now()}`,
        headline: post.cardHeadline,
        caption: fullCaption,
        cardImageDataUrl,
        cardDesign: builtCardDesign,
        post,
        region,
        createdAt: new Date().toISOString(),
        status,
        permalinkUrl,
      };

      setHistory((prev) => [historyEntry, ...prev].slice(0, 6));
      onToast(
        status === "published"
          ? "Auto-posted Photo + Post live on Facebook Page!"
          : "Photo + Post created & saved in queue below!"
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Auto-post cycle failed.";
      setErrorMessage(msg);
    } finally {
      setStageMessage(null);
      setIsRunning(false);
      runningRef.current = false;
    }
  }, [
    fbDirectConfigured,
    language,
    onSyncGeneratedOutput,
    onToast,
    pageName,
    region,
    showWatermark,
    themeId,
  ]);

  useEffect(() => {
    onStatusChange?.(isRunning, stageMessage);
  }, [isRunning, onStatusChange, stageMessage]);

  const lastRunSignalRef = useRef(runNowSignal);
  useEffect(() => {
    if (runNowSignal > lastRunSignalRef.current) {
      lastRunSignalRef.current = runNowSignal;
      void runAutoPostCycle();
    }
  }, [runNowSignal, runAutoPostCycle]);

  const lastClearSignalRef = useRef(clearHistorySignal);
  useEffect(() => {
    if (clearHistorySignal > lastClearSignalRef.current) {
      lastClearSignalRef.current = clearHistorySignal;
      setHistory([]);
      setPostedKeys([]);
    }
  }, [clearHistorySignal]);

  // Real scheduler countdown when Auto-Post Mode is ON
  useEffect(() => {
    if (!enabled) {
      setSecondsToNextRun(0);
      return;
    }

    const totalSec = intervalMinutes * 60;
    setSecondsToNextRun(totalSec);

    const timer = window.setInterval(() => {
      setSecondsToNextRun((prev) => {
        if (prev <= 1) {
          void runAutoPostCycle();
          return totalSec;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [enabled, intervalMinutes, runAutoPostCycle]);

  const handleToggleAutoPost = () => {
    if (!enabled) {
      onEnabledChange(true);
      onToast(`Auto-Post Mode enabled (every ${intervalMinutes}m)`);
      // Run first automated cycle right away when switching ON
      void runAutoPostCycle();
    } else {
      onEnabledChange(false);
      onToast("Auto-Post Mode paused");
    }
  };

  const handleQuickShareQueuedItem = async (item: AutoPostHistoryItem) => {
    try {
      await navigator.clipboard.writeText(item.caption).catch(() => {});

      const res = await fetch(item.cardImageDataUrl);
      const blob = await res.blob();
      const isJpeg = item.cardImageDataUrl.startsWith("data:image/jpeg");
      const mimeType = isJpeg ? "image/jpeg" : "image/png";
      const ext = isJpeg ? "jpg" : "png";
      const filename = `viralnews-auto-card.${ext}`;
      const file = new File([blob], filename, { type: mimeType });

      if (
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: pageName.trim() || "ViralNews Studio AI",
          text: item.caption,
        });
        onToast("Shared Photo + Caption copied");
        return;
      }

      const link = document.createElement("a");
      link.download = filename;
      link.href = item.cardImageDataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onToast("Photo downloaded & Post caption copied for Facebook");
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      onToast("Could not share item. Try opening it in Card Studio.");
    }
  };

  return (
    <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Auto-Post Mode
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Automatically picks fresh news, writes the viral Hindi/Hinglish post, designs the
            1080×1350 card, and{" "}
            {fbDirectConfigured
              ? "publishes directly to your Facebook Page."
              : "queues ready-to-share Facebook bundles (add FB secrets for hands-free auto-posting)."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {enabled && (
            <span className="font-mono-num inline-flex items-center gap-1.5 text-xs font-semibold text-[#FACC15] whitespace-nowrap">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Next: {formatCountdown(secondsToNextRun)}</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleAutoPost}
            aria-pressed={enabled}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
              enabled
                ? "bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                : "bg-[#10B981] text-[#052E16] hover:bg-[#34D399]"
            }`}
          >
            {enabled ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop Auto-Post</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Start Auto-Post</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => void runAutoPostCycle()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#2A364F] bg-[#161E2E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E293E] disabled:opacity-60 whitespace-nowrap"
          >
            {isRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="h-3.5 w-3.5 text-[#FACC15]" aria-hidden="true" />
            )}
            <span>{isRunning ? "Running..." : "Run Now"}</span>
          </button>
        </div>
      </div>

      {/* Controls Strip: Interval, Region, Language */}
      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#1E2636] pt-4 sm:grid-cols-3">
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-[#94A3B8]">
            Schedule Interval
          </span>
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#1E2636] bg-[#0B0F17] p-1">
            {INTERVAL_OPTIONS.map((opt) => (
              <button
                key={opt.minutes}
                type="button"
                onClick={() => onIntervalChange(opt.minutes)}
                className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  intervalMinutes === opt.minutes
                    ? "bg-[#DC2626] text-white"
                    : "text-[#94A3B8] hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="autopost-region" className="mb-1.5 block text-[11px] font-semibold text-[#94A3B8]">
            Auto-News Region
          </label>
          <select
            id="autopost-region"
            value={region}
            onChange={(e) => onRegionChange(e.target.value as LiveNewsRegion)}
            className="h-[46px] w-full rounded-lg border border-[#242E42] bg-[#0B0F17] px-3 text-xs font-semibold text-white focus:border-[#EF4444] focus:outline-none"
          >
            {LIVE_NEWS_REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-[#94A3B8]">
            Auto-Post Language
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#1E2636] bg-[#0B0F17] p-1">
            <button
              type="button"
              onClick={() => onLanguageChange("hindi")}
              className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                language === "hindi"
                  ? "bg-[#EAB308] text-[#090C11]"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => onLanguageChange("hinglish")}
              className={`min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                language === "hinglish"
                  ? "bg-[#EAB308] text-[#090C11]"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              Hinglish
            </button>
          </div>
        </div>
      </div>

      {/* Live Pipeline Stage Indicator */}
      {isRunning && stageMessage && (
        <div
          aria-live="polite"
          className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#EAB308]/35 bg-[#EAB308]/10 px-4 py-3 text-xs font-semibold text-[#FDE047]"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          <span>{stageMessage}</span>
        </div>
      )}

      {/* Error Feedback */}
      {errorMessage && !isRunning && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#FCA5A5]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Auto-Post Mode Connection Note when FB Direct Secrets aren't set yet */}
      {!fbDirectConfigured && (
        <p className="mt-3 text-[11px] leading-relaxed text-[#64748B]">
          Direct Facebook Page posting requires{" "}
          <span className="font-mono-num text-[#94A3B8]">FACEBOOK_PAGE_ID</span> and{" "}
          <span className="font-mono-num text-[#94A3B8]">FACEBOOK_PAGE_ACCESS_TOKEN</span> in{" "}
          <strong className="text-[#CBD5E1]">Settings &gt; Secrets</strong>. Until then, Auto-Post
          automatically creates both the viral post and 1080×1350 card into your ready-to-share
          queue below.
        </p>
      )}

      {/* Recent Auto-Post Queue / Published Log */}
      {history.length > 0 && (
        <div className="mt-5 border-t border-[#1E2636] pt-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#CBD5E1]">
              Auto-Post Activity ({history.length})
            </h3>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                setPostedKeys([]);
                onToast("Auto-post history & duplicate filter cleared");
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {history.map((item) => {
              const timeStr = new Intl.DateTimeFormat("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              }).format(new Date(item.createdAt));

              return (
                <div
                  key={item.id}
                  className="flex gap-3 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-3"
                >
                  <img
                    src={item.cardImageDataUrl}
                    alt={item.headline}
                    referrerPolicy="no-referrer"
                    className="h-24 w-18 shrink-0 rounded-lg border border-[#242E42] object-cover"
                  />
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                        <span
                          className={
                            item.status === "published"
                              ? "font-semibold text-[#34D399]"
                              : "font-semibold text-[#FACC15]"
                          }
                        >
                          {item.status === "published" ? "Published to Facebook" : "Ready to Share"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{timeStr}</span>
                      </div>
                      <p className="font-devanagari mt-1 line-clamp-2 text-xs font-bold leading-snug text-white">
                        {item.headline}
                      </p>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {item.status === "published" && item.permalinkUrl ? (
                        <a
                          href={item.permalinkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#60A5FA] hover:underline"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                          <span>View on Facebook</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleQuickShareQueuedItem(item)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#1877F2] px-3 py-1 text-xs font-bold text-white hover:bg-[#166FE5] whitespace-nowrap"
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Share Now</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onOpenInCardStudio(item.post, item.cardDesign, item.caption)
                        }
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-[#242E42] bg-[#141B29] px-2.5 py-1 text-xs font-semibold text-[#CBD5E1] hover:text-white whitespace-nowrap"
                      >
                        Edit Card
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
