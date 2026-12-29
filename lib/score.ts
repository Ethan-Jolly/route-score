import type {
  MonthlyMetrics,
  MonthlyScore,
  ScoreBreakdown,
  TimeBand,
  Trend,
  RouteScoreResult,
} from "./types";

export const BAND_LABELS: Record<TimeBand, string> = {
  "am-peak": "AM Peak",
  "pm-peak": "PM Peak",
  "off-peak": "Off-Peak",
};

const hourRange = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i);

/** Departure hours (0–23) each band covers. Performance is stored per hour, so
 * every band is just a sum over its hours — one ingest serves all three.
 * There is deliberately no all-day band: the app compares commuting times,
 * and early-morning/late-evening hours would nearly double the HSP cost. */
export const BAND_HOURS: Record<TimeBand, number[]> = {
  "am-peak": hourRange(6, 9),
  "pm-peak": hourRange(16, 19),
  "off-peak": hourRange(9, 16),
};

/** Every hour some band uses (06:00–18:59) — all the ingest ever fetches. */
export const STORED_HOURS = hourRange(6, 19);

/** Both commuter peaks together — what the leaderboard ranks on. */
export const PEAK_HOURS = [...BAND_HOURS["am-peak"], ...BAND_HOURS["pm-peak"]];

/**
 * Average minutes between trains: the band's length shared out among the
 * trains that ran in it per weekday. Half of this is the typical wait for
 * someone who turns up without checking the timetable.
 */
export function gapBetweenTrains(
  trains: number,
  weekdays: number,
  bandHours: number
): number {
  if (trains <= 0) return 0;
  return round1((bandHours * 60 * Math.max(1, weekdays)) / trains);
}

/** The finer punctuality buckets, when every hour summed into a figure has
 * them (hours stored before November 2026 don't, until backfilled). */
export interface FineCounts {
  within10: number;
  within15: number;
  within60: number;
}

/**
 * Average delay switches to the finer buckets once the ingest's detail
 * backfill has covered this share of stored hours. Switching on part-way
 * would move routes by a few points one by one as they are refetched, and
 * rank half the leaderboard on one formula and half on the other. The ingest
 * checks after each run and, once reached, sets `fine_delay` = `on` in
 * app_settings; the site reads it through `fineDelayEnabled()`
 * (lib/fineDelay.ts). Callers pass `fine` to `metricsFromCounts` only then.
 */
export const FINE_DELAY_COVERAGE = 0.99;

/**
 * Percentages from raw punctuality counts. HSP gives tolerance buckets only,
 * so reliability ≈ % within 30 min and average delay is estimated from bucket
 * midpoints: with only 5 and 30, 5–30 min late ≈ 12 min and 30+ ≈ 40 min;
 * with the finer buckets, 5–10 ≈ 7.5, 10–15 ≈ 12.5, 15–30 ≈ 22, 30–60 ≈ 44
 * and 60+ (which includes cancellations) ≈ 75.
 */
export function metricsFromCounts(
  trains: number,
  within5: number,
  within30: number,
  fine?: FineCounts | null
): { onTimePct: number; reliabilityPct: number; avgDelayMins: number } {
  if (trains <= 0) return { onTimePct: 0, reliabilityPct: 0, avgDelayMins: 0 };
  const late = Math.max(0, trains - within5);
  let delayMins: number;
  if (fine) {
    const b = latenessBuckets(trains, within5, within30, fine);
    delayMins =
      b.late5to10 * 7.5 + b.late10to15 * 12.5 + b.late15to30 * 22 + b.late30to60 * 44 + b.late60 * 75;
  } else {
    delayMins = Math.max(0, within30 - within5) * 12 + Math.max(0, trains - within30) * 40;
  }
  return {
    onTimePct: round1((within5 / trains) * 100),
    reliabilityPct: round1((within30 / trains) * 100),
    avgDelayMins: late > 0 ? round1(delayMins / late) : 0,
  };
}

/** Trains in each lateness band, from cumulative "within" counts. */
export function latenessBuckets(
  trains: number,
  within5: number,
  within30: number,
  fine: FineCounts
) {
  const gap = (hi: number, lo: number) => Math.max(0, hi - lo);
  return {
    late5to10: gap(fine.within10, within5),
    late10to15: gap(fine.within15, fine.within10),
    late15to30: gap(within30, fine.within15),
    late30to60: gap(fine.within60, within30),
    late60: gap(trains, fine.within60),
  };
}

export function isTimeBand(value: string): value is TimeBand {
  return ["am-peak", "pm-peak", "off-peak"].includes(value);
}

/** Each component's share of the score. The spec's original three, with a
 * tenth taken from on-time to make room for how often trains run. */
export const SCORE_WEIGHTS = {
  onTime: 0.5,
  reliability: 0.25,
  delay: 0.15,
  frequency: 0.1,
};

/** A train every 10 minutes or better is full marks; each minute of gap
 * beyond that costs a point, so an hourly service scores 50 here. */
const FREQUENCY_FREE_MINS = 10;
const FREQUENCY_POINTS_PER_MIN = 1;

/** The composite formula: 50% on-time, 25% reliability, 15% delay severity,
 * 10% frequency. */
