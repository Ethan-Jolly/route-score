// Tube status collector: polls TfL line status and counts it per line and hour.
//
// TfL publishes no history of how its lines ran, so this builds one. Every
// couple of minutes it records each line's status (good / minor / severe /
// closed) against the London hour it was seen in; a Tube leg's reliability
// is then the share of weekday samples in its time band that were good.
// Counting samples rather than assuming a fixed rate means a missed poll or a
// late-starting run just leaves fewer samples, never a wrong figure.
//
// Polls are counted in memory and written in one batch every FLUSH_MINUTES
// (and at the end of the run), not after each poll. Writing every two
// minutes kept the Neon compute awake around the clock, which is what used up
// the free plan in December 2026; between flushes it can now scale to zero.
// Each sample keeps its own London day and hour, so batching changes nothing
// in the stored figures. A failed flush keeps its counts for the next one.
//
// Usage:
//   npm run tfl-status                    # poll for 55 minutes
//   npm run tfl-status -- --minutes=5     # a shorter run
//   npm run tfl-status -- --once          # one poll, then exit
//   npm run tfl-status -- --flush=10      # write to the database every 10 minutes
//
// Needs TFL_APP_KEY and DATABASE_URL. Runs continuously in GitHub Actions.

import { getLineStatuses, londonTime, tflConfigured } from "../lib/tfl.ts";
import {
  addLineCounts,
  dbConfigured,
  ensureSchema,
  type LineHourCounts,
} from "../lib/db.ts";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);
const MINUTES = Number(args.minutes ?? 55);
const ONCE = args.once === "true";
const INTERVAL_MS = 2 * 60_000;
/** Neon suspends after 5 idle minutes, so 30 keeps it awake ~1/6 of the time. */
const FLUSH_MS = Number(args.flush ?? 30) * 60_000;
/** Give up when this many polls in a row fail: TfL is down. */
const MAX_CONSECUTIVE_FAILURES = 5;

if (!tflConfigured() || !dbConfigured()) {
  console.error("TFL_APP_KEY and DATABASE_URL must both be set.");
  process.exit(1);
}

await ensureSchema();
const endAt = Date.now() + MINUTES * 60_000;
let polls = 0; // polls taken from TfL
let stored = 0; // of those, written to the database
let failures = 0;
let consecutiveFailures = 0;

/** Counts not yet written, by line, day and hour. */
const pending = new Map<string, LineHourCounts>();
let pendingPolls = 0;
let lastFlush = Date.now();

async function poll(): Promise<void> {
  const at = new Date();
  const { day, hour } = londonTime(at);
  try {
    const statuses = await getLineStatuses();
    for (const s of statuses) {
      const key = `${s.line}|${day}|${hour}`;
      const row = pending.get(key) ?? {
        line: s.line,
        day,
        hour,
        samples: 0,
        good: 0,
        minor: 0,
        severe: 0,
        closed: 0,
      };
      row.samples++;
      row[s.category]++;
      pending.set(key, row);
    }
    polls++;
    pendingPolls++;
    consecutiveFailures = 0;
    const notGood = statuses.filter((s) => s.category !== "good");
    console.log(
      `${at.toISOString()} ${statuses.length} lines` +
        (notGood.length ? `: ${notGood.map((s) => `${s.line} ${s.description}`).join(", ")}` : ", all good")
    );
  } catch (e) {
    failures++;
    consecutiveFailures++;
    console.error(`${at.toISOString()} poll failed — ${(e as Error).message}`);
  }
}

/** Write everything pending in one statement. On failure the counts stay
 * pending and go out with the next flush. */
async function flush(): Promise<boolean> {
  lastFlush = Date.now();
  if (pending.size === 0) return true;
  try {
    await addLineCounts([...pending.values()]);
    console.log(`  stored ${pendingPolls} polls (${pending.size} line-hours)`);
    stored += pendingPolls;
    pending.clear();
    pendingPolls = 0;
    return true;
  } catch (e) {
    console.error(
      `  flush failed, keeping ${pendingPolls} polls for the next one — ${(e as Error).message}`
    );
    return false;
  }
}

// A cancelled or timed-out job gets SIGTERM/SIGINT: write what we have first.
let stopping = false;
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    console.log(`\n${sig}: flushing before exit`);
    void flush().finally(() => process.exit(stored > 0 ? 0 : 1));
  });
}

do {
  const began = Date.now();
  await poll();
  if (ONCE || consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) break;
  if (Date.now() - lastFlush >= FLUSH_MS) await flush();
  const next = began + INTERVAL_MS;
  if (next >= endAt) break;
  await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())));
} while (Date.now() < endAt);

// Final write, retried a couple of times: these counts exist nowhere else.
for (let i = 0; i < 3 && pending.size > 0; i++) {
  if (i > 0) await new Promise((r) => setTimeout(r, 30_000));
  await flush();
}

console.log(
  `\n${polls} polls taken, ${stored} stored, ${failures} failed` +
    (pendingPolls ? `, ${pendingPolls} lost (database unreachable)` : "") +
    "."
);
if (stored === 0) {
  console.error("::error::TfL status collector stored nothing.");
  process.exit(1);
}
