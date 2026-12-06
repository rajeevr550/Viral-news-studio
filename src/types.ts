export type StudioTab = "generator" | "designer" | "earnings" | "admin";

export interface StudioGlobalConfig {
  pageName: string;
  showWatermark: boolean;
  defaultRegion: LiveNewsRegion;
  defaultLanguage: OutputLanguage;
  defaultThemeId: ThemePresetId;
  defaultCardLayout: CardLayoutMode;
  autoPostEnabled: boolean;
  autoPostIntervalMinutes: number;
  liveFeedAutoRefresh: boolean;
}

export interface AdminFacebookSummary {
  configured: boolean;
  source: "admin" | "secrets" | "none";
  pageId: string;
  tokenPreview: string;
  connectedPageName: string | null;
  connectedPageUsername: string | null;
  connectedPageFollowers: number | null;
  connectedPagePicture: string | null;
  lastVerifiedAt: string | null;
}

export interface DiscoveredFacebookPage {
  id: string;
  name: string;
  category: string | null;
  followersCount: number | null;
  pictureUrl: string | null;
}

export interface FacebookRecentPost {
  id: string;
  message: string;
  createdTime: string;
  permalinkUrl: string | null;
  imageUrl: string | null;
}

export type NewsCategory =
  | "Breaking News"
  | "Politics"
  | "Crime/Alert"
  | "Government Scheme"
  | "Viral/Trending";

export type OutputLanguage = "hindi" | "hinglish";

export type CardBadge = "BREAKING NEWS" | "बड़ी खबर" | "हाई अलर्ट" | "वायरल";

export type ThemePresetId = "crimson" | "royal" | "gold" | "emerald";

export type PresetBackgroundId = "flood" | "police" | "politics" | "education" | "studio";

export type LiveNewsRegion =
  | "Bihar"
  | "India"
  | "Uttar Pradesh"
  | "Jharkhand"
  | "Delhi NCR"
  | "Jobs & Schemes";

export const LIVE_NEWS_REGIONS: LiveNewsRegion[] = [
  "Bihar",
  "India",
  "Uttar Pradesh",
  "Jharkhand",
  "Delhi NCR",
  "Jobs & Schemes",
];

export interface LiveNewsItem {
  id: string;
  headline: string;
  summary: string;
  category: NewsCategory;
  sourceName: string;
  publishedHint: string;
  suggestedBadge: CardBadge;
  suggestedBgId: PresetBackgroundId;
  suggestedThemeId?: ThemePresetId;
  suggestedDateline?: string;
  newsImageUrl?: string | null;
  sourceUrl?: string;
}

export interface LiveNewsSource {
  title: string;
  uri: string;
}

export interface GeneratedPostResult {
  headline: string;
  paragraphs: string[];
  engagementQuestion: string;
  hashtags: string[];
  cardHeadline: string;
  cardSubheadline: string;
  suggestedBadge: CardBadge;
  suggestedBgId: PresetBackgroundId;
  suggestedThemeId?: ThemePresetId;
  suggestedDateline?: string;
  newsImageUrl?: string | null;
}

export type CardLayoutMode = "split" | "overlay";

export interface CardDesignState {
  headline: string;
  subheadline: string;
  badge: CardBadge;
  themeId: ThemePresetId;
  cardLayout: CardLayoutMode;
  backgroundType: "news" | "preset" | "upload";
  newsImageUrl: string | null;
  presetBgId: PresetBackgroundId;
  uploadedImageUrl: string | null;
  socialHandle: string;
  dateline: string;
  headlineSize: number;
  highlightColor: "gold" | "white";
  scrimStrength: number;
}

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  primary: string;
  secondary: string;
  badgeBg: string;
  badgeText: string;
  accentLine: string;
  stripBg: string;
  glow: string;
}

export interface PresetBackground {
  id: PresetBackgroundId;
  label: string;
  hindiLabel: string;
  imageUrl: string;
  fallbackGradient: [string, string, string];
}

export const NEWS_CATEGORIES: NewsCategory[] = [
  "Breaking News",
  "Politics",
  "Crime/Alert",
  "Government Scheme",
  "Viral/Trending",
];

