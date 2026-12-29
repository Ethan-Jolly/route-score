/**
 * The monthly report: how the network did in one complete month.
 *
 * Built on exactly the same footing as the leaderboard and operator cards —
 * both commuter peaks (PEAK_HOURS), the same formula, the same bar of at
 * least two peak trains a weekday — but scored on a single month, so each
 * month gets its own page with its own best, worst and biggest movers. That
 * gives press and commuters something new to link to every month.
 *
 * A route only counts in a month when every peak hour is stored right up to
 * the month's last day, so a report never mixes in a half-fetched month.
 */

import { unstable_cache } from "next/cache";
import { neon } from "@neondatabase/serverless";
import { PEAK_HOURS, verdictFor } from "./score";
import { dbConfigured } from "./db";
import { hspConfigured, TOC_NAMES } from "./hsp";
import { fineDelayEnabled } from "./fineDelay";
import { currentMonth, monthEnd, weekdaysBetween } from "./periods";
import { stationByCrs } from "./stations";
import { isLondonRoute } from "./routes";
import {
  MIN_ROUTES,
  MIN_TRAINS_PER_WEEKDAY,
  operatorSlug,
  pooled,
  pooledOperator,
  type RouteData,
  type RouteMonth,
} from "./operators";
import type { Station } from "./types";

/** A month needs this many qualifying routes to get a report at all. */
const MIN_REPORT_ROUTES = 200;
/** Movers need a steadier service than the bar, so one odd week can't top it. */
const MIN_MOVER_TRAINS_PER_WEEKDAY = 4;
const LIST_SIZE = 10;
const MOVERS_SIZE = 5;

export interface ReportRoute {
  from: Station;
  to: Station;
  score: number;
  onTimePct: number;
  trainsPerDay: number;
  london: boolean;
  /** Change since the previous month, when the route qualified in both. */
  change: number | null;
}

export interface ReportOperator {
  name: string;
  slug: string;
  score: number;
  onTimePct: number;
  routes: number;
  change: number | null;
}

export interface NetworkFigures {
  onTimePct: number;
  reliabilityPct: number;
  score: number;
}

/** This month against an earlier one, on the routes that have both: the two
 * months' full lists can differ by hundreds of routes. */
export interface Comparison {
  month: string;
  routes: number;
  then: NetworkFigures;
  now: NetworkFigures;
}

export interface MonthReport {
  month: string;
  routesScored: number;
  network: NetworkFigures;
  previous: Comparison | null;
  yearAgo: Comparison | null;
  best: ReportRoute[];
  worst: ReportRoute[];
  improved: ReportRoute[];
  declined: ReportRoute[];
  operators: ReportOperator[];
  verdict: string;
}

/** "2026-11" → "2026-10". */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function yearBefore(month: string): string {
  const [y, m] = month.split("-");
  return `${Number(y) - 1}-${m}`;
}

export function isMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The newest month that can have a final report: last month, once HSP's
 * ~1-day lag and the ingest's refresh have had two days to settle it. */
function newestReportableMonth(now = new Date()): string {
  const last = previousMonth(currentMonth(now));
  return now.getDate() >= 3 ? last : previousMonth(last);
}

// ---- data ----------------------------------------------------------------------

/** Every route's peak figures for the given months, with its primary
 * operator over those months. Only complete route-months are kept. */
