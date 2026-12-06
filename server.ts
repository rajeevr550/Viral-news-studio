import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { createGitHubSourceZip } from "./server/githubZipExport.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

const VALID_CATEGORIES = [
  "Breaking News",
  "Politics",
  "Crime/Alert",
  "Government Scheme",
  "Viral/Trending",
] as const;

const VALID_LANGUAGES = ["hindi", "hinglish"] as const;

const VALID_REGIONS = [
  "Bihar",
  "India",
  "Uttar Pradesh",
  "Jharkhand",
  "Delhi NCR",
  "Jobs & Schemes",
] as const;

const VALID_THEMES = ["crimson", "royal", "gold", "emerald"] as const;
type ThemePresetId = (typeof VALID_THEMES)[number];

interface LiveNewsItem {
  id: string;
  headline: string;
  summary: string;
  category: (typeof VALID_CATEGORIES)[number];
  sourceName: string;
  publishedHint: string;
  suggestedBadge: string;
  suggestedBgId: string;
  suggestedThemeId: ThemePresetId;
  suggestedDateline: string;
  newsImageUrl?: string | null;
  sourceUrl?: string;
}

interface LiveNewsSource {
  title: string;
  uri: string;
}

interface LiveNewsResponse {
  region: string;
  language: string;
  fetchedAt: string;
  items: LiveNewsItem[];
  sources: LiveNewsSource[];
}

const liveNewsCache = new Map<string, { expiresAt: number; payload: LiveNewsResponse }>();
const LIVE_NEWS_TTL_MS = 2 * 60 * 1000;

const BING_IMAGE_ID_REGEX = /^[A-Za-z0-9._-]{4,120}$/;
const newsImageCache = new Map<
  string,
  { expiresAt: number; contentType: string; buffer: Buffer }
>();
const MAX_IMAGE_CACHE = 60;
const IMAGE_CACHE_TTL_MS = 30 * 60 * 1000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[:]/g, "\\:");
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
  const match = block.match(regex);
  return match ? decodeHtmlEntities(match[1]) : "";
}

function extractBingImageId(rawImageTag: string): string | null {
  if (!rawImageTag) return null;
  const trimmed = rawImageTag.trim();
  if (BING_IMAGE_ID_REGEX.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (!parsed.hostname.endsWith("bing.com") && !parsed.hostname.endsWith("bing.net")) {
      return null;
    }
    const id = parsed.searchParams.get("id")?.trim() ?? "";
    return BING_IMAGE_ID_REGEX.test(id) ? id : null;
  } catch {
    const idMatch = trimmed.match(/[?&]id=([A-Za-z0-9._-]{4,120})/);
    return idMatch && BING_IMAGE_ID_REGEX.test(idMatch[1]) ? idMatch[1] : null;
  }
}

function unwrapBingArticleUrl(rawLink: string): string | undefined {
  if (!rawLink) return undefined;
  try {
    const parsed = new URL(rawLink);
    const wrapped = parsed.searchParams.get("url");
    if (wrapped && /^https?:\/\//i.test(wrapped)) {
      return wrapped;
    }
    if (/^https?:\/\//i.test(rawLink)) {
      return rawLink;
    }
  } catch {
    // Ignore malformed link
  }
  return undefined;
}

function formatTodayDateLabel(): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(new Date())
    .toUpperCase();
}

function extractIndianDateline(headline: string, region = "India"): string {
  const text = headline.toLowerCase();
  const cityChecks: Array<[RegExp, string]> = [
    [/पटना|patna/, "PATNA"],
    [/गया|gaya/, "GAYA"],
    [/मुजफ्फरपुर|muzaffarpur/, "MUZAFFARPUR"],
    [/भागलपुर|bhagalpur/, "BHAGALPUR"],
    [/दरभंगा|darbhanga/, "DARBHANGA"],
    [/पूर्णिया|purnia/, "PURNIA"],
    [/बेगूसराय|begusarai/, "BEGUSARAI"],
    [/नालंदा|nalanda|राजगीर|rajgir/, "NALANDA"],
    [/सिवान|siwan/, "SIWAN"],
    [/छपरा|chapra|saran/, "SARAN"],
    [/लखनऊ|lucknow/, "LUCKNOW"],
    [/वाराणसी|varanasi|काशी/, "VARANASI"],
    [/अयोध्या|ayodhya/, "AYODHYA"],
    [/प्रयागराज|prayagraj/, "PRAYAGRAJ"],
    [/कानपुर|kanpur/, "KANPUR"],
    [/नोएडा|noida|ग्रेटर नोएडा/, "NOIDA"],
    [/आगरा|agra/, "AGRA"],
    [/गोरखपुर|gorakhpur/, "GORAKHPUR"],
    [/रांची|ranchi/, "RANCHI"],
    [/जमशेदपुर|jamshedpur/, "JAMSHEDPUR"],
    [/धनबाद|dhanbad/, "DHANBAD"],
    [/बोकारो|bokaro/, "BOKARO"],
    [/नई दिल्ली|new delhi|दिल्ली|delhi|ncr/, "NEW DELHI"],
    [/मुंबई|mumbai/, "MUMBAI"],
    [/कोलकाता|kolkata/, "KOLKATA"],
    [/बिहार|bihar/, "BIHAR"],
    [/उत्तर प्रदेश|uttar pradesh|\bयूपी\b|\bup\b/, "UTTAR PRADESH"],
    [/झारखंड|jharkhand/, "JHARKHAND"],
  ];

  let place = region && region !== "Jobs & Schemes" ? region.toUpperCase() : "INDIA";
  for (const [pattern, label] of cityChecks) {
    if (pattern.test(text)) {
      place = label;
      break;
    }
  }
  return `${place} · ${formatTodayDateLabel()}`;
}

function formatRelativePubDate(pubDateRaw: string): string {
  const ts = Date.parse(pubDateRaw);
  if (Number.isNaN(ts)) return "Latest";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 5) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return diffDays === 1 ? "Yesterday" : `${diffDays}d ago`;
}

function classifyHeadline(
  headline: string,
  region: string,
  language: string
): {
  category: (typeof VALID_CATEGORIES)[number];
  suggestedBadge: string;
  suggestedBgId: string;
  suggestedThemeId: ThemePresetId;
} {
  const text = headline.toLowerCase();

  const isWeather =
    /बारिश|बाढ़|मौसम|वज्रपात|शीतलहर|कोहरा|हीटवेव|भीषण गर्मी|तूफान|चक्रवात|rain|flood|weather|storm|cyclone|heatwave|fog|imd/.test(
      text
    );
  const isPoliceCrime =
    /पुलिस|हत्या|गिरफ्तार|अपराध|लूट|चोरी|हादसा|दुर्घटना|चालान|ट्रैफिक|फायरिंग|एनकाउंटर|छापेमारी|police|crime|arrest|murder|accident|robbery|fir|traffic|raid/.test(
      text
    );
  const isJobsScheme =
    region === "Jobs & Schemes" ||
    /भर्ती|नौकरी|वैकेंसी|परीक्षा|रिजल्ट|स्कूल|कॉलेज|छात्र|योजना|सब्सिडी|पेंशन|राशन|आवास|किसान सम्मान|job|vacancy|recruitment|exam|result|scholarship|scheme|yojana|pension|ration/.test(
      text
    );
  const isPolitics =
    /सीएम|पीएम|मुख्यमंत्री|प्रधानमंत्री|मंत्री|विधानसभा|संसद|चुनाव|भाजपा|कांग्रेस|राजद|जदयू|नीतीश|लालू|तेजस्वी|मोदी|योगी|सरकार|कैबिनेट|सत्र|bjp|congress|rjd|jdu|nitish|lalu|tejashwi|modi|yogi|assembly|parliament|election|minister|cabinet/.test(
      text
    );
  const isViral =
    /वायरल|वीडियो|चौंक|अनोखा|सोशल मीडिया|रील|ट्रेंड|चर्चा|viral|video|trending|social media|shocking/.test(
      text
    );

  if (isJobsScheme) {
    return {
      category: "Government Scheme",
      suggestedBadge: language === "hindi" ? "बड़ी खबर" : "BREAKING NEWS",
      suggestedBgId: "education",
      suggestedThemeId: "emerald",
    };
  }
  if (isWeather) {
    return {
      category: "Breaking News",
      suggestedBadge: language === "hindi" ? "हाई अलर्ट" : "BREAKING NEWS",
      suggestedBgId: "flood",
      suggestedThemeId: "royal",
    };
  }
  if (isPoliceCrime) {
    return {
      category: "Crime/Alert",
      suggestedBadge: "हाई अलर्ट",
      suggestedBgId: "police",
      suggestedThemeId: "crimson",
    };
  }
  if (isPolitics) {
    return {
      category: "Politics",
      suggestedBadge: language === "hindi" ? "बड़ी खबर" : "BREAKING NEWS",
      suggestedBgId: "politics",
      suggestedThemeId: "gold",
    };
  }
  if (isViral) {
    return {
      category: "Viral/Trending",
      suggestedBadge: "वायरल",
      suggestedBgId: "studio",
      suggestedThemeId: "gold",
    };
  }
  return {
    category: "Breaking News",
    suggestedBadge: language === "hindi" ? "बड़ी खबर" : "BREAKING NEWS",
    suggestedBgId: "studio",
    suggestedThemeId: "crimson",
  };
}

