import { useEffect, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { formatINR } from "../types";

interface EarningsPlannerTabProps {
  pageName: string;
}

type RpmTierId = "regional" | "national" | "highRetention";

interface RpmTier {
  id: RpmTierId;
  label: string;
  subtitle: string;
  inStreamRpmInr: number; // INR per 1,000 monetizable video/reels views
  bonusPerThousandReachInr: number; // INR per 1,000 eligible feed reach/views
  sponsorPerMillionReachInr: number; // INR per brand shoutout per 1M monthly reach
}

const RPM_TIERS: RpmTier[] = [
  {
    id: "regional",
    label: "Regional Hindi News",
    subtitle: "District & state updates (Tier 2/3 RPM)",
    inStreamRpmInr: 22,
    bonusPerThousandReachInr: 4.5,
    sponsorPerMillionReachInr: 1800,
  },
  {
    id: "national",
    label: "State & National Mix",
    subtitle: "Broad Hindi belt + metro audience",
    inStreamRpmInr: 36,
    bonusPerThousandReachInr: 7.0,
    sponsorPerMillionReachInr: 2800,
  },
  {
    id: "highRetention",
    label: "Long-Form Explainer",
    subtitle: "3-min+ bulletins & policy deep-dives",
    inStreamRpmInr: 54,
    bonusPerThousandReachInr: 9.2,
    sponsorPerMillionReachInr: 3600,
  },
];

interface ChecklistItem {
  id: string;
  timeSlot: string;
  title: string;
  detail: string;
}

const DAILY_CHECKLIST: ChecklistItem[] = [
  {
    id: "morning-card",
    timeSlot: "7:30 AM IST",
    title: "Publish Morning Breaking Graphic Card",
    detail: "Weather, petrol/mandi rates, or top state headline in 3:4 high-contrast format.",
  },
  {
    id: "scheme-job-post",
    timeSlot: "11:00 AM IST",
    title: "Post Government Scheme or Jobs Update",
    detail: "High-save carousel or crisp 4-paragraph Hindi post with eligibility & deadline.",
  },
  {
    id: "midday-reel",
    timeSlot: "2:00 PM IST",
    title: "Upload 45–60s News Explainer Reel",
    detail: "Hook in first 2 seconds with bold Devanagari captions for mute auto-play viewers.",
  },
  {
    id: "comment-pin",
    timeSlot: "4:30 PM IST",
    title: "Pin Question & Reply to First 15 Comments",
    detail: "Early comment velocity signals Facebook & Instagram distribution algorithms.",
  },
  {
    id: "evening-viral",
    timeSlot: "7:30 PM IST",
    title: "Prime-Time Viral Story or Civic Poll",
    detail: "Ask readers to drop their district name and opinion to fuel organic shares.",
  },
  {
    id: "cross-channel",
    timeSlot: "9:30 PM IST",
    title: "Cross-Post Top Story to WhatsApp & Stories",
    detail: "Push the day's strongest card to WhatsApp Channel and Instagram Story link.",
  },
];

const GROWTH_PLAYBOOK = [
  {
    index: "01",
    title: "Lead With Direct Reader Impact",
    body: "Name the district, exam, or beneficiary group in the first 5 words. Local specificity consistently doubles share rates over generic headlines.",
  },
  {
    index: "02",
    title: "Design Cards for 2-Second Thumb Stops",
    body: "Keep 3:4 card headlines under 10 words, highlight the first line in broadcast gold, and put secondary context inside the sub-headline strip.",
  },
  {
    index: "03",
    title: "Protect Monetization Policy Status",
    body: "Avoid unverified rumors, graphic crime imagery, or recycled TV clips. Original commentary and custom cards keep In-Stream Ads and Performance Bonus eligible.",
  },
  {
    index: "04",
    title: "Pair Viral Cards With 3-Minute Explainers",
    body: "Use high-reach photo cards to grow page followers and Performance Bonus, then convert warm viewers into 3-minute videos for higher In-Stream RPM.",
  },
];

const CHECKLIST_STORAGE_KEY = "viralnews_daily_checklist_v1";

function formatCompactIndianNumber(value: number): string {
  if (value >= 10_000_000) {
    return `${(value / 10_000_000).toFixed(2).replace(/\.00$/, "")} Cr`;
  }
  if (value >= 100_000) {
    return `${(value / 100_000).toFixed(1).replace(/\.0$/, "")} Lakh`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}K`;
  }
  return String(value);
}

export function EarningsPlannerTab({ pageName }: EarningsPlannerTabProps) {
  const [monthlyPostViews, setMonthlyPostViews] = useState(2_500_000); // 25 Lakh
  const [monthlyVideoViews, setMonthlyVideoViews] = useState(1_200_000); // 12 Lakh
  const [monthlyPageReach, setMonthlyPageReach] = useState(3_500_000); // 35 Lakh
  const [brandDealsPerMonth, setBrandDealsPerMonth] = useState(4);
  const [rpmTierId, setRpmTierId] = useState<RpmTierId>("regional");

  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(completedIds));
    } catch {
      // Ignore storage errors
    }
  }, [completedIds]);

  const activeTier = RPM_TIERS.find((t) => t.id === rpmTierId) ?? RPM_TIERS[0];

  // Realistic Indian Facebook/Instagram creator revenue math in INR
  // ~45% of total video/reel views qualify as monetizable 1-min+ / eligible ad impressions
  const inStreamMonthlyInr = ((monthlyVideoViews * 0.45) / 1000) * activeTier.inStreamRpmInr;

  // Performance Bonus blends post views & unique page reach (weighted 60% views, 40% reach)
  const effectiveBonusReach = monthlyPostViews * 0.6 + monthlyPageReach * 0.4;
  const performanceBonusMonthlyInr =
    (effectiveBonusReach / 1000) * activeTier.bonusPerThousandReachInr;

  // Local brand promotions + affiliate links scaled smoothly with page reach
  const dealRateInr = Math.max(
    1200,
    (monthlyPageReach / 1_000_000) * activeTier.sponsorPerMillionReachInr
  );
  const affiliateBrandMonthlyInr = brandDealsPerMonth * dealRateInr;

  const totalMonthlyInr =
    inStreamMonthlyInr + performanceBonusMonthlyInr + affiliateBrandMonthlyInr;
  const totalAnnualInr = totalMonthlyInr * 12;

  const safeTotal = Math.max(1, totalMonthlyInr);
  const inStreamShare = Math.round((inStreamMonthlyInr / safeTotal) * 100);
  const bonusShare = Math.round((performanceBonusMonthlyInr / safeTotal) * 100);
  const brandShare = Math.max(0, 100 - inStreamShare - bonusShare);

  const toggleChecklistItem = (id: string) => {
    setCompletedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const completedCount = completedIds.length;
  const checklistPct = Math.round((completedCount / DAILY_CHECKLIST.length) * 100);

  return (
    <div className="space-y-6">
      {/* Top 2-Column Revenue Calculator */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Input Controls */}
        <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                Creator Earnings & Monetization Planner
              </h1>
              <p className="mt-1 text-sm text-[#94A3B8]">
                Estimate monthly INR revenue across Facebook In-Stream Ads, Performance Bonus, and
                brand deals.
              </p>
            </div>
            <span className="text-xs font-medium text-[#64748B]">
              Page · {pageName.trim() || "Bihar Samvad"}
            </span>
          </div>

          {/* RPM Audience Tier */}
          <div className="mb-6">
            <span className="mb-2 block text-xs font-semibold text-[#CBD5E1]">
              Audience & RPM Profile
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {RPM_TIERS.map((tier) => {
                const isSelected = rpmTierId === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setRpmTierId(tier.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      isSelected
                        ? "border-[#EAB308] bg-[#EAB308]/12"
                        : "border-[#242E42] bg-[#0B0F17] hover:border-[#334155]"
                    }`}
                  >
                    <div
                      className={`text-xs font-bold ${
                        isSelected ? "text-[#FACC15]" : "text-white"
                      }`}
                    >
                      {tier.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#94A3B8]">
                      {tier.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-5">
            {/* Monthly Post Views */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor="calc-post-views" className="text-sm font-semibold text-[#E2E8F0]">
                  Monthly Post & Card Views
                </label>
                <span className="font-mono-num text-sm font-bold text-[#FACC15]">
                  {formatCompactIndianNumber(monthlyPostViews)}
                </span>
              </div>
              <input
                id="calc-post-views"
                type="range"
                min={100_000}
                max={30_000_000}
                step={100_000}
                value={monthlyPostViews}
                onChange={(e) => setMonthlyPostViews(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                <span>1 Lakh</span>
                <span>1.5 Cr</span>
                <span>3 Cr</span>
              </div>
            </div>

            {/* Monthly Reels / Video Views */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor="calc-video-views" className="text-sm font-semibold text-[#E2E8F0]">
                  Monthly Reels & Video Views
                </label>
                <span className="font-mono-num text-sm font-bold text-[#FACC15]">
                  {formatCompactIndianNumber(monthlyVideoViews)}
                </span>
              </div>
              <input
                id="calc-video-views"
                type="range"
                min={50_000}
                max={20_000_000}
                step={50_000}
                value={monthlyVideoViews}
                onChange={(e) => setMonthlyVideoViews(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                <span>50K</span>
                <span>1 Cr</span>
                <span>2 Cr</span>
              </div>
            </div>

            {/* Monthly Page Reach */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor="calc-page-reach" className="text-sm font-semibold text-[#E2E8F0]">
                  Monthly Unique Page Reach
                </label>
                <span className="font-mono-num text-sm font-bold text-[#FACC15]">
                  {formatCompactIndianNumber(monthlyPageReach)}
                </span>
              </div>
              <input
                id="calc-page-reach"
                type="range"
                min={100_000}
                max={25_000_000}
                step={100_000}
                value={monthlyPageReach}
                onChange={(e) => setMonthlyPageReach(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                <span>1 Lakh</span>
                <span>1.25 Cr</span>
                <span>2.5 Cr</span>
              </div>
            </div>

            {/* Monthly Sponsored / Affiliate Campaigns */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor="calc-brand-deals" className="text-sm font-semibold text-[#E2E8F0]">
                  Sponsored Posts & Affiliate Campaigns / Month
                </label>
                <span className="font-mono-num text-sm font-bold text-white">
                  {brandDealsPerMonth} campaigns
                </span>
              </div>
              <input
                id="calc-brand-deals"
                type="range"
                min={0}
                max={15}
                step={1}
                value={brandDealsPerMonth}
                onChange={(e) => setBrandDealsPerMonth(Number(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[11px] text-[#64748B]">
                <span>0</span>
                <span>Est. {formatINR(dealRateInr)} / campaign</span>
                <span>15</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Projected INR Revenue Breakdown */}
        <section className="flex flex-col justify-between rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-5">
          <div>
            <span className="text-xs font-semibold text-[#94A3B8]">
              Estimated Monthly Creator Revenue
            </span>
            <div className="font-mono-num mt-2 text-3xl font-extrabold tracking-tight text-[#FACC15] sm:text-4xl">
              {formatINR(totalMonthlyInr)}
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Projected annual run rate:{" "}
              <span className="font-mono-num font-semibold text-white">
                {formatINR(totalAnnualInr)}
              </span>
            </p>

            {/* Proportional Breakdown Bar */}
            <div className="mt-6">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#1C2434]">
                <div
                  className="bg-[#DC2626] transition-all duration-200"
                  style={{ width: `${inStreamShare}%` }}
                  title={`In-Stream Ads: ${inStreamShare}%`}
                />
                <div
                  className="bg-[#EAB308] transition-all duration-200"
                  style={{ width: `${bonusShare}%` }}
                  title={`Performance Bonus: ${bonusShare}%`}
                />
                <div
                  className="bg-[#10B981] transition-all duration-200"
                  style={{ width: `${brandShare}%` }}
                  title={`Affiliate & Brand Deals: ${brandShare}%`}
                />
              </div>
            </div>

            {/* Stream Line Items (clean hairline dividers, no nested cards) */}
            <div className="mt-6 divide-y divide-[#1E2636]">
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" aria-hidden="true" />
                    <span>Facebook In-Stream Ads</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[#94A3B8]">
                    Video & Reels ads · ₹{activeTier.inStreamRpmInr}/1K eligible views
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-base font-bold text-white">
                    {formatINR(inStreamMonthlyInr)}
                  </div>
                  <div className="font-mono-num text-xs text-[#64748B]">{inStreamShare}%</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#EAB308]" aria-hidden="true" />
                    <span>Meta Performance Bonus</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[#94A3B8]">
                    Photo cards, text posts & comment engagement
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-base font-bold text-white">
                    {formatINR(performanceBonusMonthlyInr)}
                  </div>
                  <div className="font-mono-num text-xs text-[#64748B]">{bonusShare}%</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" aria-hidden="true" />
                    <span>Affiliate & Brand Deals</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[#94A3B8]">
                    {brandDealsPerMonth} regional promos & affiliate links
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-num text-base font-bold text-white">
                    {formatINR(affiliateBrandMonthlyInr)}
                  </div>
                  <div className="font-mono-num text-xs text-[#64748B]">{brandShare}%</div>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-5 border-t border-[#1E2636] pt-4 text-xs leading-relaxed text-[#64748B]">
            Estimates use typical Indian Hindi/Hinglish news RPM benchmarks. Actual payouts depend
            on watch duration, seasonal ad demand, and Meta Partner Monetization compliance.
          </p>
        </section>
      </div>

      {/* Bottom 2-Column Section: Daily Posting Checklist + Viral Growth Playbook */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Daily Posting Checklist */}
        <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Daily Newsroom Posting Checklist</h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                <span className="font-mono-num font-semibold text-[#FACC15]">
                  {completedCount}/{DAILY_CHECKLIST.length}
                </span>{" "}
                completed today · {checklistPct}%
              </p>
            </div>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={() => setCompletedIds([])}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#242E42] bg-[#0B0F17] px-3 py-1.5 text-xs font-semibold text-[#94A3B8] transition-colors hover:text-white whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Day</span>
              </button>
            )}
          </div>

          {/* Progress Bar */}
          <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-[#1C2434]">
            <div
              className="h-full bg-[#22C55E] transition-all duration-200"
              style={{ width: `${checklistPct}%` }}
            />
          </div>

          <ul className="divide-y divide-[#1E2636]">
            {DAILY_CHECKLIST.map((item) => {
              const checked = completedIds.includes(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => toggleChecklistItem(item.id)}
                    aria-pressed={checked}
                    className="flex min-h-[60px] w-full items-start gap-3.5 py-3.5 text-left transition-colors hover:bg-[#161D2B]/50 rounded-lg px-2 -mx-2"
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        checked
                          ? "border-[#22C55E] bg-[#22C55E] text-[#052E16]"
                          : "border-[#334155] bg-[#0B0F17]"
                      }`}
                      aria-hidden="true"
                    >
                      {checked && <Check className="h-4 w-4 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            checked ? "text-[#64748B] line-through" : "text-white"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="font-mono-num text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">
                          {item.timeSlot}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#94A3B8]">{item.detail}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Viral Growth Tips */}
        <section className="rounded-2xl border border-[#1E2636] bg-[#111620] p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-base font-bold text-white">Viral Growth Playbook</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Proven editorial habits for Hindi & Hinglish news pages
            </p>
          </div>

          <div className="divide-y divide-[#1E2636]">
            {GROWTH_PLAYBOOK.map((tip) => (
              <article key={tip.index} className="py-4 first:pt-1 last:pb-0">
                <h3 className="text-sm font-bold text-white">
                  <span className="font-mono-num mr-2 text-[#FACC15]">{tip.index}.</span>
                  {tip.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">{tip.body}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
