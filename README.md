# CommuteScore

**UK train routes scored out of 100.** (The repo and code still use the
project's original name, Route Score.)

CommuteScore turns National Rail's historical service performance data into
one number per route: a 0–100 score built from a year of punctuality data,
with a 12-month trend, a metric breakdown, and a shareable score card whose
link preview *is* the card.

Built per [MVP_SPEC.md](./MVP_SPEC.md).

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000.

> **npm on this machine:** Node's AES-GCM TLS path is broken here
> (`ERR_SSL_CIPHER_OPERATION_FAILED` on large tarballs). If `npm install`
> fails, prefix it with:
> `NODE_OPTIONS=--tls-cipher-list=TLS_CHACHA20_POLY1305_SHA256:ECDHE-RSA-CHACHA20-POLY1305:ECDHE-ECDSA-CHACHA20-POLY1305`
> and retry until it completes (downloaded tarballs stay cached between tries).

## Data sources & modes

| Env | Effect |
|---|---|
| `HSP_EMAIL` + `HSP_PASSWORD` | Use **live** National Rail HSP data. Without them, **demo** mode (deterministic synthetic data) runs. |
| `DATABASE_URL` (Neon Postgres) | Where everything fetched from HSP is stored. Live data needs it; without it the app stays in demo mode. |
| `TFL_APP_KEY` | TfL Unified API key (free, from https://api-portal.tfl.gov.uk). Enables Tube legs in the connection builder and the Tube status collector. |
| `NEXT_PUBLIC_OPERATOR_NAME` + `NEXT_PUBLIC_CONTACT_EMAIL` | Who runs the site and how to reach them, shown on `/privacy` and `/terms`. Set both before applying for AdSense. |
| `NEXT_PUBLIC_ADSENSE_CLIENT` | AdSense publisher id (`ca-pub-…`). Turns on the ad tag, Google's consent message, `/ads.txt` and the "Privacy settings" footer link. Unset = no ads anywhere. |
| `NEXT_PUBLIC_AD_SLOT_ROUTE`, `NEXT_PUBLIC_AD_SLOT_LEADERBOARD` | AdSense ad unit ids for the route page and leaderboard slots. A slot without an id isn't shown. |

`NEXT_PUBLIC_*` values are baked in at build time, so redeploy after changing them.

## How data gets in

The site only ever **reads** from Postgres. Getting data out of HSP is a
separate job, because of how HSP behaves (measured October 2026):

- A call costs roughly **1–1.7 seconds per distinct timetabled service** it
  returns. The date range is almost free; the time-of-day window is what costs.
- HSP's own gateway gives up at **120 seconds**. A busy route can never be
  fetched for a whole day in one call (London Waterloo → Woking has ~270
  services a day), whatever the date range.
- More than **~4 concurrent calls** per account are rejected with 503.
- Data is available about **a day** after the trains ran.

So the design is:

- **Hourly storage.** Performance is stored as raw counts per route, month and
  departure hour (`hourly_metrics`). HSP calls are sliced by hour — sized from
  how many services each hour is known to hold, and halved on timeout — and
  results are bucketed by scheduled departure time. Every time band is then
  just a sum over its hours, so one fetch serves all three bands. Only
  06:00–18:59 is ever fetched — the hours the bands cover.
- **A standalone ingest** (`scripts/ingest.ts`) talks to HSP and Postgres
  directly. It runs on a schedule in GitHub Actions, or locally. It is fully
  resumable: every chunk is stored as it lands and each run re-plans from
  what's stored.
- **Month-to-date.** A score covers the 12 complete months **plus the month in
  progress**, re-fetched as it grows, so scores are typically a day or two
  behind the railway rather than up to a month. Rows for a month become
  `final` once fetched after the month has ended; until then they are a
  snapshot through `through_date` and get refreshed.
- **On-demand fill for new routes.** A route nobody has looked up before shows
  a warming screen that drives `/api/route-score/fill` in short, time-boxed
  steps (each well inside the 60s function limit), newest month first. HSP's
  per-service cost means a busy route's full year can take the best part of an
  hour, so the visitor is never made to wait for it:
  - As soon as the **three most recent months** are stored the dashboard
    appears with a **provisional** score, and the rest of the year loads behind
    a small progress banner, the page updating as each month lands.
  - If the requested band isn't stored but **another band of the route is**,
    that band is shown immediately while the requested one is collected.
  - The first step registers the route with the ingest, which finishes it in
    the background if the visitor leaves.

Because old months are never deleted, the database also accumulates history
beyond what HSP still holds.

**Blank months.** On 11 December 2026 HSP began returning nothing for months
before June 2026, and the detail backfill stored that over real data for about
1,050 routes. An empty hour can no longer replace one with trains in it. A month
with no trains on a route that has them in other months is treated as missing:
route pages say what period they cover, and anything that ranks routes uses only
the months nearly all of them have (`lib/window.ts`). The ingest summary warns
when HSP returns blanks.

### Running the ingest

```bash
npm run ingest                          # 50-minute run, reads .env.local
npm run ingest -- --minutes=600         # long run, e.g. overnight for the first fill
npm run ingest -- --routes=KGX-EDB      # only these curated routes
npm run ingest -- --dry-run             # print the plan, fetch nothing
```

Needs Node 22.18+ (it runs the TypeScript directly). `HSP_CONCURRENCY`
(default 2) sets how many HSP calls run at once — the account's ~4 are shared
with the live site, so don't run two ingests at the same time.

Each run works in this order:

1. **Looked-up routes, requested bands** — whatever visitors have asked for:
   missing months, plus the month-to-date if it's behind.
2. **Looked-up routes, the other bands** — so switching band on a route
   someone has visited is instant. Refreshed weekly, not daily.
3. **Refresh** — routes already on the leaderboard: month-to-date and
   just-ended months, stalest first.
4. **Fill** — curated routes still missing months, newest six months first (so
   a route reaches the leaderboard sooner), then the older six.
5. **Detail backfill** — hours stored before the finer delay buckets and
   per-service rows existed (November 2026), fetched again newest month first
   so they have them (and a journey time). Only uses time the steps above
   leave over. The run summary prints how much of the history has detail.

A month that has ended is fetched once more after its last day so it can be
marked `final`, even if the last fetch already ran to its final date (HSP is
about a day behind, so a fetch on the 1st may be missing the last day).

While there is still curated filling to do, steps 2 and 3 are each capped at a
share of the run (40% and 30% of what's left) so they can't starve it.

A run that had work to do and stored nothing exits non-zero, so a broken
ingest shows up red in GitHub Actions instead of passing silently.

### Scheduled ingest (GitHub Actions)

`.github/workflows/ingest.yml` runs the ingest for up to 5.5 hours at 3
concurrent HSP calls (the live site keeps the account's last one). A run that
runs out of time with work still queued starts the next run itself, like the
Tube status collector, so a backlog is worked through around the clock; a run
that finishes early ends the chain and the 6-hourly schedule takes over. Add
these repository secrets (Settings → Secrets and variables → Actions):
`HSP_EMAIL`, `HSP_PASSWORD`, `DATABASE_URL`.

That relies on the repo being **public**, where Actions minutes are free. A
private repo gets 2,000 free minutes a month — about one 50-minute run a day —
so cut the schedule back and drop the chaining if the repo goes private. If
runs start stopping early on HSP failures, set `HSP_CONCURRENCY` back to 2.
You can start a run by hand from the Actions tab (`minutes` input, up to ~340).

GitHub disables scheduled workflows in a public repo after 60 days without
repository activity. Both workflows re-enable themselves and each other at
the start of every run, which resets that clock, so they keep going between
commits. If one does get disabled, re-enable it from the Actions tab.

**Scale.** The curated universe is ~1,100 routes × 12 months. A route-month
costs about 1.3s per timetabled service: roughly a minute for a quiet
intercity route, about seven minutes for the busiest commuter routes. Re-fetching
a month in progress costs the same as a whole month, so keeping every route's
month-to-date current is ongoing work, not a one-off: the schedule above gives
about 40 hours of HSP time a day for the first fill and then for refreshing.

## Tube legs

HSP is National Rail only. London Overground and the Elizabeth line are in it
(as operators LO and XR) and are scored like any other route, except for the
Elizabeth line's central tunnel, which isn't. The Tube isn't, so the
connection builder handles a Tube leg differently: one leg of a journey can be
on the Tube (`/connection?from=BTN&via=VIC&to=940GZZLUOXC`, where a Tube
station is given by its TfL id), and the change must be a mainline station
with the Tube a short walk away.

- **Route, walk and time** come from TfL's journey planner, planned from the
  mainline station's location so the walk from the platforms counts. They're
  stored in `tfl_journeys` for a week.
- **Frequency** is counted from TfL's weekday timetable for the first line
  taken; the wait is half the gap, as with a train.
- **Reliability** comes from a history we build ourselves, since TfL publishes
  none: `scripts/tfl-status.ts` polls every line's status every two minutes
  and counts it per line, London day and hour in `tfl_line_hours` (good /
  minor / severe / closed). A Tube leg shows the share of weekday samples in
  its band each line had a good service, once a line has 5 weekdays of
  history. A line counts as disrupted even when the problem is on a branch
  the journey doesn't use.
- The **score** stays the train's. Tube figures are shown beside it and its
  time is added to the expected journey time, but it isn't folded into the
  score, because a line-status share isn't comparable with a punctuality
  percentage.

```bash
npm run tfl-status                      # poll for 55 minutes, reads .env.local
npm run tfl-status -- --once            # one poll
npm run tfl-status -- --flush=10        # write to Postgres every 10 minutes (default 30)
npm run build:tube-stations             # rebuild lib/data/tube-stations.json
```

`.github/workflows/tfl-status.yml` runs the collector continuously (about 24
hours of runner time a day, free on a public repo): each run polls for just
under six hours and then starts the next one itself, with a 6-hourly schedule
as a fallback if the chain breaks. Hourly scheduled runs were tried first, but
GitHub only started 3–5 of them a day. It needs the `TFL_APP_KEY` and
`DATABASE_URL` repository secrets. A run that starts late or is skipped just
leaves fewer samples for those hours.

Polls are counted in memory and written to Postgres in one batch every 30
minutes (`--flush=<minutes>`) and when the run ends. Writing after every poll
kept the Neon compute awake 24 hours a day, which used up the free plan's
compute in December 2026; between batches it can now scale to zero.

`lib/data/tube-stations.json` holds every Tube station and the mainline
stations within 400 m of one, matched to CRS codes by name. Rebuild it when
TfL opens or renames a station.

### What each fetch stores

One HSP call per window returns every service in it with a bucket per
punctuality threshold. The ingest asks for 1, 5, 10, 15, 30 and 60 minutes
(free: HSP charges per service, not per threshold) and keeps three things:

- **`hourly_metrics`** — counts per route, month and departure hour. The
  1/10/15/60 columns are NULL on hours stored before November 2026 until the
  detail backfill reaches them.
- **`service_months`** — the same counts per timetabled train (scheduled
  departure, arrival, operator), packed one row per route-month as JSON keyed
  by hour; refetching an hour replaces that hour's entry. Drives "train by
  train" on the route page. (A row per train would be millions of rows once
  every station has a route — too much for Neon's free 0.5 GB.)
- **`day_metrics`** — when a month-to-date hour is refreshed, what it gained
  since the previous snapshot is the trains of the days in between. Spans of
  up to a week are kept; a route refreshed daily gives single days. Drives
  "latest day" on route pages and the network line on the homepage. Only
  the last 60 days are kept (the ingest prunes the rest), and station-coverage
  routes don't collect them.

Average delay switches to the finer buckets automatically: once detail
coverage reaches 99% (`FINE_DELAY_COVERAGE` in `lib/score.ts`), the ingest
sets `fine_delay` = `on` in the `app_settings` table and the site picks it up
within an hour. Until then it stays on the two-bucket estimate, so scores
don't shift route by route as they are refetched and the leaderboard never
ranks on two formulas at once. `FINE_DELAY=on|off` in the environment
overrides the database.

### Live-data approximations (worth knowing)

HSP's `serviceMetrics` returns punctuality tolerance buckets only — no
cancellation counts, no exact lateness minutes. So in live mode:

- **Reliability** ≈ % of trains within 30 minutes.
- **Average delay** is estimated from bucket midpoints (5–30 min late ≈ 12
  min, 30+ min ≈ 40 min; once `fine_delay` is on, 7.5 / 12.5 / 22 / 44 / 75
  across the finer buckets, cancellations in the last).
- Only **weekday** services are counted.

- **Time between trains** is band length ÷ trains per weekday, so it is an
  average over the band, not the timetable's actual gaps.

## The score

```
on_time_score      = % arriving within 5 min                  (weight 50%)
reliability_score  = % not cancelled / 30+ min late           (weight 25%)
delay_score        = max(0, 100 − avg_delay_mins × 5)         (weight 15%)
frequency_score    = clamp(100 − (gap_mins − 10) × 1, 0, 100) (weight 10%)
route_score        = weighted sum, 0–100
```

`gap_mins` is the average time between trains in the band: the band's length
divided by the trains that ran per weekday. A train every 10 minutes or better
is full marks; an hourly service scores 50 on this component. (The original
spec had three components at 60/25/15; frequency took its 10% from on-time.)

Each route also shows an **expected journey time**: the average timetabled
journey (HSP's scheduled departure and arrival for each service) plus the delay
an average train picks up. It is informational and not part of the score.
Timetabled minutes are stored per hour in `hourly_metrics.journey_mins`; hours
fetched before that column existed hold NULL, so the figure appears for a route
once any of its hours has been fetched since (the month in progress is
refetched daily).

Time bands are sums of departure hours: AM peak 06:00–08:59, off-peak
09:00–15:59, PM peak 16:00–18:59. There is no all-day band (the spec had one):
the app is about comparing commuting times, and the extra early and late hours
made busy routes far slower to fetch. Old all-day links open AM peak.

Trend arrow compares the latest 3-month moving average against the previous one
(±2 points = improving/degrading, else stable). The month in progress joins the
trend once it has enough trains to be a fair point next to full months.

## URLs

| Path | What |
|---|---|
| `/` | Homepage: search + example score cards (stored routes only) |
| `/route/BTN-LBG?band=am-peak` | Full dashboard (band tabs, breakdown, trend, context) |
| `/score/BTN-LBG-am-peak` | Shareable score card, ISR-cached daily, with a dynamically rendered Open Graph image so pasted links preview as the card itself |
| `/station/BTN?band=am-peak&dir=from` | Every stored route from (or to) one station, scored and ranked — reached by searching with a single station |
| `/compare?a=BTN-LBG-am-peak&b=BTN-VIC-am-peak` | Two routes side by side. Without `b`, offers a picker and the other stored routes from the same station |
| `/connection?from=BTN&via=CLJ&to=RDG&band=am-peak` | A journey with one change, scored from its two direct legs (`lib/connection.ts`). Without `to`, offers the stored routes onward from the change |
| `/connection?from=BTN&via=VIC&to=940GZZLUOXC&band=am-peak` | The same with a Tube leg: `from` or `to` is a Tube station's TfL id (`lib/tube.ts`) |
| `/leaderboard` | Best/worst routes, toggleable between the whole UK and London only |
| `/api/route-score?from=BTN&to=LBG&band=am-peak` | JSON API. 200 with the score, or 202 `{ warming, cached, total }` while a new route is being fetched — repeat to continue |
| `/api/route-score/fill` | One time-boxed fill step for a new route (used by the warming screen) |
| `/api/stations?q=brig` | Station search API (autocomplete also runs client-side) |

Routes with no direct trains return a friendly "no direct service" page, not an
error — Route Score rates direct journeys only.

## Leaderboard

`/leaderboard` ranks the best and worst-performing routes, toggleable between
the whole UK and London-only. Rankings are drawn from a **curated universe** of
~1,100 real routes in `lib/routes.ts` (every London terminal against the real
destinations on its lines, London Overground and Elizabeth line routes, plus
the major UK intercity city pairs, both directions). The London board is the
routes touching a London terminal plus the Overground and Elizabeth line ones. All are ranked on **both commuter peaks combined** (06:00–08:59
and 16:00–18:59) so scores are directly comparable, and a route needs ≥6 fully
stored months of real service to appear.

## Deploying to Vercel

1. **Push to GitHub.**
2. **Import** the repo at https://vercel.com/new.
3. **Environment variables** (Project → Settings → Environment Variables):
   - `HSP_EMAIL`, `HSP_PASSWORD` — your National Rail Data Portal login.
   - `TFL_APP_KEY` — your TfL API key, for Tube legs.
   - `DATABASE_URL` — auto-added if you provision Neon via Vercel's Storage
     tab; otherwise paste your Neon connection string.
   - `NEXT_PUBLIC_SITE_URL` — your production URL (e.g. `https://routescore.app`)
     so Open Graph image links resolve absolutely.
4. **Add the same three data secrets to GitHub Actions** (see above) so the
   scheduled ingest can run.
5. **Deploy.** The DB schema is created automatically on first use.

## Station reference data

`lib/data/stations.json` holds ~2,600 UK stations (CRS → name). Regenerate it
from the public dataset any time with:

```bash
node scripts/build-stations.mjs
```

## Architecture notes

- **Next.js 15 App Router, TypeScript, Tailwind CSS 4.** No chart library —
  the score dial and trend chart are hand-rolled SVG (smaller bundle, custom
  design, CSS-animated), with a `prefers-reduced-motion` fallback.
- All page data goes through `lib/provider.ts`:
  - `getCachedRouteScore()` — DB-only, never calls HSP; used by every page.
  - `fillRouteStep()` — one time-boxed on-demand fill step for a new route.
  - `getRouteScore()` — the JSON API's read (DB, plus one fill step if needed).
- `lib/hsp.ts` is the HSP client (hour slicing, timeouts, concurrency gate);
  `lib/db.ts` (Neon serverless Postgres) is the store; `lib/periods.ts` decides
  which dates a month covers right now; `lib/demo.ts` is the synthetic fallback.
- HSP credentials never leave the server — only server code and the ingest
  script use them.
- Product analytics via `@vercel/analytics` (validates the core MVP question:
  do people care?).

## Station coverage

The curated routes reach about 300 of Britain's ~2,580 stations. So every
station has a score, `lib/data/coverage-routes.json` gives each of the rest
one route: its best direct weekday destination, picked from the National Rail
timetable by `scripts/build-coverage-routes.ts` (most trains 06:00–18:59,
weighted towards big places and away from journeys over 90 minutes, judged on
the best of six weekdays so engineering works don't hide a line). The ingest
fills these at low priority, after the curated and looked-up routes and
before the detail backfill; quiet routes cost about one short HSP call a
month. They appear on station pages, in search and on the commuter map, but
not on the leaderboard.

The timetable comes from the National Rail Data Portal with the same login as
HSP (subscribe to the Timetable feed). Re-run the script after each timetable
change (May and December) and commit the JSON:

    node --env-file=.env.local scripts/build-coverage-routes.ts

## Helper scripts

- `npm run ingest` (`scripts/ingest.ts`) — fill and refresh stored data (see above).
- `node --env-file=.env.local scripts/build-coverage-routes.ts` — pick each
  uncovered station's route from the timetable (see Station coverage).
- `node --env-file=.env.local scripts/db-status.mjs [FROM-TO]` — what's stored.
- `node scripts/db-test.mjs` — verify the Neon connection.
- `node scripts/build-stations.mjs` — regenerate the station list.
- `npm run validate:routes` (`scripts/validate-routes.mjs`) — check every CRS in
  the curated route universe exists in `stations.json`.
