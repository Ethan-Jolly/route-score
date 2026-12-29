// Route Score ingest: pulls route performance from HSP straight into Postgres.
//
// This is the only thing that fills and refreshes the data the site reads. It
// runs outside the web app (GitHub Actions on a schedule, or locally) because
// a single HSP call can take up to two minutes — far too long for a serverless
// request. It is resumable and safe to stop at any time: every chunk is written
// as it lands, and each run re-plans from what's actually stored.
//
// Usage:
//   npm run ingest                       # 50-minute run using .env.local
//   npm run ingest -- --minutes=600      # long local run for the first fill
//   npm run ingest -- --routes=KGX-EDB,WAT-WOK   # just these curated routes
//   npm run ingest -- --dry-run          # print the plan, fetch nothing
//
// Needs HSP_EMAIL, HSP_PASSWORD and DATABASE_URL. HSP_CONCURRENCY (default 2)
// sets how many HSP calls run at once; the account allows ~4 in total, shared
// with the live site.
//
// Work order each run (stalest/newest first within each):
//   1. Looked-up routes, requested bands — whatever visitors have asked for,
//      kept current to yesterday.
//   2. Looked-up routes, the other bands — so switching band is instant too.
//      These hours are refreshed weekly rather than daily.
//   3. Refresh — leaderboard routes' month-to-date and just-ended months.
//   4. Fill — curated routes still missing months (newest six months first,
//      so a route reaches the leaderboard sooner, then the older six).
//   5. Coverage — one route per station the curated list doesn't reach
//      (lib/data/coverage-routes.json, from the timetable), so every station
//      has a score: filled newest six months first, kept fresh, then the
//      older six. Quiet routes, so cheap: about one HSP call per month.
//   6. Detail backfill — hours stored before the finer punctuality buckets
//      (1/10/15/60 min) and per-service rows were collected, fetched again so
//      they have them (and a journey time). Newest month first. Only ever
//      uses time the steps above didn't need.
// While there is still curated filling to do, steps 2 and 3 are each capped
// at a share of the run so they can't starve it.

import { appendFileSync, readFileSync } from "node:fs";
import { CURATED_ROUTES } from "../lib/routes.ts";
import { BAND_HOURS, FINE_DELAY_COVERAGE, STORED_HOURS, last12Months } from "../lib/score.ts";
import { currentMonth, periodRange, yesterday, type PeriodRange } from "../lib/periods.ts";
import { fetchHspHours, hspConfigured } from "../lib/hsp.ts";
import {
  dbConfigured,
  ensureSchema,
  getCoverage,
  getHourRows,
  getPopularRoutes,
  getDetailCoverage,
  getServiceHint,
  getSetting,
  setSetting,
  getUndetailedHours,
  pruneDayMetrics,
  upsertHourRows,
} from "../lib/db.ts";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);
const MINUTES = Number(args.minutes ?? 50);
const DRY_RUN = args["dry-run"] === "true";
const ONLY = args.routes
  ? new Set(String(args.routes).toUpperCase().split(",").map((r) => r.replace("-", ">")))
  : null;
const CONCURRENCY = Number(process.env.HSP_CONCURRENCY) || 2;
/** Routes need this many complete months to appear on the leaderboard. */
const LEADERBOARD_MONTHS = 6;
/** Give up when this many tasks in a row fail: HSP is down or throttling us. */
const MAX_CONSECUTIVE_FAILURES = 6;
/** Only the hours some band uses (06:00–18:59) are ever fetched. */
const ALL_HOURS = STORED_HOURS;

if (!hspConfigured() || !dbConfigured()) {
  console.error("HSP_EMAIL, HSP_PASSWORD and DATABASE_URL must all be set.");
  process.exit(1);
}

interface Task {
  from: string;
  to: string;
  period: string;
  /** Hours to fetch; null = whatever isn't stored yet (resolved when run). */
  hours: number[] | null;
  /** Distinguishes two tasks for the same route-month (different hours). */
  tag?: string;
  /** Station-coverage route: no day-level counts ("latest day" is for routes
   * people follow, and a row per hour and day for every station adds up). */
  coverage?: boolean;
}

const startedAt = Date.now();
const endAt = startedAt + MINUTES * 60_000;
const closed = last12Months();
const current = currentMonth();
const periods = periodRange(current) ? [...closed, current] : closed;
const newestFirst = [...closed].reverse();
const routeKey = (from: string, to: string) => `${from}>${to}`;

await ensureSchema();
const coverage = await getCoverage(periods, ALL_HOURS);
/** One route per station outside the curated list, picked from the
 * timetable by scripts/build-coverage-routes.ts. Skipped with --routes. */
const coverageRoutes: { from: string; to: string }[] = ONLY
  ? []
  : (
      JSON.parse(
        readFileSync(new URL("../lib/data/coverage-routes.json", import.meta.url), "utf8")
      ) as { routes: { from: string; to: string }[] }
    ).routes;