async function loadMonths(months: string[]): Promise<RouteData[]> {
  const sql = neon(process.env.DATABASE_URL!);
  const useFine = await fineDelayEnabled();
  const rows = (await sql`
    SELECT from_crs || '>' || to_crs AS route, period,
           SUM(trains)::int AS trains, SUM(within5)::int AS within5,
           SUM(within30)::int AS within30, MIN(through_date) AS through,
           COUNT(within15)::int AS detailed, SUM(within10)::int AS within10,
           SUM(within15)::int AS within15, SUM(within60)::int AS within60,
           STRING_AGG(toc_codes, ',') AS tocs
    FROM hourly_metrics
    WHERE period = ANY(${months}) AND hour = ANY(${PEAK_HOURS})
    GROUP BY 1, 2
    HAVING COUNT(*) = ${PEAK_HOURS.length}
  `) as {
    route: string;
    period: string;
    trains: number;
    within5: number;
    within30: number;
    through: string;
    detailed: number;
    within10: number | null;
    within15: number | null;
    within60: number | null;
    tocs: string | null;
  }[];

  const byRoute = new Map<string, { months: RouteMonth[]; tocs: Map<string, number> }>();
  for (const r of rows) {
    // Only months stored through their last day: a report is about whole months.
    if (r.trains <= 0 || r.through < monthEnd(r.period)) continue;
    const weekdays = weekdaysBetween(`${r.period}-01`, r.through);
    if (r.trains / Math.max(1, weekdays) < MIN_TRAINS_PER_WEEKDAY) continue;
    const entry = byRoute.get(r.route) ?? { months: [], tocs: new Map<string, number>() };
    entry.months.push({
      route: r.route,
      period: r.period,
      trains: r.trains,
      within5: r.within5,
      within30: r.within30,
      weekdays,
      fine:
        useFine && r.detailed === PEAK_HOURS.length
          ? { within10: r.within10 ?? 0, within15: r.within15 ?? 0, within60: r.within60 ?? 0 }
          : null,
    });
    for (const code of (r.tocs ?? "").split(",").filter(Boolean)) {
      entry.tocs.set(code, (entry.tocs.get(code) ?? 0) + 1);
    }
    byRoute.set(r.route, entry);
  }

  const out: RouteData[] = [];
  for (const [route, { months: ms, tocs }] of byRoute) {
    const ranked = [...tocs.entries()].sort((a, b) => b[1] - a[1]);
    out.push({
      route,
      primary: ranked[0]?.[0] ?? "",
      shared: ranked.length > 1,
      months: ms,
    });
  }
  return out;
}

/** Months with enough complete routes for a report, newest first. */
async function computeAvailableMonths(): Promise<string[]> {
  if (!hspConfigured() || !dbConfigured()) return [];
  const sql = neon(process.env.DATABASE_URL!);
  const newest = newestReportableMonth();
  const rows = (await sql`
    SELECT period, COUNT(*)::int AS routes
    FROM (
      SELECT from_crs, to_crs, period
      FROM hourly_metrics
      WHERE hour = ANY(${PEAK_HOURS}) AND period <= ${newest}
      GROUP BY 1, 2, 3
      HAVING COUNT(*) = ${PEAK_HOURS.length} AND SUM(trains) > 0
    ) m
    GROUP BY period
  `) as { period: string; routes: number }[];
  return rows
    .filter((r) => r.routes >= MIN_REPORT_ROUTES)
    .map((r) => r.period)
    .sort()
    .reverse();
}

// ---- assembly ------------------------------------------------------------------

function networkFigures(routes: RouteData[], month: string): NetworkFigures | null {
  const ms = routes.flatMap((r) => r.months.filter((m) => m.period === month));
  if (ms.length < MIN_REPORT_ROUTES) return null;
  const p = pooled(ms);
  return {
    onTimePct: p.onTimePct,
    reliabilityPct: p.reliabilityPct,
    score: Math.round(
      // The network has no single "frequency", so its score averages the
      // routes' scores weighted by trains rather than pooling the gap.
      ms.reduce((s, m) => s + pooled([m]).score * m.trains, 0) /
        ms.reduce((s, m) => s + m.trains, 0)
    ),
  };
}

function compareMonths(routes: RouteData[], month: string, earlier: string): Comparison | null {
  const both = inBoth(routes, month, earlier);
  const now = networkFigures(both, month);
  const then = networkFigures(both, earlier);
  return now && then ? { month: earlier, routes: both.length, then, now } : null;
}