function buildBingNewsQuery(region: string, language: string): string {
  const isHindi = language === "hindi";
  if (isHindi) {
    const map: Record<string, string> = {
      Bihar: "बिहार समाचार",
      India: "भारत मुख्य समाचार",
      "Uttar Pradesh": "उत्तर प्रदेश समाचार",
      Jharkhand: "झारखंड समाचार",
      "Delhi NCR": "दिल्ली एनसीआर समाचार",
      "Jobs & Schemes": "सरकारी नौकरी भर्ती योजना",
    };
    return map[region] || `${region} समाचार`;
  }

  const mapEn: Record<string, string> = {
    Bihar: "Bihar latest news",
    India: "India breaking news",
    "Uttar Pradesh": "Uttar Pradesh latest news",
    Jharkhand: "Jharkhand latest news",
    "Delhi NCR": "Delhi NCR latest news",
    "Jobs & Schemes": "India government jobs scheme",
  };
  return mapEn[region] || `${region} latest news`;
}

async function fetchBingNewsItems(
  query: string,
  region: string,
  language: string,
  maxItems = 6
): Promise<{ items: LiveNewsItem[]; sources: LiveNewsSource[] }> {
  const mkt = language === "hindi" ? "hi-IN" : "en-IN";
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=${mkt}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  let xmlText = "";
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; ViralNewsStudio/1.0; +https://www.bing.com/news)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
      },
    });
    if (!resp.ok) {
      throw new Error(`Bing News feed returned HTTP ${resp.status}`);
    }
    xmlText = await resp.text();
  } finally {
    clearTimeout(timeout);
  }

  const itemMatches = xmlText.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  const items: LiveNewsItem[] = [];
  const sources: LiveNewsSource[] = [];
  const seenHeadlines = new Set<string>();
  const seenSources = new Set<string>();

  for (let i = 0; i < itemMatches.length && items.length < maxItems; i++) {
    const block = itemMatches[i];
    const headline = extractXmlTag(block, "title");
    if (!headline) continue;

    const dedupeKey = headline.toLowerCase().slice(0, 55);
    if (seenHeadlines.has(dedupeKey)) continue;
    seenHeadlines.add(dedupeKey);

    const rawDesc = extractXmlTag(block, "description");
    const cleanSource =
      extractXmlTag(block, "News:Source") || extractXmlTag(block, "source") || "News Desk";
    const pubDate = extractXmlTag(block, "pubDate");
    const rawLink = extractXmlTag(block, "link");
    const sourceUrl = unwrapBingArticleUrl(rawLink);
    const rawImg = extractXmlTag(block, "News:Image");
    const imgId = extractBingImageId(rawImg);
    const newsImageUrl = imgId ? `/api/news-image?id=${encodeURIComponent(imgId)}` : null;

    const publishedHint = formatRelativePubDate(pubDate);
    const { category, suggestedBadge, suggestedBgId, suggestedThemeId } = classifyHeadline(
      headline,
      region,
      language
    );
    const suggestedDateline = extractIndianDateline(headline, region);

    const trimmedDesc =
      rawDesc.length > 20
        ? rawDesc.length > 200
          ? `${rawDesc.slice(0, 197).trim()}...`
          : rawDesc
        : language === "hindi"
          ? `${cleanSource} की ताज़ा रिपोर्ट (${region}) — वायरल सोशल मीडिया पोस्ट या ग्राफिक कार्ड बनाने के लिए नीचे टैप करें।`
          : `Latest ${region} update reported by ${cleanSource} — tap below to draft a viral Hinglish post or 3:4 news card.`;

    items.push({
      id: `${region.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}-${i}`,
      headline,
      summary: trimmedDesc,
      category,
      sourceName: cleanSource,
      publishedHint,
      suggestedBadge,
      suggestedBgId,
      suggestedThemeId,
      suggestedDateline,
      newsImageUrl,
      sourceUrl,
    });

    if (sourceUrl && !seenSources.has(cleanSource)) {
      seenSources.add(cleanSource);
      sources.push({
        title: cleanSource,
        uri: sourceUrl,
      });
    }
  }

  return { items, sources };
}

const TOPIC_STOPWORDS = new Set([
  "में",
  "के",
  "का",
  "की",
  "को",
  "ने",
  "से",
  "पर",
  "और",
  "है",
  "हैं",
  "था",
  "थी",
  "थे",
  "लिए",
  "तक",
  "भी",
  "हो",
  "गया",
  "गई",
  "हुआ",
  "हुई",
  "किया",
  "रहा",
  "रही",
  "इस",
  "एक",
  "the",
  "in",
  "of",
  "on",
  "for",
  "and",
  "to",
  "a",
  "an",
  "with",
  "by",
  "is",
  "are",
  "was",
]);

function buildSearchKeywordsList(topic: string): string[] {
  const cleaned = topic
    .replace(/\(Source:[^)]+\)/gi, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned
    .split(" ")
    .filter((w) => w.length > 1 && !TOPIC_STOPWORDS.has(w.toLowerCase()));
}

async function matchNewsImageForTopic(
  topic: string,
  language: string
): Promise<{
  newsImageUrl: string | null;
  matchedSource: string | null;
  suggestedThemeId: ThemePresetId;
  suggestedBadge: string;
  suggestedBgId: string;
  suggestedDateline: string;
}> {
  const fallbackClass = classifyHeadline(topic, "India", language);
  const fallbackDateline = extractIndianDateline(topic, "India");
  const words = buildSearchKeywordsList(topic);

  if (words.length === 0) {
    return {
      newsImageUrl: null,
      matchedSource: null,
      suggestedThemeId: fallbackClass.suggestedThemeId,
      suggestedBadge: fallbackClass.suggestedBadge,
      suggestedBgId: fallbackClass.suggestedBgId,
      suggestedDateline: fallbackDateline,
    };
  }

  const candidateQueries = Array.from(
    new Set(
      [
        words.slice(0, 5).join(" "),
        words.slice(0, 3).join(" "),
        words.slice(0, 2).join(" "),
      ].filter((q) => q.length >= 3)
    )
  );

  for (const query of candidateQueries) {
    try {
      const { items } = await fetchBingNewsItems(query, "India", language, 5);
      const withImg = items.find((item) => Boolean(item.newsImageUrl));
      if (withImg && withImg.newsImageUrl) {
        return {
          newsImageUrl: withImg.newsImageUrl,
          matchedSource: withImg.sourceName,
          suggestedThemeId: fallbackClass.suggestedThemeId,
          suggestedBadge: fallbackClass.suggestedBadge,
          suggestedBgId: fallbackClass.suggestedBgId,
          suggestedDateline: fallbackDateline,
        };
      }
    } catch {
      // Try next broader query
    }
  }

  // Fallback across alternate market if primary market returned no photo
  const altLanguage = language === "hindi" ? "hinglish" : "hindi";
  const broadQuery = words.slice(0, 3).join(" ");
  if (broadQuery.length >= 3) {
    try {
      const { items } = await fetchBingNewsItems(broadQuery, "India", altLanguage, 5);
      const withImg = items.find((item) => Boolean(item.newsImageUrl));
      if (withImg && withImg.newsImageUrl) {
        return {
          newsImageUrl: withImg.newsImageUrl,
          matchedSource: withImg.sourceName,
          suggestedThemeId: fallbackClass.suggestedThemeId,
          suggestedBadge: fallbackClass.suggestedBadge,
          suggestedBgId: fallbackClass.suggestedBgId,
          suggestedDateline: fallbackDateline,
        };
      }
    } catch {
      // Fall back safely to preset theme/backdrop
    }
  }

  return {
    newsImageUrl: null,
    matchedSource: null,
    suggestedThemeId: fallbackClass.suggestedThemeId,
    suggestedBadge: fallbackClass.suggestedBadge,
    suggestedBgId: fallbackClass.suggestedBgId,
    suggestedDateline: fallbackDateline,
  };
}

