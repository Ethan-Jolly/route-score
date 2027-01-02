/**
 * Context for a route's bad months: was it everyone, the operator, or just
 * this route?
 *
 * Tested November 2026 on ~1,000 routes (see docs/feature-plan.md, Phase 3):
 * network-wide months stand out clearly (leaf-fall November, a hot August:
 * 40–50% of routes 5+ points below their own average), operator-wide months
 * too (London Overground ~20 points down for three months running), and what's
 * left really is local. Nothing here says *why* — there's no source of causes
 * we can trust — only who else was affected.
 *
 * Deviations are in on-time percentage points, each route-band-month against
 * that route-band's own average, so busy and quiet routes count the same.
 */

import { unstable_cache } from "next/cache";
import { dbConfigured, getMonthDeviations } from "./db";
import { hspConfigured, tocNamesFor } from "./hsp";
import { scoreWindow } from "./provider";
import { currentMonth } from "./periods";
import type { MonthlyMetrics, TimeBand } from "./types";

export interface MonthContext {
  /** Median route's deviation from its own average this month. */
  networkMedian: number;
  /** Share of routes 5+ points below their own average. */
  networkShareDown: number;
  /** By operator name: median deviation of its single-operator routes. */
  operators: Record<string, { median: number; routes: number }>;
}

/** period → context, per band. */
export type NetworkContext = Record<TimeBand, Record<string, MonthContext>>;

/** A route-month must have this many trains to count. */
const MIN_TRAINS = 40;
/** ...and a route this many months, so its average means something. */
const MIN_MONTHS = 8;
/** An operator needs this many of its own routes for a month to say anything. */
const MIN_OPERATOR_ROUTES = 4;

async function computeContext(): Promise<NetworkContext | null> {
  if (!hspConfigured() || !dbConfigured()) return null;
  const rows = await getMonthDeviations(scoreWindow().periods, MIN_TRAINS, MIN_MONTHS);
  const out = { "am-peak": {}, "pm-peak": {}, "off-peak": {} } as NetworkContext;
  for (const r of rows) {
    if (r.toc !== null) continue;
    out[r.band][r.period] = {
      networkMedian: round1(r.median),
      networkShareDown: Math.round((100 * r.down) / r.routes),
      operators: {},
    };
  }
  for (const r of rows) {
    if (r.toc === null || r.routes < MIN_OPERATOR_ROUTES) continue;
    const [name] = tocNamesFor([r.toc]);
    if (name) out[r.band][r.period].operators[name] = { median: round1(r.median), routes: r.routes };
  }
  return out;
}

/** Recomputed at most every six hours: it moves only as the ingest lands. */
export const getNetworkContext = unstable_cache(computeContext, ["network-context-v1"], {
  revalidate: 6 * 3600,
});

export interface MonthNote {
  month: string;
  /** This route's on-time deviation from its own average, in points. */
  delta: number;
  kind: "network" | "operator" | "local";
  text: string;
}

/** A month this far below the route's own average gets explained. */
const NOTABLE = -5;

/** Notes for a route's notably bad months, worst first. */
export function monthNotes(
  monthly: MonthlyMetrics[],
  operators: string[],
  band: TimeBand,
  ctx: NetworkContext | null
): MonthNote[] {
  if (!ctx || monthly.length < 6) return [];
  const trains = monthly.reduce((s, m) => s + m.totalTrains, 0);
  const mean = monthly.reduce((s, m) => s + m.onTimePct * m.totalTrains, 0) / trains;
  const notes: MonthNote[] = [];
  for (const m of monthly) {
    const delta = round1(m.onTimePct - mean);
    const c = ctx[band][m.month];
    if (delta > NOTABLE || !c) continue;
    const soFar = m.month === currentMonth() ? "So far this month: " : "";
    const opHit = operators
      .map((name) => ({ name, ...c.operators[name] }))
      .filter((o) => o.median !== undefined && o.median <= NOTABLE)
      .sort((a, b) => a.median - b.median)[0];
    if (c.networkShareDown >= 35 && c.networkMedian <= -2) {
      notes.push({
        month: m.month,
        delta,
        kind: "network",
        text: `${soFar}a bad month across the network, with ${c.networkShareDown}% of routes well below their usual.`,
      });
    } else if (opHit) {
      notes.push({
        month: m.month,
        delta,
        kind: "operator",
        text: `${soFar}${opHit.name} had a bad month across its routes (typically ${Math.abs(Math.round(opHit.median))} points below usual).`,
      });
    } else {
      notes.push({
        month: m.month,
        delta,
        kind: "local",
        text:
          soFar +
          (c.networkMedian >= 2
            ? "just this route, in a month most of the network did better than usual."
            : "mostly this route: the rest of the network was close to normal."),
      });
    }
  }
  return notes.sort((a, b) => a.delta - b.delta).slice(0, 4);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}