export const CARD_BADGES: CardBadge[] = [
  "BREAKING NEWS",
  "बड़ी खबर",
  "हाई अलर्ट",
  "वायरल",
];

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "crimson",
    label: "Crimson Red",
    primary: "#DC2626",
    secondary: "#991B1B",
    badgeBg: "#DC2626",
    badgeText: "#FFFFFF",
    accentLine: "#FACC15",
    stripBg: "rgba(185, 28, 28, 0.92)",
    glow: "rgba(220, 38, 38, 0.28)",
  },
  {
    id: "royal",
    label: "Royal Blue",
    primary: "#1D4ED8",
    secondary: "#1E3A8A",
    badgeBg: "#2563EB",
    badgeText: "#FFFFFF",
    accentLine: "#FACC15",
    stripBg: "rgba(29, 78, 216, 0.92)",
    glow: "rgba(37, 99, 235, 0.28)",
  },
  {
    id: "gold",
    label: "Dark Gold",
    primary: "#CA8A04",
    secondary: "#854D0E",
    badgeBg: "#EAB308",
    badgeText: "#090C11",
    accentLine: "#FEF08A",
    stripBg: "rgba(161, 98, 7, 0.92)",
    glow: "rgba(234, 179, 8, 0.26)",
  },
  {
    id: "emerald",
    label: "Emerald",
    primary: "#059669",
    secondary: "#065F46",
    badgeBg: "#10B981",
    badgeText: "#06221A",
    accentLine: "#FDE047",
    stripBg: "rgba(5, 150, 105, 0.92)",
    glow: "rgba(16, 185, 129, 0.25)",
  },
];

export const PRESET_BACKGROUNDS: PresetBackground[] = [
  {
    id: "studio",
    label: "Breaking Studio",
    hindiLabel: "स्टूडियो",
    imageUrl: "/src/assets/images/preset_breaking_studio_1796590704607.jpg",
    fallbackGradient: ["#180A0D", "#2B1018", "#090C11"],
  },
  {
    id: "flood",
    label: "Flood / Weather",
    hindiLabel: "मौसम / बाढ़",
    imageUrl: "/src/assets/images/preset_flood_weather_1796590701335.jpg",
    fallbackGradient: ["#0B1622", "#172A3E", "#090C11"],
  },
  {
    id: "police",
    label: "Police / Alert",
    hindiLabel: "पुलिस / अलर्ट",
    imageUrl: "/src/assets/images/preset_police_alert_1796590701653.jpg",
    fallbackGradient: ["#1A0D18", "#0F172A", "#090C11"],
  },
  {
    id: "politics",
    label: "Politics / Assembly",
    hindiLabel: "राजनीति / सदन",
    imageUrl: "/src/assets/images/preset_politics_assembly_1796590703108.jpg",
    fallbackGradient: ["#24180B", "#1C1410", "#090C11"],
  },
  {
    id: "education",
    label: "Education / Jobs",
    hindiLabel: "शिक्षा / भर्ती",
    imageUrl: "/src/assets/images/preset_education_jobs_1796590704954.jpg",
    fallbackGradient: ["#1C150F", "#121C1A", "#090C11"],
  },
];

export const SAMPLE_TOPICS: Array<{
  label: string;
  category: NewsCategory;
  topic: string;
}> = [
  {
    label: "Heavy Rain Alert",
    category: "Breaking News",
    topic:
      "बिहार के 14 जिलों में अगले 48 घंटे के लिए मौसम विभाग ने भारी बारिश और वज्रपात का ऑरेंज अलर्ट जारी किया है। पटना, मुजफ्फरपुर, दरभंगा और भागलपुर में निचले इलाकों के लोगों को सतर्क रहने की सलाह दी गई है।",
  },
  {
    label: "Youth Jobs Drive",
    category: "Government Scheme",
    topic:
      "राज्य सरकार ने स्नातक पास युवाओं के लिए 45,000 नए पदों पर सीधी भर्ती और फ्री ऑनलाइन स्किल ट्रेनिंग योजना की घोषणा की है। आवेदन अगले महीने के पहले सप्ताह से पोर्टल पर शुरू होंगे।",
  },
  {
    label: "Highway Traffic Drive",
    category: "Crime/Alert",
    topic:
      "NH-31 और शहर के प्रमुख चौराहों पर आज रात से विशेष चेकिंग अभियान चलेगा। बिना हेलमेट, ट्रिपल राइडिंग और ओवरस्पीडिंग पर ऑटोमैटिक ई-चालान काटा जाएगा।",
  },
  {
    label: "Assembly Session Debate",
    category: "Politics",
    topic:
      "विधानसभा के मानसून सत्र में किसानों की बिजली सब्सिडी और फसल मुआवजे को लेकर बड़ा फैसला होने की संभावना, विपक्ष ने भी महंगाई के मुद्दे पर विशेष चर्चा की मांग रखी।",
  },
];

export function formatPageHandle(pageName: string): string {
  const cleaned = pageName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return `@${cleaned || "biharsamvad"}`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}