const curated = ONLY
  ? CURATED_ROUTES.filter((r) => ONLY.has(routeKey(r.from, r.to)))
  : CURATED_ROUTES;

// ---- Plan ------------------------------------------------------------------

/** Whether a stored, non-final snapshot needs fetching again: the month has
 * moved on since, or it has ended. A month last fetched on the 1st already
 * runs to its last day but isn't final — HSP is about a day behind, so that
 * day may be incomplete — and without the second test it would stay that way. */
const behind = (through: string, range: PeriodRange) => range.final || through < range.to;

/** How far behind the other bands' hours of a looked-up route may fall before
 * they are refreshed (the requested bands are refreshed daily). */
const REST_REFRESH_DAYS = 7;

/** 1 + 2. Looked-up routes: missing or out-of-date hours. `band` is the hours
 * of the bands people asked for; `rest` is the hours of the other bands. */
async function planLookups(): Promise<{ band: Task[]; rest: Task[] }> {
  if (ONLY) return { band: [], rest: [] };
  const restCutoff = yesterday(new Date(Date.now() - REST_REFRESH_DAYS * 86_400_000));

  // A route may have been looked up in several bands; merge their hours.
  const routes = new Map<string, Set<number>>();
  for (const r of await getPopularRoutes(50)) {
    const key = `${r.from}|${r.to}`;
    if (!routes.has(key)) routes.set(key, new Set());
    for (const h of BAND_HOURS[r.band] ?? []) routes.get(key)!.add(h);
  }

  const band: Task[] = [];
  const rest: Task[] = [];
  for (const [key, bandHours] of routes) {
    const [from, to] = key.split("|");
    const stored = new Map<string, { final: boolean; through: string }>();
    for (const row of await getHourRows(from, to, periods)) {
      stored.set(`${row.period}|${row.hour}`, { final: row.final, through: row.throughDate });
    }
    for (const period of periods) {
      const range = periodRange(period);
      if (!range) continue;
      const wantBand: number[] = [];
      const wantRest: number[] = [];
      for (const hour of ALL_HOURS) {
        const have = stored.get(`${period}|${hour}`);
        if (have?.final) continue;
        if (bandHours.has(hour)) {
          if (!have || behind(have.through, range)) wantBand.push(hour);
        } else if (!have || range.final || (have.through < range.to && have.through < restCutoff)) {
          wantRest.push(hour);
        }
      }
      if (wantBand.length) band.push({ from, to, period, hours: wantBand, tag: "band" });
      if (wantRest.length) rest.push({ from, to, period, hours: wantRest, tag: "rest" });
    }
  }
  const newest = (a: Task, b: Task) => b.period.localeCompare(a.period);
  return { band: band.sort(newest), rest: rest.sort(newest) };
}

/** 2. Refresh: leaderboard routes whose stored months are snapshots that have
 * since moved on (month-to-date, or a month that has now ended). */
function planRefresh(routes: { from: string; to: string }[]): Task[] {
  const stale: (Task & { through: string })[] = [];
  for (const r of routes) {
    const cov = coverage.get(routeKey(r.from, r.to));
    if (!cov) continue;
    const complete = closed.filter((p) => cov.get(p)?.hours === ALL_HOURS.length);
    if (complete.length < LEADERBOARD_MONTHS) continue;
    for (const period of periods) {
      const range = periodRange(period);
      const c = cov.get(period);
      if (!range) continue;
      if (period === current && !c) {
        stale.push({ from: r.from, to: r.to, period, hours: ALL_HOURS, through: "" });
      } else if (
        c &&
        c.hours === ALL_HOURS.length &&
        c.finalHours < c.hours &&
        behind(c.through, range)
      ) {
        stale.push({ from: r.from, to: r.to, period, hours: ALL_HOURS, through: c.through });
      }
    }
  }
  return stale.sort((a, b) => a.through.localeCompare(b.through));
}

/** 3. Fill: curated routes still missing hours in the given months. */
function planFill(routes: { from: string; to: string }[], months: string[]): Task[] {
  const tasks: Task[] = [];
  for (const r of routes) {
    const cov = coverage.get(routeKey(r.from, r.to));
    for (const period of months) {
      const stored = cov?.get(period)?.hours ?? 0;
      if (stored >= ALL_HOURS.length) continue;
      tasks.push({ from: r.from, to: r.to, period, hours: stored === 0 ? ALL_HOURS : null });
    }
  }
  return tasks;
}

/** 5. Detail backfill: hours stored before the finer buckets and per-service
 * rows existed, newest month first. Fetching any hour now stores everything,
 * so this also covers hours that predate journey times. */
async function planBackfill(): Promise<Task[]> {
  if (ONLY) return [];
  return (await getUndetailedHours(periods)).map((r) => ({ ...r, tag: "detail" }));
}