export function compositeScore(
  onTimePct: number,
  reliabilityPct: number,
  avgDelayMins: number,
  gapMins: number
): { score: number; breakdown: ScoreBreakdown } {
  const onTimeScore = clamp(onTimePct, 0, 100);
  const reliabilityScore = clamp(reliabilityPct, 0, 100);
  const delayScore = clamp(100 - avgDelayMins * 5, 0, 100);
  const frequencyScore = clamp(
    100 - (gapMins - FREQUENCY_FREE_MINS) * FREQUENCY_POINTS_PER_MIN,
    0,
    100
  );
  const score =
    onTimeScore * SCORE_WEIGHTS.onTime +
    reliabilityScore * SCORE_WEIGHTS.reliability +
    delayScore * SCORE_WEIGHTS.delay +
    frequencyScore * SCORE_WEIGHTS.frequency;
  return {
    score: Math.round(score),
    breakdown: {
      onTimeScore: Math.round(onTimeScore),
      reliabilityScore: Math.round(reliabilityScore),
      delayScore: Math.round(delayScore),
      frequencyScore: Math.round(frequencyScore),
    },
  };
}

export function verdictFor(score: number): string {
  if (score >= 90) return "Runs like clockwork";
  if (score >= 75) return "Mostly reliable, with the odd bad day";
  if (score >= 60) return "Expect delays a couple of times a week";
  if (score >= 40) return "Delays are a regular feature";
  return "Consider cycling";
}

export type ScoreTier = "excellent" | "good" | "fair" | "poor" | "dire";

export function tierFor(score: number): ScoreTier {
  if (score >= 90) return "excellent";
  if (score >= 75) return "good";
  if (score >= 60) return "fair";
  if (score >= 40) return "poor";
  return "dire";
}

export const TIER_COLORS: Record<ScoreTier, string> = {
  excellent: "#10b981",
  good: "#84cc16",
  fair: "#f59e0b",
  poor: "#f97316",
  dire: "#ef4444",
};

export function monthlyScores(monthly: MonthlyMetrics[]): MonthlyScore[] {
  return monthly.map((m) => ({
    month: m.month,
    score: compositeScore(m.onTimePct, m.reliabilityPct, m.avgDelayMins, m.gapMins)
      .score,
  }));
}

/**
 * Trend from the direction of the 3-month moving average: compare the latest
 * 3-month average against the one ending three months earlier.
 */
export function trendFor(scores: MonthlyScore[]): Trend {
  if (scores.length < 6) return "stable";
  const avg = (xs: MonthlyScore[]) =>
    xs.reduce((s, x) => s + x.score, 0) / xs.length;
  const recent = avg(scores.slice(-3));
  const earlier = avg(scores.slice(-6, -3));
  const delta = recent - earlier;
  if (delta > 2) return "improving";
  if (delta < -2) return "degrading";
  return "stable";
}

/** Weighted-by-train-count aggregate of monthly metrics over the whole period. */
export function aggregateMetrics(monthly: MonthlyMetrics[]): {
  onTimePct: number;
  reliabilityPct: number;
  avgDelayMins: number;
  gapMins: number;
  totalTrains: number;
} {
  const totalTrains = monthly.reduce((s, m) => s + m.totalTrains, 0);
  if (totalTrains === 0) {
    return { onTimePct: 0, reliabilityPct: 0, avgDelayMins: 0, gapMins: 0, totalTrains: 0 };
  }
  const w = (f: (m: MonthlyMetrics) => number) =>
    monthly.reduce((s, m) => s + f(m) * m.totalTrains, 0) / totalTrains;
  return {
    onTimePct: round1(w((m) => m.onTimePct)),
    reliabilityPct: round1(w((m) => m.reliabilityPct)),
    avgDelayMins: round1(w((m) => m.avgDelayMins)),
    // Train-weighting a gap gives total band time over total trains — the
    // true average gap across the months.
    gapMins: round1(w((m) => m.gapMins)),
    totalTrains,
  };
}

export function formatMonth(isoMonth: string): string {
  const [y, m] = isoMonth.split("-").map(Number);
  return new Date(y, m - 1).toLocaleString("en-GB", { month: "short" });
}

export function formatMonthLong(isoMonth: string): string {
  const [y, m] = isoMonth.split("-").map(Number);
  return new Date(y, m - 1).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

/** Minutes as "45 min", "1h" or "1h 20m". */
export function formatMins(mins: number): string {
  const m = Math.round(mins);
  if (m < 60) return `${m} min`;
  const rest = m % 60;
  return rest === 0 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h ${rest}m`;
}

/** The period a route's score covers, to follow "over" or "from". The newest
 * finished month can be missing for a few days, so 11 is still a year. */
export function periodCovered(r: Pick<RouteScoreResult, "coverage" | "history">): string {
  if (r.coverage) return `the most recent ${r.coverage.months} months`;
  if (r.history.months >= 11) return "the past 12 months";
  if (r.history.since) return `the period since ${formatMonthLong(r.history.since)}`;
  return `${r.history.months} of the past 12 months`;
}

/** The 12 complete calendar months preceding the current one, oldest first. */
export function last12Months(now = new Date()): string[] {
  const months: string[] = [];
  for (let i = 12; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    );
  }
  return months;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
