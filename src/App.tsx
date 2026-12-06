import { useCallback, useEffect, useState } from "react";
import { Header } from "./components/Header";
import { AutoPostPanel } from "./components/AutoPostPanel";
import { PostGeneratorTab } from "./components/PostGeneratorTab";
import { CardDesignerTab } from "./components/CardDesignerTab";
import { EarningsPlannerTab } from "./components/EarningsPlannerTab";
import { AdminPanelTab } from "./components/AdminPanelTab";
import { OfflineIndicator } from "./components/OfflineIndicator";
import {
  CARD_BADGES,
  PRESET_BACKGROUNDS,
  THEME_PRESETS,
  formatPageHandle,
  type CardBadge,
  type CardDesignState,
  type GeneratedPostResult,
  type LiveNewsItem,
  type LiveNewsRegion,
  type OutputLanguage,
  type PresetBackgroundId,
  type StudioGlobalConfig,
  type StudioTab,
  type ThemePresetId,
} from "./types";

const PAGE_NAME_STORAGE_KEY = "viralnews_page_name_v1";
const WATERMARK_STORAGE_KEY = "viralnews_show_watermark_v1";

function createDefaultCardDesign(pageName: string): CardDesignState {
  const todayLabel = new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(new Date())
    .toUpperCase();

  return {
    headline: "बिहार के 14 जिलों में भारी बारिश और वज्रपात का अलर्ट, प्रशासन ने जारी की एडवाइजरी",
    subheadline: "अगले 48 घंटे सतर्क रहने की अपील, निचले इलाकों में आपदा प्रबंधन टीम तैनात",
    badge: "बड़ी खबर",
    themeId: "crimson",
    cardLayout: "overlay",
    backgroundType: "preset",
    newsImageUrl: null,
    presetBgId: "flood",
    uploadedImageUrl: null,
    socialHandle: formatPageHandle(pageName),
    dateline: `BIHAR · ${todayLabel}`,
    headlineSize: 66,
    highlightColor: "gold",
    scrimStrength: 90,
  };
}