const lookups = await planLookups();
const refresh = planRefresh(curated);
const fillRecent = planFill(curated, newestFirst.slice(0, LEADERBOARD_MONTHS));
const fillOlder = planFill(curated, newestFirst.slice(LEADERBOARD_MONTHS));
const asCoverage = (tasks: Task[]) => tasks.map((t) => ({ ...t, coverage: true, tag: `${t.tag ?? ""}cov` }));
const coverageRecent = asCoverage(planFill(coverageRoutes, newestFirst.slice(0, LEADERBOARD_MONTHS)));
const coverageRefresh = asCoverage(planRefresh(coverageRoutes));
const coverageOlder = asCoverage(planFill(coverageRoutes, newestFirst.slice(LEADERBOARD_MONTHS)));
const backfill = await planBackfill();

console.log(
  `Ingest: ${curated.length} curated routes, window ${periods[0]}..${periods.at(-1)}, ` +
    `budget ${MINUTES} min, ${CONCURRENCY} concurrent HSP calls`
);
console.log(
  `Plan: ${lookups.band.length} looked-up (requested bands), ` +
    `${lookups.rest.length} looked-up (other bands), ${refresh.length} refresh, ` +
    `${fillRecent.length} fill (recent 6 months), ${fillOlder.length} fill (older 6 months), ` +
    `${coverageRecent.length + coverageRefresh.length + coverageOlder.length} coverage ` +
    `(${coverageRoutes.length} station routes), ${backfill.length} detail backfill route-months`
);
if (DRY_RUN) process.exit(0);

/** "Latest day" looks back 60 days (lib/pulse.ts); older spans are dropped. */
const DAY_METRICS_KEEP_DAYS = 60;
const pruned = await pruneDayMetrics(DAY_METRICS_KEEP_DAYS);
if (pruned) console.log(`Dropped ${pruned} day spans older than ${DAY_METRICS_KEEP_DAYS} days.`);

// ---- Run -------------------------------------------------------------------

const stats = { tasks: 0, completed: 0, failed: 0, hours: 0, trains: 0, blank: 0 };
const done = new Set<string>();
let consecutiveFailures = 0;
let aborted = false;

async function runTask(t: Task): Promise<void> {
  const key = `${t.from}|${t.to}|${t.period}|${t.tag ?? ""}`;
  if (done.has(key)) return;
  done.add(key);
  const range = periodRange(t.period);
  if (!range) return;

  stats.tasks++;
  const began = Date.now();
  let landed = 0;
  try {
    let hours = t.hours;
    if (!hours) {
      const have = new Set(
        (await getHourRows(t.from, t.to, [t.period])).map((r) => r.hour)
      );
      hours = ALL_HOURS.filter((h) => !have.has(h));
      if (hours.length === 0) return;
    }
    const hint = await getServiceHint(t.from, t.to);
    const res = await fetchHspHours(t.from, t.to, range, hours, {
      hint,
      deadline: endAt,
      onChunk: async (rows) => {
        await upsertHourRows(t.from, t.to, t.period, rows, range.to, range.final, {
          dayMetrics: !t.coverage,
        });
        landed += rows.length;
        stats.hours += rows.length;
        stats.trains += rows.reduce((s, r) => s + r.trains, 0);
      },
    });
    if (res.complete) stats.completed++;
    // Hours that have trains in other months but none at all in this one.
    if (hours.some((h) => (hint.get(h) ?? 0) > 0) && res.rows.every((r) => r.trains === 0)) {
      stats.blank++;
    }
    consecutiveFailures = 0;
    console.log(
      `  ${t.from}-${t.to} ${t.period}: ${landed}/${hours.length} hours in ` +
        `${Math.round((Date.now() - began) / 1000)}s${res.complete ? "" : " (out of time)"}`
    );
    if (res.skipped.length) {
      console.log(
        `::warning::${t.from}-${t.to} ${t.period}: HSP errors on ${res.skipped.join(", ")} — ` +
          `stored those hours without them.`
      );
    }
  } catch (e) {
    stats.failed++;
    if (landed === 0) consecutiveFailures++;
    console.error(`  ${t.from}-${t.to} ${t.period}: FAILED after ${landed} hours — ${(e as Error).message}`);
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) aborted = true;
  }
}

