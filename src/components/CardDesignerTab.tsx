import { useEffect, useRef, useState } from "react";
import {
  Download,
  Upload,
  X,
  RotateCcw,
  Image as ImageIcon,
  Share2,
  Loader2,
  CheckCircle2,
  ExternalLink,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import {
  CARD_BADGES,
  PRESET_BACKGROUNDS,
  THEME_PRESETS,
  type CardBadge,
  type CardDesignState,
  type PresetBackgroundId,
  type ThemePresetId,
} from "../types";
import {
  CARD_CANVAS_HEIGHT,
  CARD_CANVAS_WIDTH,
  drawNewsCardOnCanvas,
  resolveCardImageSrc,
} from "../utils/renderNewsCard";
import { safeFetchJson } from "../utils/safeFetchJson";

interface CardDesignerTabProps {
  pageName: string;
  showWatermark: boolean;
  cardDesign: CardDesignState;
  publishCaption: string;
  fbDirectConfigured: boolean;
  onChangePublishCaption: (caption: string) => void;
  onChangeCardDesign: (updater: (prev: CardDesignState) => CardDesignState) => void;
  onResetCardDesign: () => void;
  onToast: (message: string) => void;
}

const CANVAS_WIDTH = CARD_CANVAS_WIDTH;
const CANVAS_HEIGHT = CARD_CANVAS_HEIGHT;

export function CardDesignerTab({
  pageName,
  showWatermark,
  cardDesign,
  publishCaption,
  fbDirectConfigured,
  onChangePublishCaption,
  onChangeCardDesign,
  onResetCardDesign,
  onToast,
}: CardDesignerTabProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [fontsReady, setFontsReady] = useState(false);
  const [bgImageVersion, setBgImageVersion] = useState(0);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [isExporting, setIsExporting] = useState(false);
  const [isSharingFb, setIsSharingFb] = useState(false);
  const [isMatchingPhoto, setIsMatchingPhoto] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{
    type: "success" | "error";
    message: string;
    linkUrl?: string;
    linkLabel?: string;
  } | null>(null);

  const activePresetBg =
    PRESET_BACKGROUNDS.find((bg) => bg.id === cardDesign.presetBgId) ?? PRESET_BACKGROUNDS[0];

  const activeImageSrc = resolveCardImageSrc(cardDesign);

  // Wait for Devanagari & Latin fonts before final crisp draw
  useEffect(() => {
    let active = true;
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) setFontsReady(true);
      });
    } else {
      setFontsReady(true);
    }
    return () => {
      active = false;
    };
  }, []);

  // Preload active background image and fallback preset image for canvas drawing
  useEffect(() => {
    const urls = Array.from(new Set([activeImageSrc, activePresetBg.imageUrl].filter(Boolean)));
    urls.forEach((url) => {
      const cached = imageCacheRef.current.get(url);
      if (cached && cached.complete && cached.naturalWidth > 0) {
        return;
      }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        imageCacheRef.current.set(url, img);
        setBgImageVersion((v) => v + 1);
      };
      img.onerror = () => {
        setBgImageVersion((v) => v + 1);
      };
      img.src = url;
    });
  }, [activeImageSrc, activePresetBg.imageUrl]);

  // Render 1080x1350 broadcast news card onto HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const primaryImg = activeImageSrc ? imageCacheRef.current.get(activeImageSrc) ?? null : null;
    const fallbackImg = imageCacheRef.current.get(activePresetBg.imageUrl) ?? null;
    const loadedImg =
      primaryImg && primaryImg.complete && primaryImg.naturalWidth > 0
        ? primaryImg
        : fallbackImg;

    drawNewsCardOnCanvas(canvas, {
      cardDesign,
      pageName,
      showWatermark,
      loadedImage: loadedImg,
    });
  }, [
    activeImageSrc,
    activePresetBg.imageUrl,
    bgImageVersion,
    cardDesign,
    fontsReady,
    pageName,
    showWatermark,
  ]);

  const handleMatchStoryPhoto = async () => {
    const query = cardDesign.headline.trim();
    if (query.length < 4) {
      onToast("Enter a headline first to match a story photo.");
      return;
    }

    setIsMatchingPhoto(true);
    try {
      const hasDevanagari = /[\u0900-\u097F]/.test(query);
      const params = new URLSearchParams({
        q: query.slice(0, 200),
        language: hasDevanagari ? "hindi" : "hinglish",
      });
      const resp = await safeFetchJson<{
        newsImageUrl?: string | null;
        matchedSource?: string | null;
        suggestedThemeId?: ThemePresetId;
        suggestedBadge?: CardBadge;
        suggestedBgId?: PresetBackgroundId;
        suggestedDateline?: string;
      }>(`/api/match-news-image?${params.toString()}`);

      if (!resp.ok) {
        throw new Error(resp.data?.error || "Could not match photo to headline.");
      }

      const d = resp.data;
      const validTheme = THEME_PRESETS.some((t) => t.id === d.suggestedThemeId)
        ? (d.suggestedThemeId as ThemePresetId)
        : cardDesign.themeId;
      const validBadge = CARD_BADGES.includes(d.suggestedBadge as CardBadge)
        ? (d.suggestedBadge as CardBadge)
        : cardDesign.badge;
      const validBg = PRESET_BACKGROUNDS.some((b) => b.id === d.suggestedBgId)
        ? (d.suggestedBgId as PresetBackgroundId)
        : cardDesign.presetBgId;

      onChangeCardDesign((prev) => ({
        ...prev,
        themeId: validTheme,
        badge: validBadge,
        presetBgId: validBg,
        dateline: d.suggestedDateline || prev.dateline,
        newsImageUrl: d.newsImageUrl || null,
        backgroundType: d.newsImageUrl ? "news" : "preset",
        cardLayout: d.newsImageUrl ? "split" : "overlay",
      }));

      onToast(
        d.newsImageUrl
          ? `Matched story photo${d.matchedSource ? ` (${d.matchedSource})` : ""} & theme`
          : "Updated card theme & backdrop to match headline"
      );
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : "Could not match story photo.");
    } finally {
      setIsMatchingPhoto(false);
    }
  };

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onToast("Please select a valid image file (JPG, PNG, or WebP).");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      if (dataUrl) {
        onChangeCardDesign((prev) => ({
          ...prev,
          backgroundType: "upload",
          uploadedImageUrl: dataUrl,
        }));
        onToast("Custom background loaded");
      }
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const buildCardFilename = () => {
    const slug = (pageName.trim() || "viralnews")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    return `${slug || "news"}-card-1080x1350.png`;
  };

  const getEffectiveCaption = (): string => {
    const custom = publishCaption.trim();
    if (custom.length > 0) return custom;
    const tag = (pageName.trim() || "BiharSamvad").replace(/[^a-zA-Z0-9]/g, "");
    const parts = [
      `🚨 ${cardDesign.headline.trim()}`,
      cardDesign.subheadline.trim(),
      `#${tag || "BiharSamvad"} #BreakingNews #HindiNews`,
    ].filter(Boolean);
    return parts.join("\n\n");
  };

  const triggerDownloadDataUrl = (dataUrl: string, filename: string) => {
    const link = document.createElement("a");
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsExporting(true);
    try {
      const dataUrl = canvas.toDataURL("image/png", 1.0);
      triggerDownloadDataUrl(dataUrl, buildCardFilename());
      onToast("High-Res PNG downloaded (1080×1350)");
    } catch {
      onToast("Export failed. Try re-selecting a background image.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleSharePhotoAndPostToFacebook = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const caption = getEffectiveCaption();
    const filename = buildCardFilename();
    setShareFeedback(null);
    setIsSharingFb(true);

    try {
      // Path 1: Direct 1-click publish to Facebook Page via server-side Meta Graph API
      if (fbDirectConfigured) {
        const imageDataUrl = canvas.toDataURL("image/jpeg", 0.92);
        const resp = await safeFetchJson<{ permalinkUrl?: string }>("/api/facebook/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ caption, imageDataUrl }),
        });
        const data = resp.data;
        if (!resp.ok) {
          throw new Error(data?.error || "Could not publish to Facebook Page.");
        }
        setShareFeedback({
          type: "success",
          message: `Photo + Post published live on ${pageName.trim() || "your Facebook Page"}!`,
          linkUrl: data.permalinkUrl,
          linkLabel: "View Live Post",
        });
        onToast("Published Photo + Post to Facebook Page");
        return;
      }

      // Path 2: Instant 1-click mobile native Share Sheet (Photo File + Copied Caption)
      let captionCopied = false;
      try {
        await navigator.clipboard.writeText(caption);
        captionCopied = true;
      } catch {
        captionCopied = false;
      }

      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), "image/png", 1.0)
      );

      if (pngBlob && typeof navigator.share === "function") {
        const pngFile = new File([pngBlob], filename, { type: "image/png" });
        const canShareFiles =
          typeof navigator.canShare === "function" && navigator.canShare({ files: [pngFile] });

        if (canShareFiles) {
          try {
            await navigator.share({
              files: [pngFile],
              title: pageName.trim() || "ViralNews Studio AI",
              text: caption,
            });
            setShareFeedback({
              type: "success",
              message: captionCopied
                ? "Photo shared & full post caption copied — paste caption in Facebook!"
                : "Photo & post handed off to your share sheet!",
            });
            onToast("Shared Photo + Caption copied");
            return;
          } catch (shareErr: unknown) {
            // If user canceled native share sheet, stop quietly without error
            if (shareErr instanceof Error && shareErr.name === "AbortError") {
              return;
            }
            // Otherwise fall through cleanly to download + clipboard bundle
          }
        }
      }

      // Path 3: Universal fallback (Desktop / Embedded Preview) -> 1-click Download PNG + Copy Post
      const dataUrl = canvas.toDataURL("image/png", 1.0);
      triggerDownloadDataUrl(dataUrl, filename);
      setShareFeedback({
        type: "success",
        message: captionCopied
          ? "1080×1350 Photo downloaded & full Post caption copied! Open Facebook to upload & paste."
          : "1080×1350 Photo downloaded! Copy the Post caption below and upload to Facebook.",
        linkUrl: "https://www.facebook.com/",
        linkLabel: "Open Facebook",
      });
      onToast("Photo downloaded & Post copied for Facebook");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not share to Facebook.";
      setShareFeedback({
        type: "error",
        message: msg,
      });
    } finally {
      setIsSharingFb(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left/Top Stage: Real-time 3:4 Canvas Preview */}
      <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:sticky lg:top-22 lg:col-span-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
              News Graphic Card
            </h1>
            <p className="text-xs text-[#94A3B8]">
              3:4 Portrait · <span className="font-mono-num">1080×1350</span> PNG
            </p>
          </div>
          <button
            type="button"
            onClick={onResetCardDesign}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#242E42] bg-[#0B0F17] px-3 py-1.5 text-xs font-semibold text-[#94A3B8] transition-colors hover:text-white whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Canvas Preview Container */}
        <div className="mx-auto w-full max-w-[420px] overflow-hidden rounded-xl border border-[#242E42] bg-[#070A10] shadow-2xl shadow-black/60">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            aria-label="Live 3:4 news graphic card preview"
            className="block aspect-[3/4] w-full h-auto"
          />
        </div>

        {/* Primary 1-Click Facebook Share + PNG Export Actions */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={handleSharePhotoAndPostToFacebook}
            disabled={isSharingFb}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#166FE5] active:scale-[0.99] disabled:opacity-60"
          >
            {isSharingFb ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{fbDirectConfigured ? "Publishing to Facebook Page..." : "Preparing Photo & Post..."}</span>
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {fbDirectConfigured
                    ? "Publish Photo + Post to Facebook Page"
                    : "Share Photo + Post to Facebook"}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={isExporting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#2A364F] bg-[#161E2E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E293E] disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isExporting ? "Exporting PNG..." : "Download High-Res PNG"}</span>
          </button>

          {shareFeedback && (
            <div
              role={shareFeedback.type === "error" ? "alert" : "status"}
              className={`flex flex-col gap-2 rounded-xl border p-3.5 text-xs leading-relaxed ${
                shareFeedback.type === "success"
                  ? "border-[#10B981]/40 bg-[#10B981]/10 text-[#A7F3D0]"
                  : "border-[#DC2626]/40 bg-[#DC2626]/10 text-[#FCA5A5]"
              }`}
            >
              <div className="flex items-start gap-2">
                {shareFeedback.type === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
                )}
                <span>{shareFeedback.message}</span>
              </div>
              {shareFeedback.linkUrl && (
                <a
                  href={shareFeedback.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1.5 font-bold text-white underline underline-offset-2 hover:text-[#FACC15]"
                >
                  <span>{shareFeedback.linkLabel || "Open Facebook"}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-[#64748B]">
            {fbDirectConfigured
              ? "Direct Facebook Page publishing is connected via server secrets."
              : "1-tap copies your full post & shares the 1080×1350 photo via your phone's share sheet. For direct auto-posting to your Page, add FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN in Settings > Secrets."}
          </p>
        </div>
      </section>

      {/* Right/Bottom Panel: Card Customization Controls */}
      <section className="space-y-6 rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-7">
        {/* Headline & Sub-headline */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-white">Headline & Copy</h2>
              <span className="text-xs text-[#64748B]">Auto-matches photo, color &amp; badge</span>
            </div>
            <button
              type="button"
              onClick={() => void handleMatchStoryPhoto()}
              disabled={isMatchingPhoto}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#EAB308]/45 bg-[#EAB308]/12 px-3 py-1.5 text-xs font-bold text-[#FACC15] transition-colors hover:bg-[#EAB308]/20 disabled:opacity-60 whitespace-nowrap"
            >
              {isMatchingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isMatchingPhoto ? "Matching..." : "Match Photo to News"}</span>
            </button>
          </div>

          <div>
            <label htmlFor="card-headline-input" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Main Headline (bold Devanagari / Latin)
            </label>
            <textarea
              id="card-headline-input"
              rows={3}
              value={cardDesign.headline}
              onChange={(e) =>
                onChangeCardDesign((prev) => ({ ...prev, headline: e.target.value }))
              }
              placeholder="बड़ी खबर: बिहार के 14 जिलों में भारी बारिश का अलर्ट जारी"
              className="font-devanagari w-full rounded-xl border border-[#242E42] bg-[#0B0F17] p-3.5 text-base font-bold leading-snug text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="card-font-size" className="font-semibold text-[#CBD5E1]">
                  Headline Size
                </label>
                <span className="font-mono-num text-[#94A3B8]">{cardDesign.headlineSize}px</span>
              </div>
              <input
                id="card-font-size"
                type="range"
                min={52}
                max={88}
                step={2}
                value={cardDesign.headlineSize}
                onChange={(e) =>
                  onChangeCardDesign((prev) => ({
                    ...prev,
                    headlineSize: Number(e.target.value),
                  }))
                }
                className="studio-slider w-full"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                Card Layout
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#1E2636] bg-[#0B0F17] p-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({ ...prev, cardLayout: "split" }))
                  }
                  className={`min-h-[38px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cardDesign.cardLayout === "split"
                      ? "bg-[#DC2626] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Photo Frame
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({ ...prev, cardLayout: "overlay" }))
                  }
                  className={`min-h-[38px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cardDesign.cardLayout === "overlay"
                      ? "bg-[#DC2626] text-white"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Full Overlay
                </button>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                Headline Color Style
              </span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#1E2636] bg-[#0B0F17] p-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({ ...prev, highlightColor: "gold" }))
                  }
                  className={`min-h-[38px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cardDesign.highlightColor === "gold"
                      ? "bg-[#EAB308] text-[#090C11]"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Gold + White
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({ ...prev, highlightColor: "white" }))
                  }
                  className={`min-h-[38px] rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cardDesign.highlightColor === "white"
                      ? "bg-white text-[#090C11]"
                      : "text-[#94A3B8] hover:text-white"
                  }`}
                >
                  Pure White
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="card-subheadline-input" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Sub-headline / Summary Strip
            </label>
            <input
              id="card-subheadline-input"
              type="text"
              value={cardDesign.subheadline}
              onChange={(e) =>
                onChangeCardDesign((prev) => ({ ...prev, subheadline: e.target.value }))
              }
              placeholder="अगले 48 घंटे सावधानी बरतने की अपील, आपदा प्रबंधन विभाग अलर्ट मोड पर"
              className="font-devanagari h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm font-medium text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
            />
          </div>
        </div>

        <hr className="border-[#1E2636]" />

        {/* Category Badge & Theme Color Presets */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <span className="mb-2 block text-xs font-semibold text-[#CBD5E1]">
              Category Badge
            </span>
            <div className="grid grid-cols-2 gap-2">
              {CARD_BADGES.map((badge: CardBadge) => {
                const isSelected = cardDesign.badge === badge;
                return (
                  <button
                    key={badge}
                    type="button"
                    onClick={() => onChangeCardDesign((prev) => ({ ...prev, badge }))}
                    className={`font-devanagari min-h-[42px] rounded-lg border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                      isSelected
                        ? "border-[#EF4444] bg-[#DC2626]/20 text-white"
                        : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    {badge}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold text-[#CBD5E1]">
              Theme Color Preset
            </span>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((theme) => {
                const isSelected = cardDesign.themeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() =>
                      onChangeCardDesign((prev) => ({
                        ...prev,
                        themeId: theme.id as ThemePresetId,
                      }))
                    }
                    className={`flex min-h-[42px] items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? "border-white/70 bg-[#1B2333] text-white"
                        : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                      style={{ backgroundColor: theme.primary }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <hr className="border-[#1E2636]" />

        {/* Background Image Upload & Presets */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Background Visual</h2>
              <p className="text-xs text-[#94A3B8]">
                Upload a photo from your device or pick a newsroom backdrop.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#2E3B55] bg-[#161E2E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E293E] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Photo</span>
              </button>

              {cardDesign.backgroundType === "upload" && cardDesign.uploadedImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({
                      ...prev,
                      backgroundType: "preset",
                      uploadedImageUrl: null,
                    }))
                  }
                  aria-label="Remove uploaded photo"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-2.5 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#DC2626]/20"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            {cardDesign.newsImageUrl && (
              <button
                type="button"
                onClick={() =>
                  onChangeCardDesign((prev) => ({
                    ...prev,
                    backgroundType: "news",
                    cardLayout: "split",
                  }))
                }
                className={`group relative overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] ${
                  cardDesign.backgroundType === "news"
                    ? "border-[#FACC15] ring-1 ring-[#FACC15]"
                    : "border-[#242E42] hover:border-[#475569]"
                }`}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#141B29]">
                  {!failedThumbIds["__news__"] ? (
                    <img
                      src={cardDesign.newsImageUrl}
                      alt="Matched story photo"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedThumbIds((prev) => ({ ...prev, __news__: true }))
                      }
                      className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#94A3B8]">
                      <ImageIcon className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent p-2 pt-6">
                    <div className="truncate text-[11px] font-bold text-[#FACC15]">
                      Story Photo
                    </div>
                    <div className="font-devanagari truncate text-[10px] text-[#E2E8F0]">
                      खबर की फोटो
                    </div>
                  </div>
                </div>
              </button>
            )}

            {PRESET_BACKGROUNDS.map((preset) => {
              const isSelected =
                cardDesign.backgroundType === "preset" && cardDesign.presetBgId === preset.id;
              const imgFailed = Boolean(failedThumbIds[preset.id]);

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onChangeCardDesign((prev) => ({
                      ...prev,
                      backgroundType: "preset",
                      presetBgId: preset.id as PresetBackgroundId,
                    }))
                  }
                  className={`group relative overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EF4444] ${
                    isSelected
                      ? "border-[#FACC15] ring-1 ring-[#FACC15]"
                      : "border-[#242E42] hover:border-[#475569]"
                  }`}
                >
                  <div
                    className="relative aspect-[3/4] w-full overflow-hidden"
                    style={{
                      background: `linear-gradient(160deg, ${preset.fallbackGradient[0]}, ${preset.fallbackGradient[1]}, ${preset.fallbackGradient[2]})`,
                    }}
                  >
                    {!imgFailed ? (
                      <img
                        src={preset.imageUrl}
                        alt={preset.label}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbIds((prev) => ({ ...prev, [preset.id]: true }))
                        }
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#94A3B8]">
                        <ImageIcon className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2 pt-6">
                      <div className="truncate text-[11px] font-bold text-white">
                        {preset.label}
                      </div>
                      <div className="font-devanagari truncate text-[10px] text-[#CBD5E1]">
                        {preset.hindiLabel}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dark Scrim Contrast Control */}
          <div className="pt-1">
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="card-scrim-strength" className="font-semibold text-[#CBD5E1]">
                Text Backdrop Contrast
              </label>
              <span className="font-mono-num text-[#94A3B8]">{cardDesign.scrimStrength}%</span>
            </div>
            <input
              id="card-scrim-strength"
              type="range"
              min={55}
              max={100}
              step={5}
              value={cardDesign.scrimStrength}
              onChange={(e) =>
                onChangeCardDesign((prev) => ({
                  ...prev,
                  scrimStrength: Number(e.target.value),
                }))
              }
              className="studio-slider w-full"
            />
          </div>
        </div>

        <hr className="border-[#1E2636]" />

        {/* Footer Handle & Dateline */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="card-handle-input" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              Watermark Handle Footer
            </label>
            <input
              id="card-handle-input"
              type="text"
              value={cardDesign.socialHandle}
              onChange={(e) =>
                onChangeCardDesign((prev) => ({ ...prev, socialHandle: e.target.value }))
              }
              placeholder="@biharsamvad"
              className="font-mono-num h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="card-dateline-input" className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
              City / Dateline Label
            </label>
            <input
              id="card-dateline-input"
              type="text"
              value={cardDesign.dateline}
              onChange={(e) =>
                onChangeCardDesign((prev) => ({ ...prev, dateline: e.target.value }))
              }
              placeholder="PATNA · TODAY"
              className="font-devanagari h-11 w-full rounded-xl border border-[#242E42] bg-[#0B0F17] px-3.5 text-sm text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
            />
          </div>
        </div>

        <hr className="border-[#1E2636]" />

        {/* Linked Facebook Post Caption Shared Alongside the Photo */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="fb-post-caption-input" className="text-xs font-semibold text-[#CBD5E1]">
              Facebook Post Caption (Shared With Photo)
            </label>
            <span className="font-mono-num text-[11px] text-[#64748B]">
              {getEffectiveCaption().length} chars
            </span>
          </div>
          <textarea
            id="fb-post-caption-input"
            rows={5}
            value={publishCaption}
            onChange={(e) => onChangePublishCaption(e.target.value)}
            placeholder="Auto-filled when you generate a post in Tab 1 — or type/edit your Facebook Page caption here..."
            className="font-devanagari w-full rounded-xl border border-[#242E42] bg-[#0B0F17] p-3.5 text-sm leading-relaxed text-[#E2E8F0] placeholder-[#475569] focus:border-[#1877F2] focus:outline-none"
          />
        </div>
      </section>
    </div>
  );
}
