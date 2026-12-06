import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Copy,
  Check,
  ArrowRight,
  RotateCcw,
  AlertCircle,
  Loader2,
  Edit3,
} from "lucide-react";
import {
  NEWS_CATEGORIES,
  SAMPLE_TOPICS,
  type GeneratedPostResult,
  type LiveNewsItem,
  type LiveNewsRegion,
  type NewsCategory,
  type OutputLanguage,
} from "../types";
import { LiveNewsWire } from "./LiveNewsWire";
import { safeFetchJson } from "../utils/safeFetchJson";

interface PostGeneratorTabProps {
  pageName: string;
  defaultRegion?: LiveNewsRegion;
  defaultLanguage?: OutputLanguage;
  liveFeedAutoRefresh?: boolean;
  generatedPost: GeneratedPostResult | null;
  onPostGenerated: (post: GeneratedPostResult) => void;
  onSendToCardDesigner: (post: GeneratedPostResult) => void;
  onMakeCardFromNews: (item: LiveNewsItem) => void;
  onToast: (message: string) => void;
}

export function PostGeneratorTab({
  pageName,
  defaultRegion,
  defaultLanguage,
  liveFeedAutoRefresh,
  generatedPost,
  onPostGenerated,
  onSendToCardDesigner,
  onMakeCardFromNews,
  onToast,
}: PostGeneratorTabProps) {
  const [topic, setTopic] = useState("");
  const [category, setCategory] = useState<NewsCategory>("Breaking News");
  const [language, setLanguage] = useState<OutputLanguage>(defaultLanguage || "hindi");
  const [isLoading, setIsLoading] = useState(false);
  const [activeGeneratingId, setActiveGeneratingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isEditingOutput, setIsEditingOutput] = useState(false);
  const [editableText, setEditableText] = useState("");
  const [pendingNewsImageUrl, setPendingNewsImageUrl] = useState<string | null>(null);
  const previewSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (defaultLanguage) {
      setLanguage(defaultLanguage);
    }
  }, [defaultLanguage]);

  const buildFormattedPostText = (post: GeneratedPostResult): string => {
    const sections = [
      post.headline,
      "",
      ...post.paragraphs.flatMap((p) => [p, ""]),
      post.engagementQuestion,
      "",
      post.hashtags.join(" "),
    ];
    return sections.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  };

  const runGeneration = async (
    inputTopic: string,
    inputCategory: NewsCategory,
    inputLanguage: OutputLanguage,
    sourceItemId: string | null = null,
    explicitNewsImageUrl: string | null = null
  ) => {
    const trimmed = inputTopic.trim();
    if (trimmed.length < 4) {
      setError("Please enter a news headline, rough notes, or topic first.");
      return;
    }

    setError(null);
    setIsLoading(true);
    setActiveGeneratingId(sourceItemId);
    setIsEditingOutput(false);

    try {
      const response = await safeFetchJson<GeneratedPostResult>("/api/generate-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: trimmed,
          category: inputCategory,
          language: inputLanguage,
          pageName: pageName.trim() || "Bihar Samvad",
          newsImageUrl: explicitNewsImageUrl ?? pendingNewsImageUrl,
        }),
      });

      const data = response.data;
      if (!response.ok) {
        throw new Error(data?.error || "Could not generate viral post. Please try again.");
      }

      const result: GeneratedPostResult = {
        headline: data.headline,
        paragraphs: data.paragraphs || [],
        engagementQuestion: data.engagementQuestion || "",
        hashtags: data.hashtags || [],
        cardHeadline: data.cardHeadline || data.headline.replace(/^🚨\s*/, ""),
        cardSubheadline: data.cardSubheadline || "",
        suggestedBadge: data.suggestedBadge || "बड़ी खबर",
        suggestedBgId: data.suggestedBgId || "studio",
        suggestedThemeId: data.suggestedThemeId,
        suggestedDateline: data.suggestedDateline,
        newsImageUrl: data.newsImageUrl ?? explicitNewsImageUrl ?? pendingNewsImageUrl ?? null,
      };

      onPostGenerated(result);
      setEditableText(buildFormattedPostText(result));
      onToast("Viral news post ready");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to connect to the server.";
      setError(message);
    } finally {
      setIsLoading(false);
      setActiveGeneratingId(null);
    }
  };

  const handleGenerate = () => {
    void runGeneration(topic, category, language, null, pendingNewsImageUrl);
  };

  const handleGenerateFromNews = (item: LiveNewsItem) => {
    const combinedTopic = `${item.headline}${item.summary ? ` — ${item.summary}` : ""} (Source: ${item.sourceName}, Category: ${item.category})`;
    setTopic(item.headline);
    setCategory(item.category);
    setPendingNewsImageUrl(item.newsImageUrl ?? null);
    previewSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    void runGeneration(combinedTopic, item.category, language, item.id, item.newsImageUrl ?? null);
  };

  const handleCopyPost = async () => {
    if (!generatedPost) return;
    const textToCopy = isEditingOutput ? editableText : buildFormattedPostText(generatedPost);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      onToast("Post copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast("Could not copy automatically. Select and copy text manually.");
    }
  };

  const handleUseSample = (sample: (typeof SAMPLE_TOPICS)[number]) => {
    setTopic(sample.topic);
    setCategory(sample.category);
    setPendingNewsImageUrl(null);
    setError(null);
  };

  const activeText = generatedPost
    ? isEditingOutput
      ? editableText
      : buildFormattedPostText(generatedPost)
    : "";

  const wordCount = activeText ? activeText.split(/\s+/).filter(Boolean).length : 0;

  return (
    <div className="space-y-6">
      <LiveNewsWire
        language={language}
        defaultRegion={defaultRegion}
        autoRefreshEnabled={liveFeedAutoRefresh}
        onGenerateFromNews={handleGenerateFromNews}
        onMakeCardFromNews={onMakeCardFromNews}
        isGeneratingPost={isLoading}
        activeGeneratingId={activeGeneratingId}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Composer Controls */}
        <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-6">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              AI Post & Caption Generator
            </h1>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Turn rough notes or headlines into high-retention Facebook & Instagram news copy.
            </p>
          </div>
          <span className="text-xs font-medium text-[#64748B]">
            Desk · {pageName.trim() || "Bihar Samvad"}
          </span>
        </div>

        {/* Language Toggle */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold text-[#CBD5E1]">
            Output Language
          </label>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B0F17] p-1 border border-[#1E2636]">
            <button
              type="button"
              onClick={() => setLanguage("hindi")}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                language === "hindi"
                  ? "bg-[#DC2626] text-white"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              हिन्दी (Devanagari)
            </button>
            <button
              type="button"
              onClick={() => setLanguage("hinglish")}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                language === "hinglish"
                  ? "bg-[#DC2626] text-white"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              Hinglish (Roman)
            </button>
          </div>
        </div>

        {/* Category Selector */}
        <div className="mb-5">
          <label className="mb-2 block text-xs font-semibold text-[#CBD5E1]">
            News Category
          </label>
          <div className="flex flex-wrap gap-2">
            {NEWS_CATEGORIES.map((cat) => {
              const isSelected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? "border-[#EAB308] bg-[#EAB308]/15 text-[#FACC15]"
                      : "border-[#242E42] bg-[#0B0F17] text-[#94A3B8] hover:border-[#334155] hover:text-white"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Topic Input */}
        <div className="mb-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="news-topic-input" className="text-xs font-semibold text-[#CBD5E1]">
              News Topic, Rough Notes, or Pasted Headline
            </label>
            {topic.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTopic("");
                  setPendingNewsImageUrl(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
          <textarea
            id="news-topic-input"
            rows={5}
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              if (pendingNewsImageUrl) setPendingNewsImageUrl(null);
              if (error) setError(null);
            }}
            placeholder="उदाहरण: पटना और आसपास के जिलों में कल से स्कूल सुबह 7 बजे खुलेंगे, डीएम ने भीषण गर्मी को देखते हुए नया आदेश जारी किया..."
            className="font-devanagari w-full rounded-xl border border-[#242E42] bg-[#0B0F17] p-3.5 text-[15px] leading-relaxed text-white placeholder-[#475569] focus:border-[#EF4444] focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>Quick newsroom starters:</span>
            <span className="font-mono-num">{topic.length}/2500</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SAMPLE_TOPICS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => handleUseSample(sample)}
                className="rounded-md border border-[#1E2636] bg-[#161D2B] px-2.5 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334155] hover:text-white whitespace-nowrap"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Error Feedback */}
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 p-3.5 text-sm text-[#FCA5A5]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleGenerate}
          disabled={isLoading}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC2626] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#B91C1C] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Writing Viral Post...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Generate Viral Post</span>
            </>
          )}
        </button>
      </section>

      {/* Right Column: Live Post Preview & Actions */}
      <section
        ref={previewSectionRef}
        className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-6"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2636] pb-4">
          <div>
            <h2 className="text-base font-bold text-white">Social Feed Preview</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {generatedPost
                ? `${category} · ${language === "hindi" ? "Devanagari" : "Hinglish"} · ${wordCount} words`
                : "Formatted for Facebook Pages, Instagram & WhatsApp Channels"}
            </p>
          </div>
          {generatedPost && (
            <button
              type="button"
              onClick={() => {
                if (!isEditingOutput) {
                  setEditableText(buildFormattedPostText(generatedPost));
                }
                setIsEditingOutput((prev) => !prev);
              }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#242E42] bg-[#0B0F17] px-3 py-1.5 text-xs font-semibold text-[#CBD5E1] transition-colors hover:text-white whitespace-nowrap"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEditingOutput ? "Preview View" : "Edit Text"}</span>
            </button>
          )}
        </div>

        {/* Loading Skeleton */}
        {isLoading && (
          <div className="space-y-4 py-2" aria-live="polite">
            <div className="h-6 w-11/12 animate-pulse rounded-md bg-[#1C2434]" />
            <div className="space-y-2 pt-2">
              <div className="h-4 w-full animate-pulse rounded bg-[#182030]" />
              <div className="h-4 w-10/12 animate-pulse rounded bg-[#182030]" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="h-4 w-full animate-pulse rounded bg-[#182030]" />
              <div className="h-4 w-9/12 animate-pulse rounded bg-[#182030]" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="h-4 w-11/12 animate-pulse rounded bg-[#182030]" />
              <div className="h-4 w-7/12 animate-pulse rounded bg-[#182030]" />
            </div>
            <div className="h-5 w-4/5 animate-pulse rounded bg-[#232D42] pt-2" />
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !generatedPost && (
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-[#242E42] bg-[#0B0F17]/60 px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#161D2B] text-[#FACC15]">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-bold text-white">Ready for Your Next Breaking Post</h3>
            <p className="mt-1.5 max-w-sm text-sm text-[#94A3B8]">
              Enter a rough note or pick a quick newsroom starter on the left, then tap{" "}
              <span className="font-semibold text-white">Generate Viral Post</span> to draft a
              complete headline, summary, engagement hook, and hashtags.
            </p>
          </div>
        )}

        {/* Populated Output */}
        {!isLoading && generatedPost && (
          <div className="space-y-5">
            {/* Simulated News Page Header */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DC2626] text-xs font-extrabold text-white">
                {(pageName.trim() || "BS").slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-white">
                  {pageName.trim() || "Bihar Samvad"}
                </div>
                <div className="text-xs text-[#64748B]">
                  Just now · Public · {category}
                </div>
              </div>
            </div>

            {isEditingOutput ? (
              <textarea
                rows={12}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                className="font-devanagari w-full rounded-xl border border-[#2A364F] bg-[#0B0F17] p-4 text-[15px] leading-relaxed text-[#F8FAFC] focus:border-[#EF4444] focus:outline-none"
              />
            ) : (
              <div className="font-devanagari space-y-4 rounded-xl border border-[#1E2636] bg-[#0B0F17] p-4 sm:p-5">
                <p className="text-base font-extrabold leading-snug text-[#FACC15] sm:text-lg">
                  {generatedPost.headline}
                </p>

                <div className="space-y-3 text-[15px] leading-relaxed text-[#E2E8F0]">
                  {generatedPost.paragraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>

                {generatedPost.engagementQuestion && (
                  <p className="border-t border-[#1E2636] pt-3 text-[15px] font-bold leading-snug text-white">
                    {generatedPost.engagementQuestion}
                  </p>
                )}

                {generatedPost.hashtags.length > 0 && (
                  <p className="text-sm font-medium leading-relaxed text-[#60A5FA]">
                    {generatedPost.hashtags.join(" ")}
                  </p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleCopyPost}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#2A364F] bg-[#161D2B] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#1E2739] whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#22C55E]" aria-hidden="true" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Copy Post</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onSendToCardDesigner(generatedPost)}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#EAB308] px-4 py-3 text-sm font-bold text-[#090C11] transition-colors hover:bg-[#FACC15] whitespace-nowrap"
              >
                <span>Send to Card Designer</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