function buildGoogleNewsRssUrl(region: string, language: string): string {
  const isHindi = language === "hindi";
  const localeParams = isHindi ? "hl=hi&gl=IN&ceid=IN:hi" : "hl=en-IN&gl=IN&ceid=IN:en";

  if (region === "India") {
    return `https://news.google.com/rss?${localeParams}`;
  }

  const queryMapHindi: Record<string, string> = {
    Bihar: "बिहार ताजा खबर",
    "Uttar Pradesh": "उत्तर प्रदेश ताजा खबर",
    Jharkhand: "झारखंड ताजा खबर",
    "Delhi NCR": "दिल्ली एनसीआर ताजा खबर",
    "Jobs & Schemes": "सरकारी नौकरी भर्ती योजना",
  };

  const queryMapEnglish: Record<string, string> = {
    Bihar: "Bihar latest news",
    "Uttar Pradesh": "Uttar Pradesh latest news",
    Jharkhand: "Jharkhand latest news",
    "Delhi NCR": "Delhi NCR latest news",
    "Jobs & Schemes": "India government jobs scheme recruitment",
  };

  const query = isHindi
    ? queryMapHindi[region] || `${region} ताजा खबर`
    : queryMapEnglish[region] || `${region} latest news`;

  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${localeParams}`;
}

interface GeneratePostBody {
  topic?: unknown;
  category?: unknown;
  language?: unknown;
  pageName?: unknown;
  newsImageUrl?: unknown;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    const err = new Error(
      "Gemini API key is not configured. Please check your GEMINI_API_KEY in Settings > Secrets."
    ) as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      const isRetryable = status === 503 || status === 500 || status === 504 || !status;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw lastError;
}

const VALID_CARD_LAYOUTS = ["split", "overlay"] as const;
const VALID_AUTO_INTERVALS = [15, 30, 60, 120] as const;

interface StudioGlobalConfig {
  pageName: string;
  showWatermark: boolean;
  defaultRegion: (typeof VALID_REGIONS)[number];
  defaultLanguage: (typeof VALID_LANGUAGES)[number];
  defaultThemeId: ThemePresetId;
  defaultCardLayout: (typeof VALID_CARD_LAYOUTS)[number];
  autoPostEnabled: boolean;
  autoPostIntervalMinutes: number;
  liveFeedAutoRefresh: boolean;
}

interface StoredAdminFacebook {
  pageId: string;
  encryptedToken: string;
  connectedPageName: string | null;
  connectedPageUsername: string | null;
  connectedPageFollowers: number | null;
  connectedPagePicture: string | null;
  lastVerifiedAt: string | null;
}

interface StudioStoreData {
  adminPasscodeHash: string | null;
  facebook: StoredAdminFacebook | null;
  studioConfig: StudioGlobalConfig;
}

const DEFAULT_STUDIO_CONFIG: StudioGlobalConfig = {
  pageName: "Bihar Samvad",
  showWatermark: true,
  defaultRegion: "Bihar",
  defaultLanguage: "hindi",
  defaultThemeId: "crimson",
  defaultCardLayout: "split",
  autoPostEnabled: false,
  autoPostIntervalMinutes: 30,
  liveFeedAutoRefresh: true,
};

const DATA_DIR = path.resolve(__dirname, "data");
const STORE_PATH = path.resolve(DATA_DIR, "studio-store.json");
const VAULT_KEY_PATH = path.resolve(DATA_DIR, ".vault-key");

if (!STORE_PATH.startsWith(DATA_DIR + path.sep) || !VAULT_KEY_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error("Invalid server data path configuration.");
}

const ADMIN_SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET ?? "").trim() || crypto.randomBytes(32).toString("hex");
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getVaultEncryptionKey(): Buffer {
  ensureDataDir();
  const envKey =
    (process.env.ADMIN_SESSION_SECRET ?? "").trim() ||
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
      ? process.env.GEMINI_API_KEY.trim()
      : "");

  let material = envKey;
  if (!material) {
    if (fs.existsSync(VAULT_KEY_PATH)) {
      material = fs.readFileSync(VAULT_KEY_PATH, "utf8").trim();
    }
    if (!material || material.length < 32) {
      material = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(VAULT_KEY_PATH, material, { encoding: "utf8", mode: 0o600 });
    }
  }
  return crypto.scryptSync(material, "viralnews-fb-vault-v1", 32);
}

function encryptSecret(plainText: string): string {
  const key = getVaultEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

function decryptSecret(encoded: string): string | null {
  try {
    const parts = encoded.split(":");
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], "base64");
    const authTag = Buffer.from(parts[1], "base64");
    const data = Buffer.from(parts[2], "base64");
    const key = getVaultEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

function redactFbSecrets(message: string): string {
  return message
    .replace(/EAA[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/access_token=[^&\s]+/gi, "access_token=[REDACTED]");
}

function maskTokenPreview(token: string): string {
  const clean = token.trim();
  if (clean.length <= 10) return "••••••••";
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
}

function sanitizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeStudioConfig(raw: Partial<StudioGlobalConfig> | undefined): StudioGlobalConfig {
  const pageName =
    typeof raw?.pageName === "string" && raw.pageName.trim().length > 0
      ? raw.pageName.trim().slice(0, 40)
      : DEFAULT_STUDIO_CONFIG.pageName;

  const defaultRegion = (VALID_REGIONS as readonly string[]).includes(String(raw?.defaultRegion))
    ? (raw?.defaultRegion as (typeof VALID_REGIONS)[number])
    : DEFAULT_STUDIO_CONFIG.defaultRegion;

  const defaultLanguage = (VALID_LANGUAGES as readonly string[]).includes(String(raw?.defaultLanguage))
    ? (raw?.defaultLanguage as (typeof VALID_LANGUAGES)[number])
    : DEFAULT_STUDIO_CONFIG.defaultLanguage;

  const defaultThemeId = (VALID_THEMES as readonly string[]).includes(String(raw?.defaultThemeId))
    ? (raw?.defaultThemeId as ThemePresetId)
    : DEFAULT_STUDIO_CONFIG.defaultThemeId;

  const defaultCardLayout = (VALID_CARD_LAYOUTS as readonly string[]).includes(
    String(raw?.defaultCardLayout)
  )
    ? (raw?.defaultCardLayout as (typeof VALID_CARD_LAYOUTS)[number])
    : DEFAULT_STUDIO_CONFIG.defaultCardLayout;

  const intervalNum = Number(raw?.autoPostIntervalMinutes);
  const autoPostIntervalMinutes = (VALID_AUTO_INTERVALS as readonly number[]).includes(intervalNum)
    ? intervalNum
    : DEFAULT_STUDIO_CONFIG.autoPostIntervalMinutes;

  return {
    pageName,
    showWatermark:
      typeof raw?.showWatermark === "boolean"
        ? raw.showWatermark
        : DEFAULT_STUDIO_CONFIG.showWatermark,
    defaultRegion,
    defaultLanguage,
    defaultThemeId,
    defaultCardLayout,
    autoPostEnabled:
      typeof raw?.autoPostEnabled === "boolean"
        ? raw.autoPostEnabled
        : DEFAULT_STUDIO_CONFIG.autoPostEnabled,
    autoPostIntervalMinutes,
    liveFeedAutoRefresh:
      typeof raw?.liveFeedAutoRefresh === "boolean"
        ? raw.liveFeedAutoRefresh
        : DEFAULT_STUDIO_CONFIG.liveFeedAutoRefresh,
  };
}

function readStudioStore(): StudioStoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return {
        adminPasscodeHash: null,
        facebook: null,
        studioConfig: { ...DEFAULT_STUDIO_CONFIG },
      };
    }
    const rawText = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(rawText) as Partial<StudioStoreData>;
    return {
      adminPasscodeHash:
        typeof parsed.adminPasscodeHash === "string" ? parsed.adminPasscodeHash : null,
      facebook: parsed.facebook ?? null,
      studioConfig: sanitizeStudioConfig(parsed.studioConfig),
    };
  } catch {
    return {
      adminPasscodeHash: null,
      facebook: null,
      studioConfig: { ...DEFAULT_STUDIO_CONFIG },
    };
  }
}

function writeStudioStore(data: StudioStoreData): void {
  ensureDataDir();
  const tempPath = path.resolve(DATA_DIR, `studio-store.${process.pid}.tmp`);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error("Unsafe store temp path.");
  }
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tempPath, STORE_PATH);
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(candidate: string, envPasscode: string): boolean {
  const a = crypto.createHash("sha256").update(candidate, "utf8").digest();
  const b = crypto.createHash("sha256").update(envPasscode, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPass = (process.env.ADMIN_PASSCODE ?? "").trim();
  if (envPass.length > 0) {
    return verifyEnvPasscode(passcode, envPass);
  }
  const store = readStudioStore();
  if (!store.adminPasscodeHash) return false;
  return verifyPasscodeHash(passcode, store.adminPasscodeHash);
}

function signAdminSessionToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  const payloadB64 = Buffer.from(
    JSON.stringify({ role: "admin", iat: now, exp: expiresAt }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", ADMIN_SESSION_SECRET)
    .update(payloadB64)
    .digest("base64url");
  return { token: `${payloadB64}.${sig}`, expiresAt };
}

function verifyAdminSessionToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  try {
    const expectedSig = crypto
      .createHmac("sha256", ADMIN_SESSION_SECRET)
      .update(payloadB64)
      .digest();
    const actualSig = Buffer.from(sigB64, "base64url");
    if (expectedSig.length !== actualSig.length) return false;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return false;

    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      role?: string;
      exp?: number;
    };
    return payload.role === "admin" && typeof payload.exp === "number" && payload.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token || !verifyAdminSessionToken(token)) {
    res.status(401).json({ error: "Admin session locked or expired. Please unlock Admin Panel." });
    return;
  }
  next();
}

function getEffectiveFacebookCredentials(): {
  configured: boolean;
  source: "admin" | "secrets" | "none";
  pageId: string;
  token: string;
  storedMeta: StoredAdminFacebook | null;
} {
  const store = readStudioStore();
  if (store.facebook && /^\d{5,30}$/.test(store.facebook.pageId)) {
    const decrypted = decryptSecret(store.facebook.encryptedToken);
    if (decrypted && decrypted.trim().length > 20) {
      return {
        configured: true,
        source: "admin",
        pageId: store.facebook.pageId,
        token: decrypted.trim(),
        storedMeta: store.facebook,
      };
    }
  }

  const envPageId = (process.env.FACEBOOK_PAGE_ID ?? "").trim();
  const envToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN ?? "").trim();
  if (/^\d{5,30}$/.test(envPageId) && envToken.length > 20) {
    return {
      configured: true,
      source: "secrets",
      pageId: envPageId,
      token: envToken,
      storedMeta: null,
    };
  }

  return {
    configured: false,
    source: "none",
    pageId: "",
    token: "",
    storedMeta: null,
  };
}

async function verifyAndExchangeFacebookPageToken(
  pageId: string,
  rawToken: string
): Promise<{
  effectiveToken: string;
  pageName: string | null;
  username: string | null;
  followersCount: number | null;
  pictureUrl: string | null;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  let resp: globalThis.Response;
  try {
    resp = await fetch(
      `https://graph.facebook.com/v22.0/${encodeURIComponent(pageId)}?fields=id,name,username,fan_count,followers_count,picture{url},access_token&access_token=${encodeURIComponent(rawToken)}`,
      { signal: controller.signal }
    );
  } finally {
    clearTimeout(timeout);
  }

  const data = (await resp.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    username?: string;
    fan_count?: number;
    followers_count?: number;
    picture?: { data?: { url?: string } };
    access_token?: string;
    error?: { message?: string };
  };

  if (!resp.ok || !data.id) {
    const cleanErr =
      typeof data?.error?.message === "string"
        ? redactFbSecrets(data.error.message)
        : `Facebook Graph API rejected Page ID or Token (HTTP ${resp.status}).`;
    throw new Error(cleanErr);
  }

  const effectiveToken =
    typeof data.access_token === "string" && data.access_token.trim().length > 20
      ? data.access_token.trim()
      : rawToken;

  const followers =
    typeof data.followers_count === "number"
      ? data.followers_count
      : typeof data.fan_count === "number"
        ? data.fan_count
        : null;

  return {
    effectiveToken,
    pageName: typeof data.name === "string" ? data.name.trim() : null,
    username: typeof data.username === "string" ? data.username.trim() : null,
    followersCount: followers,
    pictureUrl: sanitizeHttpsUrl(data.picture?.data?.url),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
  });

  app.get("/api/studio/config", (_req: Request, res: Response) => {
    const store = readStudioStore();
    res.json(store.studioConfig);
  });

  app.get("/api/admin/auth/status", (req: Request, res: Response) => {
    const envPassActive = (process.env.ADMIN_PASSCODE ?? "").trim().length > 0;
    const store = readStudioStore();
    const authConfigured = envPassActive || Boolean(store.adminPasscodeHash);
    const bearer = extractBearerToken(req);
    const authenticated = Boolean(bearer && verifyAdminSessionToken(bearer));
    res.json({ authConfigured, envPasscodeActive: envPassActive, authenticated });
  });

  app.post("/api/admin/auth/bootstrap", (req: Request, res: Response) => {
    const envPassActive = (process.env.ADMIN_PASSCODE ?? "").trim().length > 0;
    const store = readStudioStore();
    if (envPassActive || store.adminPasscodeHash) {
      res.status(409).json({
        error: "Admin passcode is already configured. Please unlock using your existing passcode.",
      });
      return;
    }

    const body = (req.body ?? {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
    if (passcode.length < 6 || passcode.length > 100) {
      res.status(400).json({
        error: "Passcode must be between 6 and 100 characters.",
      });
      return;
    }

    store.adminPasscodeHash = hashPasscode(passcode);
    writeStudioStore(store);
    const session = signAdminSessionToken();
    res.json(session);
  });

  app.post("/api/admin/auth/login", (req: Request, res: Response) => {
    const envPassActive = (process.env.ADMIN_PASSCODE ?? "").trim().length > 0;
    const store = readStudioStore();
    if (!envPassActive && !store.adminPasscodeHash) {
      res.status(400).json({
        error: "Admin passcode is not set yet. Complete first-run setup first.",
      });
      return;
    }

    const body = (req.body ?? {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === "string" ? body.passcode.trim() : "";
    if (!passcode || !verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: "Incorrect Admin Passcode." });
      return;
    }

    const session = signAdminSessionToken();
    res.json(session);
  });

  app.post("/api/admin/auth/change-passcode", requireAdminAuth, (req: Request, res: Response) => {
    const envPassActive = (process.env.ADMIN_PASSCODE ?? "").trim().length > 0;
    if (envPassActive) {
      res.status(400).json({
        error: "ADMIN_PASSCODE is managed in Settings > Secrets and cannot be overwritten from UI.",
      });
      return;
    }

    const body = (req.body ?? {}) as { currentPasscode?: unknown; newPasscode?: unknown };
    const currentPasscode =
      typeof body.currentPasscode === "string" ? body.currentPasscode.trim() : "";
    const newPasscode = typeof body.newPasscode === "string" ? body.newPasscode.trim() : "";

    if (!verifyAdminPasscode(currentPasscode)) {
      res.status(401).json({ error: "Current passcode is incorrect." });
      return;
    }
    if (newPasscode.length < 6 || newPasscode.length > 100) {
      res.status(400).json({ error: "New passcode must be between 6 and 100 characters." });
      return;
    }

    const store = readStudioStore();
    store.adminPasscodeHash = hashPasscode(newPasscode);
    writeStudioStore(store);
    res.json({ success: true });
  });

  app.get("/api/admin/overview", requireAdminAuth, (_req: Request, res: Response) => {
    const store = readStudioStore();
    const creds = getEffectiveFacebookCredentials();

    res.json({
      facebook: {
        configured: creds.configured,
        source: creds.source,
        pageId: creds.pageId,
        tokenPreview: creds.token ? maskTokenPreview(creds.token) : "",
        connectedPageName: creds.storedMeta?.connectedPageName ?? null,
        connectedPageUsername: creds.storedMeta?.connectedPageUsername ?? null,
        connectedPageFollowers: creds.storedMeta?.connectedPageFollowers ?? null,
        connectedPagePicture: creds.storedMeta?.connectedPagePicture ?? null,
        lastVerifiedAt: creds.storedMeta?.lastVerifiedAt ?? null,
      },
      studioConfig: store.studioConfig,
    });
  });

  app.post("/api/admin/facebook/discover-pages", requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { accessToken?: unknown };
      const rawToken = typeof body.accessToken === "string" ? body.accessToken.trim() : "";
      const tokenToUse = rawToken.length > 20 ? rawToken : getEffectiveFacebookCredentials().token;

      if (!tokenToUse || tokenToUse.length <= 20) {
        res.status(400).json({ error: "Paste a valid Facebook Access Token first." });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let resp: globalThis.Response;
      try {
        resp = await fetch(
          `https://graph.facebook.com/v22.0/me/accounts?fields=id,name,category,fan_count,followers_count,picture{url}&limit=25&access_token=${encodeURIComponent(tokenToUse)}`,
          { signal: controller.signal }
        );
      } finally {
        clearTimeout(timeout);
      }

      const data = (await resp.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          name?: string;
          category?: string;
          fan_count?: number;
          followers_count?: number;
          picture?: { data?: { url?: string } };
        }>;
        error?: { message?: string };
      };

      if (!resp.ok) {
        const msg =
          typeof data?.error?.message === "string"
            ? redactFbSecrets(data.error.message)
            : `Could not discover pages (HTTP ${resp.status}).`;
        res.status(422).json({ error: msg });
        return;
      }

      const pages = (Array.isArray(data.data) ? data.data : [])
        .filter((p) => typeof p.id === "string" && /^\d{5,30}$/.test(p.id))
        .map((p) => ({
          id: String(p.id),
          name: typeof p.name === "string" ? p.name.trim() : "Facebook Page",
          category: typeof p.category === "string" ? p.category.trim() : null,
          followersCount:
            typeof p.followers_count === "number"
              ? p.followers_count
              : typeof p.fan_count === "number"
                ? p.fan_count
                : null,
          pictureUrl: sanitizeHttpsUrl(p.picture?.data?.url),
        }));

      res.json({ pages });
    } catch (err: unknown) {
      const msg = err instanceof Error ? redactFbSecrets(err.message) : "Failed to inspect token pages.";
      res.status(502).json({ error: msg });
    }
  });

  app.post("/api/admin/facebook", requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        pageId?: unknown;
        pageAccessToken?: unknown;
        keepExistingToken?: unknown;
      };
      const pageId = typeof body.pageId === "string" ? body.pageId.trim() : "";
      const inputToken =
        typeof body.pageAccessToken === "string" ? body.pageAccessToken.trim() : "";
      const keepExistingToken = body.keepExistingToken === true;

      if (!/^\d{5,30}$/.test(pageId)) {
        res.status(400).json({
          error: "Facebook Page ID must be 5 to 30 numeric digits (example: 102938475612345).",
        });
        return;
      }

      let candidateToken = inputToken;
      if (!candidateToken && keepExistingToken) {
        candidateToken = getEffectiveFacebookCredentials().token;
      }

      if (candidateToken.length <= 20) {
        res.status(400).json({
          error: "Please enter a valid Facebook Page Access Token.",
        });
        return;
      }

      const verified = await verifyAndExchangeFacebookPageToken(pageId, candidateToken);
      const store = readStudioStore();
      const nowIso = new Date().toISOString();

      store.facebook = {
        pageId,
        encryptedToken: encryptSecret(verified.effectiveToken),
        connectedPageName: verified.pageName,
        connectedPageUsername: verified.username,
        connectedPageFollowers: verified.followersCount,
        connectedPagePicture: verified.pictureUrl,
        lastVerifiedAt: nowIso,
      };
      writeStudioStore(store);

      res.json({
        configured: true,
        source: "admin",
        pageId,
        tokenPreview: maskTokenPreview(verified.effectiveToken),
        connectedPageName: verified.pageName,
        connectedPageUsername: verified.username,
        connectedPageFollowers: verified.followersCount,
        connectedPagePicture: verified.pictureUrl,
        lastVerifiedAt: nowIso,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not verify Facebook credentials.";
      res.status(422).json({ error: msg });
    }
  });

  app.post("/api/admin/facebook/test", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const creds = getEffectiveFacebookCredentials();
      if (!creds.configured) {
        res.status(400).json({ error: "No Facebook Page ID or Token configured yet." });
        return;
      }

      const verified = await verifyAndExchangeFacebookPageToken(creds.pageId, creds.token);
      const store = readStudioStore();
      const nowIso = new Date().toISOString();

      if (store.facebook && creds.source === "admin") {
        store.facebook = {
          ...store.facebook,
          encryptedToken: encryptSecret(verified.effectiveToken),
          connectedPageName: verified.pageName,
          connectedPageUsername: verified.username,
          connectedPageFollowers: verified.followersCount,
          connectedPagePicture: verified.pictureUrl,
          lastVerifiedAt: nowIso,
        };
        writeStudioStore(store);
      }

      res.json({
        configured: true,
        source: creds.source,
        pageId: creds.pageId,
        tokenPreview: maskTokenPreview(verified.effectiveToken),
        connectedPageName: verified.pageName,
        connectedPageUsername: verified.username,
        connectedPageFollowers: verified.followersCount,
        connectedPagePicture: verified.pictureUrl,
        lastVerifiedAt: nowIso,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Connection test failed.";
      res.status(422).json({ error: msg });
    }
  });

  app.delete("/api/admin/facebook", requireAdminAuth, (_req: Request, res: Response) => {
    const store = readStudioStore();
    store.facebook = null;
    writeStudioStore(store);
    const fallback = getEffectiveFacebookCredentials();
    res.json({
      configured: fallback.configured,
      source: fallback.source,
      pageId: fallback.pageId,
      tokenPreview: fallback.token ? maskTokenPreview(fallback.token) : "",
      connectedPageName: null,
      connectedPageUsername: null,
      connectedPageFollowers: null,
      connectedPagePicture: null,
      lastVerifiedAt: null,
    });
  });

  app.get("/api/admin/facebook/posts", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const creds = getEffectiveFacebookCredentials();
      if (!creds.configured) {
        res.json({ posts: [] });
        return;
      }

      const verified = await verifyAndExchangeFacebookPageToken(creds.pageId, creds.token);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      let resp: globalThis.Response;
      try {
        resp = await fetch(
          `https://graph.facebook.com/v22.0/${encodeURIComponent(creds.pageId)}/posts?fields=id,message,created_time,permalink_url,full_picture&limit=6&access_token=${encodeURIComponent(verified.effectiveToken)}`,
          { signal: controller.signal }
        );
      } finally {
        clearTimeout(timeout);
      }

      const data = (await resp.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          message?: string;
          created_time?: string;
          permalink_url?: string;
          full_picture?: string;
        }>;
        error?: { message?: string };
      };

      if (!resp.ok) {
        const msg =
          typeof data?.error?.message === "string"
            ? redactFbSecrets(data.error.message)
            : "Could not load recent page posts.";
        res.status(422).json({ error: msg });
        return;
      }

      const posts = (Array.isArray(data.data) ? data.data : []).map((p) => ({
        id: String(p.id || ""),
        message: typeof p.message === "string" ? p.message.trim() : "(Photo post)",
        createdTime: typeof p.created_time === "string" ? p.created_time : "",
        permalinkUrl: sanitizeHttpsUrl(p.permalink_url),
        imageUrl: sanitizeHttpsUrl(p.full_picture),
      }));

      res.json({ posts });
    } catch (err: unknown) {
      const msg = err instanceof Error ? redactFbSecrets(err.message) : "Failed to fetch recent posts.";
      res.status(502).json({ error: msg });
    }
  });

  app.post("/api/admin/settings", requireAdminAuth, (req: Request, res: Response) => {
    const store = readStudioStore();
    const incoming = (req.body ?? {}) as Partial<StudioGlobalConfig>;
    const updated = sanitizeStudioConfig({ ...store.studioConfig, ...incoming });
    store.studioConfig = updated;
    writeStudioStore(store);
    res.json({ studioConfig: updated });
  });

  app.post("/api/admin/cache/clear", requireAdminAuth, (_req: Request, res: Response) => {
    liveNewsCache.clear();
    newsImageCache.clear();
    res.json({ success: true });
  });

  app.get("/api/admin/export-github-zip", requireAdminAuth, (_req: Request, res: Response) => {
    try {
      const store = readStudioStore();
      const appTitle = store.studioConfig.pageName
        ? `${store.studioConfig.pageName} — ViralNews Studio AI`
        : "ViralNews Studio AI";
      const { zipBuffer, fileCount } = createGitHubSourceZip(__dirname, appTitle);

      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="viralnews-studio-github.zip"'
      );
      res.setHeader("X-Export-File-Count", String(fileCount));
      res.setHeader("Cache-Control", "no-store");
      res.send(zipBuffer);
    } catch {
      res.status(500).json({ error: "Could not build GitHub source ZIP archive." });
    }
  });

  app.get("/api/facebook/status", (_req: Request, res: Response) => {
    const creds = getEffectiveFacebookCredentials();
    res.json({ configured: creds.configured });
  });

  app.post("/api/facebook/publish", async (req: Request, res: Response) => {
    try {
      const creds = getEffectiveFacebookCredentials();
      const pageId = creds.pageId;
      const rawToken = creds.token;

      if (!creds.configured) {
        res.status(400).json({
          code: "FB_NOT_CONFIGURED",
          error:
            "Facebook Page direct publishing is not configured yet. Connect your Page ID & Token inside the Admin Panel tab (or Settings > Secrets).",
        });
        return;
      }

      const body = (req.body ?? {}) as { caption?: unknown; imageDataUrl?: unknown };
      const caption = typeof body.caption === "string" ? body.caption.trim() : "";
      const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl.trim() : "";

      if (caption.length === 0 || caption.length > 6000) {
        res.status(400).json({
          error: "Post caption must be between 1 and 6,000 characters.",
        });
        return;
      }

      const dataUrlMatch = imageDataUrl.match(
        /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/
      );
      if (!dataUrlMatch) {
        res.status(400).json({
          error: "Invalid card image format. Please regenerate the card and try again.",
        });
        return;
      }

      const mimeType = dataUrlMatch[1];
      const base64Data = dataUrlMatch[2];
      const imageBuffer = Buffer.from(base64Data, "base64");

      if (imageBuffer.byteLength === 0 || imageBuffer.byteLength > 8 * 1024 * 1024) {
        res.status(400).json({
          error: "Card image exceeds the 8 MB upload limit.",
        });
        return;
      }

      // If user supplied a User Access Token, try exchanging it for the Page Access Token automatically
      let publishToken = rawToken;
      try {
        const pageTokenResp = await fetch(
          `https://graph.facebook.com/v22.0/${pageId}?fields=access_token&access_token=${encodeURIComponent(rawToken)}`
        );
        const pageTokenJson = (await pageTokenResp.json().catch(() => ({}))) as {
          access_token?: string;
        };
        if (pageTokenResp.ok && typeof pageTokenJson.access_token === "string" && pageTokenJson.access_token.length > 20) {
          publishToken = pageTokenJson.access_token;
        }
      } catch {
        // Proceed with configured token if lookup fails
      }

      const ext = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
      const formData = new FormData();
      formData.append(
        "source",
        new Blob([imageBuffer], { type: mimeType }),
        `viralnews-card.${ext}`
      );
      formData.append("message", caption);
      formData.append("published", "true");
      formData.append("access_token", publishToken);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);

      let fbResp: globalThis.Response;
      try {
        fbResp = await fetch(`https://graph.facebook.com/v22.0/${pageId}/photos`, {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      const fbJson = (await fbResp.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string; code?: number };
      };

      if (!fbResp.ok || !fbJson.id) {
        const rawFbMsg =
          typeof fbJson?.error?.message === "string"
            ? redactFbSecrets(fbJson.error.message)
            : `Facebook Graph API rejected the upload (HTTP ${fbResp.status}).`;

        const isPermissionIssue =
          rawFbMsg.includes("publish_actions") ||
          rawFbMsg.includes("pages_manage_posts") ||
          fbJson?.error?.code === 200 ||
          fbJson?.error?.code === 190 ||
          fbResp.status === 403 ||
          fbResp.status === 401;

        if (isPermissionIssue) {
          res.status(422).json({
            code: "FB_PERMISSION_ERROR",
            error:
              "Facebook token needs a Page Access Token with 'pages_manage_posts' & 'pages_read_engagement' permissions. Update your token in the Admin Panel tab or Settings > Secrets.",
          });
          return;
        }

        // Return 422/502 instead of 403 so edge proxies never replace JSON with an HTML 403 page
        const safeStatus = fbResp.status === 400 ? 400 : 502;
        res.status(safeStatus).json({
          error: rawFbMsg,
        });
        return;
      }

      const postId = fbJson.post_id || fbJson.id;
      const permalinkUrl = `https://www.facebook.com/${encodeURIComponent(postId)}`;

      res.json({
        success: true,
        photoId: fbJson.id,
        postId,
        permalinkUrl,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? redactFbSecrets(err.message) : "Failed to publish to Facebook Page.";
      res.status(502).json({ error: msg });
    }
  });

  app.get("/api/news-image", async (req: Request, res: Response) => {
    try {
      const imgId = typeof req.query.id === "string" ? req.query.id.trim() : "";
      if (!BING_IMAGE_ID_REGEX.test(imgId)) {
        res.status(400).json({ error: "Invalid news image identifier." });
        return;
      }

      const cached = newsImageCache.get(imgId);
      if (cached && cached.expiresAt > Date.now()) {
        // Refresh LRU order
        newsImageCache.delete(imgId);
        newsImageCache.set(imgId, cached);
        res.setHeader("Content-Type", cached.contentType);
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.send(cached.buffer);
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(
          `https://www.bing.com/th?id=${encodeURIComponent(imgId)}&pid=News&w=1080&h=900&c=7`,
          {
            signal: controller.signal,
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; ViralNewsStudio/1.0)",
              Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
            },
          }
        );
      } finally {
        clearTimeout(timeout);
      }

      if (!upstream.ok) {
        res.status(404).json({ error: "News image unavailable." });
        return;
      }

      const contentType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!contentType.startsWith("image/")) {
        res.status(422).json({ error: "Upstream response was not an image." });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) {
        res.status(422).json({ error: "News image size is invalid." });
        return;
      }

      if (newsImageCache.size >= MAX_IMAGE_CACHE) {
        const oldestKey = newsImageCache.keys().next().value;
        if (oldestKey) newsImageCache.delete(oldestKey);
      }
      newsImageCache.set(imgId, {
        expiresAt: Date.now() + IMAGE_CACHE_TTL_MS,
        contentType,
        buffer,
      });

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(buffer);
    } catch {
      res.status(502).json({ error: "Failed to load news photo." });
    }
  });

  app.get("/api/match-news-image", async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (q.length < 3 || q.length > 300) {
        res.status(400).json({ error: "Headline query must be between 3 and 300 characters." });
        return;
      }
      const rawLang = typeof req.query.language === "string" ? req.query.language.trim() : "hindi";
      const language = (VALID_LANGUAGES as readonly string[]).includes(rawLang)
        ? rawLang
        : "hindi";

      const match = await matchNewsImageForTopic(q, language);
      res.json(match);
    } catch {
      res.status(502).json({ error: "Could not match a news photo right now." });
    }
  });

  app.get("/api/live-news", async (req: Request, res: Response) => {
    try {
      const rawRegion = typeof req.query.region === "string" ? req.query.region.trim() : "Bihar";
      const region = (VALID_REGIONS as readonly string[]).includes(rawRegion)
        ? rawRegion
        : "Bihar";

      const rawLanguage =
        typeof req.query.language === "string" ? req.query.language.trim() : "hindi";
      const language = (VALID_LANGUAGES as readonly string[]).includes(rawLanguage)
        ? rawLanguage
        : "hindi";

      const forceRefresh = req.query.force === "1" || req.query.force === "true";
      const cacheKey = `${region}::${language}`;
      const cached = liveNewsCache.get(cacheKey);
      if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }

      let items: LiveNewsItem[] = [];
      let sources: LiveNewsSource[] = [];

      // Primary: Bing News RSS (provides real story photos <News:Image> + article descriptions)
      try {
        const bingResult = await fetchBingNewsItems(
          buildBingNewsQuery(region, language),
          region,
          language,
          6
        );
        items = bingResult.items;
        sources = bingResult.sources;
      } catch {
        items = [];
        sources = [];
      }

      // Fallback: Google News RSS if Bing News returned empty
      if (items.length === 0) {
        const rssUrl = buildGoogleNewsRssUrl(region, language);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);

        let xmlText = "";
        try {
          const rssResp = await fetch(rssUrl, {
            signal: controller.signal,
            headers: {
              "User-Agent":
                "Mozilla/5.0 (compatible; ViralNewsStudio/1.0; +https://news.google.com/)",
              Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
            },
          });
          if (!rssResp.ok) {
            throw new Error(`News feed returned HTTP ${rssResp.status}`);
          }
          xmlText = await rssResp.text();
        } finally {
          clearTimeout(timeout);
        }

        const itemMatches = xmlText.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
        const seenHeadlines = new Set<string>();
        const seenSources = new Set<string>();

        for (let i = 0; i < itemMatches.length && items.length < 6; i++) {
          const block = itemMatches[i];
          const rawTitle = extractXmlTag(block, "title");
          const sourceTag = extractXmlTag(block, "source");
          const link = extractXmlTag(block, "link");
          const pubDate = extractXmlTag(block, "pubDate");

          if (!rawTitle) continue;

          let sourceName = sourceTag;
          let headline = rawTitle;

          const dashIdx = rawTitle.lastIndexOf(" - ");
          if (dashIdx > 12) {
            const suffix = rawTitle.slice(dashIdx + 3).trim();
            if (!sourceName) sourceName = suffix;
            headline = rawTitle.slice(0, dashIdx).trim();
          }

          const dedupeKey = headline.toLowerCase().slice(0, 55);
          if (seenHeadlines.has(dedupeKey)) continue;
          seenHeadlines.add(dedupeKey);

          const cleanSource = sourceName || "News Desk";
          const publishedHint = formatRelativePubDate(pubDate);
          const { category, suggestedBadge, suggestedBgId, suggestedThemeId } = classifyHeadline(
            headline,
            region,
            language
          );

          const summary =
            language === "hindi"
              ? `${cleanSource} की ताज़ा रिपोर्ट (${region}) — वायरल सोशल मीडिया पोस्ट या ग्राफिक कार्ड बनाने के लिए नीचे टैप करें।`
              : `Latest ${region} update reported by ${cleanSource} — tap below to draft a viral Hinglish post or 3:4 news card.`;

          items.push({
            id: `${region.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}-${i}`,
            headline,
            summary,
            category,
            sourceName: cleanSource,
            publishedHint,
            suggestedBadge,
            suggestedBgId,
            suggestedThemeId,
            suggestedDateline: extractIndianDateline(headline, region),
            newsImageUrl: null,
            sourceUrl: link || undefined,
          });

          if (link && !seenSources.has(cleanSource)) {
            seenSources.add(cleanSource);
            sources.push({
              title: cleanSource,
              uri: link,
            });
          }
        }
      }

      if (items.length === 0) {
        res.status(502).json({
          error: "Could not load live headlines right now. Please tap Refresh News to try again.",
        });
        return;
      }

      const payload: LiveNewsResponse = {
        region,
        language,
        fetchedAt: new Date().toISOString(),
        items,
        sources: sources.slice(0, 6),
      };

      liveNewsCache.set(cacheKey, {
        expiresAt: Date.now() + LIVE_NEWS_TTL_MS,
        payload,
      });

      res.json(payload);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to fetch live news feed.";
      res.status(502).json({
        error: `Live news feed temporarily unavailable (${msg}). Tap Refresh News to retry.`,
      });
    }
  });

  app.post("/api/generate-post", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as GeneratePostBody;
      const topic = typeof body.topic === "string" ? body.topic.trim() : "";
      const category =
        typeof body.category === "string" &&
        (VALID_CATEGORIES as readonly string[]).includes(body.category)
          ? body.category
          : "Breaking News";
      const language =
        typeof body.language === "string" &&
        (VALID_LANGUAGES as readonly string[]).includes(body.language)
          ? body.language
          : "hindi";
      const pageName =
        typeof body.pageName === "string" && body.pageName.trim().length > 0
          ? body.pageName.trim().slice(0, 60)
          : "Bihar Samvad";
      const rawNewsImageUrl =
        typeof body.newsImageUrl === "string" ? body.newsImageUrl.trim() : "";
      const suppliedNewsImageUrl = /^\/api\/news-image\?id=[A-Za-z0-9._-]{4,120}$/.test(
        rawNewsImageUrl
      )
        ? rawNewsImageUrl
        : null;

      if (topic.length < 4) {
        res.status(400).json({
          error: "Please enter a news topic, rough notes, or headline (at least 4 characters).",
        });
        return;
      }

      if (topic.length > 2500) {
        res.status(400).json({
          error: "Input text is too long. Keep your notes under 2,500 characters.",
        });
        return;
      }

      const ai = getGeminiClient();

      const languageInstruction =
        language === "hindi"
          ? "Write ALL content (headline, paragraphs, engagementQuestion, cardHeadline, cardSubheadline) in natural, sharp, contemporary Indian Hindi using Devanagari script (हिन्दी). Hashtags can mix trending Hindi/Devanagari and English regional news hashtags."
          : "Write ALL content (headline, paragraphs, engagementQuestion, cardHeadline, cardSubheadline) in punchy, natural Hinglish (conversational Hindi written in Roman English script, the way top Indian Facebook/Instagram news pages write).";

      const systemInstruction = `You are a veteran Indian digital newsroom editor and viral Facebook/Instagram news page strategist for the page "${pageName}".
Your specialty is turning rough news notes or headlines into ultra-engaging, factual, high-retention social media posts and matching graphic card copy for Indian audiences.

Rules:
1. ${languageInstruction}
2. The headline MUST begin with the alert emoji 🚨 followed by a space and a crisp, scroll-stopping news headline.
3. Produce 3 to 4 short, punchy paragraphs (2-3 sentences max each) structured for fast mobile reading: Hook -> Key Details/Impact -> Practical takeaway or official update. Never fabricate specific statistics or fake quotes not implied by the user's input; frame details accurately as reported updates.
4. Write 1 strong, comment-driving engagementQuestion at the end that invites readers to share their city/opinion in the comments.
5. Generate 5 to 6 trending, high-discovery hashtags starting with # relevant to the category, region, and topic (include a clean hashtag version of "${pageName}").
6. Also generate concise Graphic Card Designer copy tailored specifically to this news story:
   - cardHeadline: 6 to 11 punchy words without emojis, ideal for bold broadcast typography on a 3:4 news graphic card.
   - cardSubheadline: 1 concise summary line (max 14 words) for the sub-headline strip.
   - suggestedBadge: pick the single best badge from: "BREAKING NEWS", "बड़ी खबर", "हाई अलर्ट", "वायरल".
   - suggestedBgId: pick the single best background preset from: "flood" (weather/rain/river/disaster), "police" (crime/alert/traffic/law), "politics" (government/elections/assembly/ministers/schemes), "education" (exams/jobs/students/recruitment), "studio" (general breaking news or viral trending).
   - suggestedThemeId: pick the best visual color theme for the story mood from: "crimson" (urgent breaking/crime/high alert), "royal" (weather/civic/railways/infrastructure), "gold" (politics/cabinet/high-profile/viral), "emerald" (government welfare schemes/jobs/economy/agriculture).
   - suggestedDateline: uppercase location & date tag matching the story's city/state, e.g. "PATNA · ${formatTodayDateLabel()}" or "BIHAR · ${formatTodayDateLabel()}" or "INDIA · ${formatTodayDateLabel()}".`;

      const userPrompt = `News Page Name: ${pageName}
Category: ${category}
Output Script: ${language === "hindi" ? "Hindi (Devanagari)" : "Hinglish (Roman script)"}

Source Topic / Rough Notes:
${topic}`;

      const buildRequestConfig = (thinkingLevel: ThinkingLevel) => ({
        systemInstruction,
        thinkingConfig: { thinkingLevel },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: {
              type: Type.STRING,
              description: "Eye-catching news headline starting with 🚨 emoji.",
            },
            paragraphs: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 to 4 short, high-retention summary paragraphs.",
            },
            engagementQuestion: {
              type: Type.STRING,
              description: "Comment-driving question for readers at the end of the post.",
            },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "5 to 6 relevant trending hashtags, each starting with #.",
            },
            cardHeadline: {
              type: Type.STRING,
              description: "Short bold headline (6-11 words, no emoji) for a 3:4 news graphic card.",
            },
            cardSubheadline: {
              type: Type.STRING,
              description: "1-line summary strip (max 14 words) for the graphic card.",
            },
            suggestedBadge: {
              type: Type.STRING,
              description: 'One of: "BREAKING NEWS", "बड़ी खबर", "हाई अलर्ट", "वायरल".',
            },
            suggestedBgId: {
              type: Type.STRING,
              description: 'One of: "flood", "police", "politics", "education", "studio".',
            },
            suggestedThemeId: {
              type: Type.STRING,
              description: 'One of: "crimson", "royal", "gold", "emerald".',
            },
            suggestedDateline: {
              type: Type.STRING,
              description: 'Uppercase city/state & date dateline, e.g. "PATNA · 07 DEC 2026".',
            },
          },
          required: [
            "headline",
            "paragraphs",
            "engagementQuestion",
            "hashtags",
            "cardHeadline",
            "cardSubheadline",
            "suggestedBadge",
            "suggestedBgId",
            "suggestedThemeId",
            "suggestedDateline",
          ],
        },
      });

      const imageLookupPromise = suppliedNewsImageUrl
        ? Promise.resolve(null)
        : matchNewsImageForTopic(topic, language).catch(() => null);

      const generateAiPromise = (async () => {
        try {
          return await generateWithRetry(() =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: userPrompt,
              config: buildRequestConfig(ThinkingLevel.LOW),
            })
          );
        } catch (primaryErr: unknown) {
          const primaryStatus =
            typeof primaryErr === "object" && primaryErr !== null && "status" in primaryErr
              ? Number((primaryErr as { status?: unknown }).status)
              : 0;
          const primaryMsg = primaryErr instanceof Error ? primaryErr.message : "";
          const isQuotaOrRateLimit =
            primaryStatus === 429 ||
            primaryStatus === 503 ||
            primaryMsg.includes("RESOURCE_EXHAUSTED");

          if (!isQuotaOrRateLimit) {
            throw primaryErr;
          }

          return await generateWithRetry(() =>
            ai.models.generateContent({
              model: "gemini-3.1-flash-lite",
              contents: userPrompt,
              config: buildRequestConfig(ThinkingLevel.MINIMAL),
            })
          );
        }
      })();

      const [response, matchedPhotoInfo] = await Promise.all([
        generateAiPromise,
        imageLookupPromise,
      ]);

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        res.status(502).json({
          error: "The AI returned an empty response. Please try generating again.",
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        headline?: string;
        paragraphs?: string[];
        engagementQuestion?: string;
        hashtags?: string[];
        cardHeadline?: string;
        cardSubheadline?: string;
        suggestedBadge?: string;
        suggestedBgId?: string;
        suggestedThemeId?: string;
        suggestedDateline?: string;
      };

      const normalizedHeadline = (parsed.headline ?? "").trim().startsWith("🚨")
        ? (parsed.headline ?? "").trim()
        : `🚨 ${(parsed.headline ?? topic).trim()}`;

      const normalizedHashtags = Array.isArray(parsed.hashtags)
        ? parsed.hashtags
            .map((tag) => {
              const cleaned = String(tag).trim();
              return cleaned.startsWith("#") ? cleaned : `#${cleaned.replace(/\s+/g, "")}`;
            })
            .filter(Boolean)
            .slice(0, 6)
        : [];

      const fallbackClass = classifyHeadline(topic, "India", language);
      const rawTheme = String(parsed.suggestedThemeId ?? "").trim() as ThemePresetId;
      const suggestedThemeId: ThemePresetId = (VALID_THEMES as readonly string[]).includes(rawTheme)
        ? rawTheme
        : fallbackClass.suggestedThemeId;

      const rawPlace = String(parsed.suggestedDateline ?? "")
        .split("·")[0]
        .trim()
        .toUpperCase()
        .slice(0, 22);
      const suggestedDateline = rawPlace
        ? `${rawPlace} · ${formatTodayDateLabel()}`
        : extractIndianDateline(topic, "India");

      res.json({
        headline: normalizedHeadline,
        paragraphs: Array.isArray(parsed.paragraphs)
          ? parsed.paragraphs.map((p) => String(p).trim()).filter(Boolean).slice(0, 4)
          : [],
        engagementQuestion: String(parsed.engagementQuestion ?? "").trim(),
        hashtags: normalizedHashtags,
        cardHeadline: String(parsed.cardHeadline ?? normalizedHeadline.replace(/^🚨\s*/, "")).trim(),
        cardSubheadline: String(parsed.cardSubheadline ?? "").trim(),
        suggestedBadge: String(parsed.suggestedBadge ?? fallbackClass.suggestedBadge).trim(),
        suggestedBgId: String(parsed.suggestedBgId ?? fallbackClass.suggestedBgId).trim(),
        suggestedThemeId,
        suggestedDateline,
        newsImageUrl: suppliedNewsImageUrl ?? matchedPhotoInfo?.newsImageUrl ?? null,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; statusCode?: number; message?: string };
      const status = errorObj?.statusCode || errorObj?.status || 500;
      const msg = errorObj?.message || "Failed to generate post.";

      if (status === 403 || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")) {
        res.status(400).json({
          error: "API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets.",
        });
        return;
      }
      if (status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
        res.status(429).json({
          error:
            "Gemini API rate limit reached on the free tier. Wait 30–60 seconds or select a billing-enabled API key in Settings > Secrets.",
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: msg,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found. Run npm run build first.");
      }
    });
  }

  app.use(
    (
      err: { status?: number; statusCode?: number; type?: string; message?: string },
      req: Request,
      res: Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api/")) {
        const status = err?.statusCode || err?.status || (err?.type === "entity.too.large" ? 413 : 500);
        const message =
          err?.type === "entity.too.large"
            ? "Uploaded image is too large. Please try a smaller image."
            : err?.message || "Server request failed.";
        res.status(status).json({ error: message });
        return;
      }
      next(err);
    }
  );

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ViralNews Studio AI running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