const inBoth = (routes: RouteData[], a: string, b: string) =>
  routes.filter((r) => [a, b].every((p) => r.months.some((m) => m.period === p)));

function scoreRoutes(routes: RouteData[], month: string, prev: string): ReportRoute[] {
  const out: ReportRoute[] = [];
  for (const r of routes) {
    const cur = r.months.find((m) => m.period === month);
    if (!cur) continue;
    const [fromCrs, toCrs] = r.route.split(">");
    const from = stationByCrs(fromCrs);
    const to = stationByCrs(toCrs);
    if (!from || !to) continue;
    const p = pooled([cur]);
    const before = r.months.find((m) => m.period === prev);
    out.push({
      from,
      to,
      score: p.score,
      onTimePct: p.onTimePct,
      trainsPerDay: Math.round(cur.trains / Math.max(1, cur.weekdays)),
      london: isLondonRoute(fromCrs, toCrs),
      change: before ? p.score - pooled([before]).score : null,
    });
  }
  return out;
}

function scoreOperators(routes: RouteData[], month: string, prev: string): ReportOperator[] {
  const byOp = new Map<string, RouteData[]>();
  for (const r of routes) {
    if (!TOC_NAMES[r.primary]) continue;
    byOp.set(r.primary, [...(byOp.get(r.primary) ?? []), r]);
  }
  const out: ReportOperator[] = [];
  for (const [code, list] of byOp) {
    const only = (period: string, from = list) =>
      from
        .map((r) => ({ ...r, months: r.months.filter((m) => m.period === period) }))
        .filter((r) => r.months.length > 0);
    const cur = only(month);
    if (cur.length < MIN_ROUTES) continue;
    const p = pooledOperator(cur);
    const both = inBoth(list, month, prev);
    const name = TOC_NAMES[code];
    out.push({
      name,
      slug: operatorSlug(name),
      score: p.score,
      onTimePct: p.onTimePct,
      routes: cur.length,
      change:
        both.length >= MIN_ROUTES
          ? pooledOperator(only(month, both)).score - pooledOperator(only(prev, both)).score
          : null,
    });
  }
  return out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

async function computeReport(month: string): Promise<MonthReport | null> {
  if (!hspConfigured() || !dbConfigured() || !isMonth(month)) return null;
  if (month > newestReportableMonth()) return null;
  const prev = previousMonth(month);
  const lastYear = yearBefore(month);
  const routes = await loadMonths([month, prev, lastYear]);

  const network = networkFigures(routes, month);
  if (!network) return null;

  const scored = scoreRoutes(routes, month, prev);
  const byScore = [...scored].sort((a, b) => b.score - a.score || b.onTimePct - a.onTimePct);
  const movers = scored.filter(
    (r) => r.change !== null && r.trainsPerDay >= MIN_MOVER_TRAINS_PER_WEEKDAY
  );
  const byChange = [...movers].sort((a, b) => b.change! - a.change!);

  return {
    month,
    routesScored: scored.length,
    network,
    previous: compareMonths(routes, month, prev),
    yearAgo: compareMonths(routes, month, lastYear),
    best: byScore.slice(0, LIST_SIZE),
    worst: byScore.slice(-LIST_SIZE).reverse(),
    improved: byChange.filter((r) => r.change! > 0).slice(0, MOVERS_SIZE),
    declined: byChange
      .filter((r) => r.change! < 0)
      .slice(-MOVERS_SIZE)
      .reverse(),
    operators: scoreOperators(routes, month, prev),
    verdict: verdictFor(network.score),
  };
}

// A closed month's data no longer changes, so a long cache is safe; the
// six hours only matter for the newest month while its last days settle.
export const getAvailableReportMonths = unstable_cache(
  computeAvailableMonths,
  ["report-months-v1"],
  { revalidate: 6 * 3600 }
);

export const getMonthReport = unstable_cache(computeReport, ["month-report-v2"], {
  revalidate: 6 * 3600,
});