function formatGeneratedPostCaption(post: GeneratedPostResult): string {
  const sections = [
    post.headline,
    "",
    ...post.paragraphs.flatMap((p) => [p, ""]),
    post.engagementQuestion,
    "",
    post.hashtags.join(" "),
  ];
  return sections.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("generator");

  const [pageName, setPageName] = useState<string>(() => {
    try {
      return localStorage.getItem(PAGE_NAME_STORAGE_KEY) || "Bihar Samvad";
    } catch {
      return "Bihar Samvad";
    }
  });

  const [showWatermark, setShowWatermark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(WATERMARK_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const [studioConfig, setStudioConfig] = useState<StudioGlobalConfig>({
    pageName,
    showWatermark,
    defaultRegion: "Bihar",
    defaultLanguage: "hindi",
    defaultThemeId: "crimson",
    defaultCardLayout: "split",
    autoPostEnabled: false,
    autoPostIntervalMinutes: 30,
    liveFeedAutoRefresh: true,
  });

  // Admin session Bearer token lives strictly in React memory (never localStorage/sessionStorage)
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);

  // Synchronized Auto-Post controls shared between AutoPostPanel and AdminPanelTab
  const [autoPostEnabled, setAutoPostEnabled] = useState(false);
  const [autoPostIntervalMinutes, setAutoPostIntervalMinutes] = useState<number>(30);
  const [autoPostRegion, setAutoPostRegion] = useState<LiveNewsRegion>("Bihar");
  const [autoPostLanguage, setAutoPostLanguage] = useState<OutputLanguage>("hindi");
  const [autoPostRunning, setAutoPostRunning] = useState(false);
  const [autoPostStage, setAutoPostStage] = useState<string | null>(null);
  const [autoPostRunSignal, setAutoPostRunSignal] = useState(0);
  const [autoPostClearSignal, setAutoPostClearSignal] = useState(0);

  const [generatedPost, setGeneratedPost] = useState<GeneratedPostResult | null>(null);
  const [publishCaption, setPublishCaption] = useState<string>("");
  const [fbDirectConfigured, setFbDirectConfigured] = useState<boolean>(false);
  const [cardDesign, setCardDesign] = useState<CardDesignState>(() =>
    createDefaultCardDesign(pageName)
  );
  const [handleManuallyEdited, setHandleManuallyEdited] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const applyStudioConfig = useCallback((cfg: StudioGlobalConfig) => {
    setStudioConfig(cfg);
    setPageName(cfg.pageName);
    setShowWatermark(cfg.showWatermark);
    setAutoPostEnabled(cfg.autoPostEnabled);
    setAutoPostIntervalMinutes(cfg.autoPostIntervalMinutes);
    setAutoPostRegion(cfg.defaultRegion);
    setAutoPostLanguage(cfg.defaultLanguage);
    setCardDesign((prev) => ({
      ...prev,
      themeId: cfg.defaultThemeId,
      cardLayout: prev.newsImageUrl ? cfg.defaultCardLayout : prev.cardLayout,
    }));
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/facebook/status")
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((data) => {
        if (active && typeof data?.configured === "boolean") {
          setFbDirectConfigured(data.configured);
        }
      })
      .catch(() => {
        // Default to native share sheet + clipboard mode
      });

    fetch("/api/studio/config")
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg: StudioGlobalConfig | null) => {
        if (active && cfg && typeof cfg.pageName === "string") {
          applyStudioConfig(cfg);
        }
      })
      .catch(() => {
        // Keep local defaults
      });

    return () => {
      active = false;
    };
  }, [applyStudioConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(PAGE_NAME_STORAGE_KEY, pageName);
    } catch {
      // Ignore storage errors
    }
  }, [pageName]);

  useEffect(() => {
    try {
      localStorage.setItem(WATERMARK_STORAGE_KEY, String(showWatermark));
    } catch {
      // Ignore storage errors
    }
  }, [showWatermark]);

  // Keep footer social handle synced with Page Name until user explicitly customizes it
  useEffect(() => {
    if (!handleManuallyEdited) {
      setCardDesign((prev) => ({
        ...prev,
        socialHandle: formatPageHandle(pageName),
      }));
    }
  }, [pageName, handleManuallyEdited]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handlePostGenerated = useCallback((post: GeneratedPostResult) => {
    setGeneratedPost(post);
    setPublishCaption(formatGeneratedPostCaption(post));
  }, []);

  const handleCardDesignChange = useCallback(
    (updater: (prev: CardDesignState) => CardDesignState) => {
      setCardDesign((prev) => {
        const next = updater(prev);
        if (next.socialHandle !== prev.socialHandle) {
          setHandleManuallyEdited(true);
        }
        return next;
      });
    },
    []
  );

  const handleResetCardDesign = useCallback(() => {
    setHandleManuallyEdited(false);
    setCardDesign(createDefaultCardDesign(pageName));
    showToast("Card reset to default template");
  }, [pageName, showToast]);

  const handleSendToCardDesigner = useCallback(
    (post: GeneratedPostResult) => {
      const validBadge: CardBadge = CARD_BADGES.includes(post.suggestedBadge)
        ? post.suggestedBadge
        : "बड़ी खबर";

      const validBg: PresetBackgroundId = PRESET_BACKGROUNDS.some(
        (bg) => bg.id === post.suggestedBgId
      )
        ? post.suggestedBgId
        : "studio";

      const validTheme: ThemePresetId = THEME_PRESETS.some(
        (t) => t.id === post.suggestedThemeId
      )
        ? (post.suggestedThemeId as ThemePresetId)
        : studioConfig.defaultThemeId;

      const matchedNewsImage = post.newsImageUrl || null;

      setCardDesign((prev) => ({
        ...prev,
        headline: post.cardHeadline || post.headline.replace(/^🚨\s*/, ""),
        subheadline: post.cardSubheadline || post.paragraphs[0]?.slice(0, 95) || "",
        badge: validBadge,
        themeId: validTheme,
        dateline: post.suggestedDateline || prev.dateline,
        newsImageUrl: matchedNewsImage,
        backgroundType: matchedNewsImage ? "news" : "preset",
        cardLayout: matchedNewsImage ? studioConfig.defaultCardLayout : "overlay",
        uploadedImageUrl: null,
        presetBgId: validBg,
      }));
      setPublishCaption(formatGeneratedPostCaption(post));

      setActiveTab("designer");
      window.scrollTo({ top: 0, behavior: "smooth" });
      showToast("Story-matched Photo Card + Post ready");
    },
    [showToast, studioConfig.defaultCardLayout, studioConfig.defaultThemeId]
  );

  const handleMakeCardFromNews = useCallback(
    (item: LiveNewsItem) => {
      const validBadge: CardBadge = CARD_BADGES.includes(item.suggestedBadge)
        ? item.suggestedBadge
        : "बड़ी खबर";

      const validBg: PresetBackgroundId = PRESET_BACKGROUNDS.some(
        (bg) => bg.id === item.suggestedBgId
      )
        ? item.suggestedBgId
        : "studio";

      const validTheme: ThemePresetId = THEME_PRESETS.some(
        (t) => t.id === item.suggestedThemeId
      )
        ? (item.suggestedThemeId as ThemePresetId)
        : studioConfig.defaultThemeId;

      const matchedNewsImage = item.newsImageUrl || null;
      const cleanSummary =
        item.summary && item.summary.length > 20
          ? item.summary.slice(0, 110)
          : `${item.category} · ${item.sourceName} (${item.publishedHint})`;

      setCardDesign((prev) => ({
        ...prev,
        headline: item.headline,
        subheadline: cleanSummary,
        badge: validBadge,
        themeId: validTheme,
        dateline: item.suggestedDateline || prev.dateline,
        newsImageUrl: matchedNewsImage,
        backgroundType: matchedNewsImage ? "news" : "preset",
        cardLayout: matchedNewsImage ? studioConfig.defaultCardLayout : "overlay",
        uploadedImageUrl: null,
        presetBgId: validBg,
      }));

      const tag = (pageName.trim() || "BiharSamvad").replace(/[^a-zA-Z0-9]/g, "");
      const bodyText =
        item.summary && item.summary.length > 20
          ? item.summary
          : `${item.sourceName} की रिपोर्ट के अनुसार यह ताज़ा अपडेट सामने आया है।`;

      setPublishCaption(
        `🚨 ${item.headline}\n\n${bodyText}\n\nइस खबर पर आपकी क्या राय है? कमेंट में जरूर बताएं।\n\n#${tag || "BiharSamvad"} #BreakingNews #HindiNews`
      );

      setActiveTab("designer");
      window.scrollTo({ top: 0, behavior: "smooth" });
      showToast("Story photo & headline loaded into Card Studio");
    },
    [pageName, showToast, studioConfig.defaultCardLayout, studioConfig.defaultThemeId]
  );

  const handleSyncAutoPostOutput = useCallback(
    (post: GeneratedPostResult, nextCard: CardDesignState, caption: string) => {
      setGeneratedPost(post);
      setCardDesign(nextCard);
      setPublishCaption(caption);
    },
    []
  );

  const handleOpenAutoPostInCardStudio = useCallback(
    (post: GeneratedPostResult, nextCard: CardDesignState, caption: string) => {
      setGeneratedPost(post);
      setCardDesign(nextCard);
      setPublishCaption(caption);
      setActiveTab("designer");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    []
  );

  const handleAutoPostStatusChange = useCallback((running: boolean, stage: string | null) => {
    setAutoPostRunning(running);
    setAutoPostStage(stage);
  }, []);

  return (
    <div className="min-h-screen bg-[#090C11] text-[#F1F5F9]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pageName={pageName}
        onPageNameChange={setPageName}
        showWatermark={showWatermark}
        onToggleWatermark={() => setShowWatermark((prev) => !prev)}
      />

      <main className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 md:pb-12 md:pt-7">
        {/* Persistently mounted so Auto-Post scheduler keeps running even while switching tabs */}
        <div className={activeTab === "generator" ? "mb-6" : "hidden"}>
          <AutoPostPanel
            pageName={pageName}
            showWatermark={showWatermark}
            themeId={cardDesign.themeId}
            fbDirectConfigured={fbDirectConfigured}
            enabled={autoPostEnabled}
            onEnabledChange={setAutoPostEnabled}
            intervalMinutes={autoPostIntervalMinutes}
            onIntervalChange={setAutoPostIntervalMinutes}
            region={autoPostRegion}
            onRegionChange={setAutoPostRegion}
            language={autoPostLanguage}
            onLanguageChange={setAutoPostLanguage}
            runNowSignal={autoPostRunSignal}
            clearHistorySignal={autoPostClearSignal}
            onStatusChange={handleAutoPostStatusChange}
            onSyncGeneratedOutput={handleSyncAutoPostOutput}
            onOpenInCardStudio={handleOpenAutoPostInCardStudio}
            onToast={showToast}
          />
        </div>

        {activeTab === "generator" && (
          <PostGeneratorTab
            pageName={pageName}
            defaultRegion={studioConfig.defaultRegion}
            defaultLanguage={studioConfig.defaultLanguage}
            liveFeedAutoRefresh={studioConfig.liveFeedAutoRefresh}
            generatedPost={generatedPost}
            onPostGenerated={handlePostGenerated}
            onSendToCardDesigner={handleSendToCardDesigner}
            onMakeCardFromNews={handleMakeCardFromNews}
            onToast={showToast}
          />
        )}

        {activeTab === "designer" && (
          <CardDesignerTab
            pageName={pageName}
            showWatermark={showWatermark}
            cardDesign={cardDesign}
            publishCaption={publishCaption}
            fbDirectConfigured={fbDirectConfigured}
            onChangePublishCaption={setPublishCaption}
            onChangeCardDesign={handleCardDesignChange}
            onResetCardDesign={handleResetCardDesign}
            onToast={showToast}
          />
        )}

        {activeTab === "earnings" && <EarningsPlannerTab pageName={pageName} />}

        {activeTab === "admin" && (
          <AdminPanelTab
            adminSessionToken={adminSessionToken}
            onAdminSessionChange={setAdminSessionToken}
            studioConfig={studioConfig}
            onStudioConfigChange={applyStudioConfig}
            onFacebookConfigChanged={setFbDirectConfigured}
            autoPostEnabled={autoPostEnabled}
            autoPostRunning={autoPostRunning}
            autoPostStage={autoPostStage}
            onToggleAutoPost={(next) => {
              setAutoPostEnabled(next);
              if (next) {
                setAutoPostRunSignal((s) => s + 1);
              }
            }}
            onTriggerAutoPostNow={() => {
              setAutoPostRunSignal((s) => s + 1);
              showToast("Auto-Post cycle started");
            }}
            onClearAutoPostHistory={() => setAutoPostClearSignal((s) => s + 1)}
            onToast={showToast}
          />
        )}
      </main>

      {/* Quiet Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[#2A364F] bg-[#161E2E] px-4 py-2.5 text-sm font-semibold text-white shadow-xl shadow-black/50 md:bottom-6 whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
