/**
 * Which months routes can fairly be compared on.
 *
 * On 11 December 2026 HSP began returning nothing for months before June 2026,
 * and the detail backfill stored that as "no trains" over what was there. So
 * about a third of routes, mostly busy ones, only have data from June, when
 * the network ran later than in the spring. Ranking a route on June onwards
 * against another on a full year would punish it for the season. Anything that
 * ranks routes uses only the months nearly all of them have.
 */

import { cachedRead } from "./cachedRead";
import { dbConfigured, ensureSchema, getRouteCountsByPeriod } from "./db";
import { hspConfigured } from "./hsp";
import { currentMonth } from "./periods";
import { scoreWindow } from "./provider";
import { PEAK_HOURS, formatMonthLong } from "./score";

/** Share of routes a month needs, against the best-covered month. */
const MIN_SHARE = 0.97;

/** The months with nearly every route in them, oldest first. */
export function wellCovered(counts: { period: string; routes: number }[]): string[] {
  const most = Math.max(0, ...counts.map((c) => c.routes));
  return counts
    .filter((c) => c.routes > 0 && c.routes >= most * MIN_SHARE)
    .map((c) => c.period)
    .sort();
}

const readComparable = cachedRead("comparable-months-v1", async (periods: string[]) => {
  await ensureSchema();
  return wellCovered(await getRouteCountsByPeriod(periods, PEAK_HOURS));
});

export interface ComparableMonths {
  /** Every month to count, including the one in progress once it's covered. */
  all: string[];
  /** The finished ones: a route must have all of these to be ranked. */
  closed: string[];
}

export async function comparableMonths(): Promise<ComparableMonths> {
  if (!hspConfigured() || !dbConfigured()) return { all: [], closed: [] };
  const all = await readComparable(scoreWindow().periods);
  const current = currentMonth();
  return { all, closed: all.filter((p) => p !== current) };
}

/** "June to December 2026", or "December 2025 to November 2026". */
export function monthSpan(months: string[]): string | null {
  if (months.length === 0) return null;
  const first = months[0];
  const last = months[months.length - 1];
  if (first === last) return formatMonthLong(first);
  const start = formatMonthLong(first);
  return `${first.slice(0, 4) === last.slice(0, 4) ? start.split(" ")[0] : start} to ${formatMonthLong(last)}`;
}