async function runPhase(name: string, tasks: Task[], deadline: number): Promise<void> {
  if (tasks.length === 0 || aborted || Date.now() >= deadline) return;
  console.log(`\n${name}: ${tasks.length} route-months`);
  const queue = [...tasks];
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      if (aborted || Date.now() >= deadline) return;
      await runTask(t);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

const hasFill = fillRecent.length + fillOlder.length > 0;
/** A phase's deadline: the whole run, or a share of what's left of it while
 * curated filling is still waiting its turn. */
const share = (fraction: number) =>
  hasFill ? Date.now() + fraction * (endAt - Date.now()) : endAt;
await runPhase("Looked-up routes (requested bands)", lookups.band, endAt);
await runPhase("Looked-up routes (other bands)", lookups.rest, share(0.4));
await runPhase("Refresh", refresh, share(0.3));
await runPhase("Fill (recent 6 months)", fillRecent, endAt);
await runPhase("Fill (older 6 months)", fillOlder, endAt);
await runPhase("Looked-up routes (other bands, remaining)", lookups.rest, endAt);
await runPhase("Refresh (remaining)", refresh, endAt);
await runPhase("Coverage fill (recent 6 months)", coverageRecent, endAt);
await runPhase("Coverage refresh", coverageRefresh, endAt);
await runPhase("Coverage fill (older 6 months)", coverageOlder, endAt);
await runPhase("Detail backfill", backfill, endAt);

// ---- Report ----------------------------------------------------------------

const after = await getCoverage(closed, ALL_HOURS);
let qualified = 0;
let complete = 0;
for (const r of curated) {
  const cov = after.get(routeKey(r.from, r.to));
  const n = closed.filter((p) => cov?.get(p)?.hours === ALL_HOURS.length).length;
  if (n >= LEADERBOARD_MONTHS) qualified++;
  if (n === closed.length) complete++;
}

let stationsScored = 0;
for (const r of coverageRoutes) {
  const cov = after.get(routeKey(r.from, r.to));
  if (closed.filter((p) => cov?.get(p)?.hours === ALL_HOURS.length).length >= LEADERBOARD_MONTHS) {
    stationsScored++;
  }
}

const detail = await getDetailCoverage(periods);
const minutes = ((Date.now() - startedAt) / 60_000).toFixed(1);
const lines = [
  `Ran ${minutes} min: ${stats.completed} route-months completed, ${stats.failed} failed, ` +
    `${stats.hours} hours stored (${stats.trains.toLocaleString("en-GB")} trains).`,
  `Curated routes: ${qualified}/${curated.length} have ${LEADERBOARD_MONTHS}+ months ` +
    `(leaderboard-ready), ${complete}/${curated.length} have all 12.`,
  ...(coverageRoutes.length
    ? [
        `Station coverage: ${stationsScored}/${coverageRoutes.length} routes for stations outside ` +
          `the curated list have ${LEADERBOARD_MONTHS}+ months.`,
      ]
    : []),
  `Detail (1/10/15/60-minute buckets and per-service rows): ` +
    `${detail.detailed}/${detail.total} stored hours ` +
    `(${detail.total ? Math.round((100 * detail.detailed) / detail.total) : 0}%).`,
];
if (stats.blank > 0) {
  const warning =
    `HSP returned no trains at all for ${stats.blank} route-months on routes that normally ` +
    `have them. Stored hours with trains in them were kept.`;
  lines.push(warning);
  console.log(`::warning::${warning}`);
}
// Once the detail backfill is nearly done, switch average delay to the finer
// buckets (the site reads this from app_settings, within an hour). Latched:
// coverage only grows, and a later dip shouldn't flip the formula back.
const detailShare = detail.total ? detail.detailed / detail.total : 0;
if ((await getSetting("fine_delay")) === "on") {
  lines.push("Average delay uses the finer buckets (fine_delay is on).");
} else if (!DRY_RUN && detail.total > 0 && detailShare >= FINE_DELAY_COVERAGE) {
  await setSetting("fine_delay", "on");
  lines.push(
    `Detail coverage reached ${Math.round(FINE_DELAY_COVERAGE * 100)}%: switched average delay to the finer buckets (fine_delay = on).`
  );
} else {
  lines.push(
    `Average delay switches to the finer buckets at ${Math.round(FINE_DELAY_COVERAGE * 100)}% detail coverage.`
  );
}
if (aborted) {
  lines.push(
    `Stopped early: ${MAX_CONSECUTIVE_FAILURES} tasks in a row failed — HSP is unavailable or rate-limiting this account.`
  );
}
console.log(`\n${lines.join("\n")}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Route Score ingest\n\n${lines.join("\n\n")}\n`);
}
if (aborted) console.log("::warning::Ingest stopped early: HSP unavailable or rate-limiting.");

// Tell the workflow whether to start the next run straight away: only when
// this one ran out of time with work still queued. A run that finished early
// had nothing left (the 6-hourly schedule picks up new work), and one that
// stopped on HSP failures shouldn't loop.
const outOfTime = Date.now() >= endAt - 60_000;
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `more=${outOfTime && !aborted}
`);
}

// A run that had work to do and stored nothing is a real failure — say so.
if (stats.tasks > 0 && stats.hours === 0) {
  console.error("::error::Ingest stored nothing.");
  process.exit(1);
}
