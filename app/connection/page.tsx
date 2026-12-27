import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ScoreDial } from "@/components/ScoreDial";
import { TrendBadge, TrendChart } from "@/components/TrendChart";
import { ConnectionBuilder } from "@/components/ConnectionBuilder";
import { RouteWarmingInline } from "@/components/RouteWarming";
import { getCachedRouteScore, getStationRoutes } from "@/lib/provider";
import { scoreConnection, type ConnectionResult } from "@/lib/connection";
import { stationByCrs } from "@/lib/stations";
import { getTubeLeg, type TubeOutcome } from "@/lib/tube";
import { interchangeFor, isTubeId, tubeAsStation, tubeStationById } from "@/lib/tubeStations";
import { LineDot, TubeLegCard, collectingNote } from "@/components/TubeLegCard";
import {
  BAND_LABELS,
  TIER_COLORS,
  formatMins,
  isTimeBand,
  tierFor,
} from "@/lib/score";
import type { RouteScoreResult, Station, TimeBand } from "@/lib/types";
import { routePath } from "@/lib/urls";

type Param = string | string[] | undefined;

interface Props {
  searchParams: Promise<{ from?: Param; via?: Param; to?: Param; band?: Param }>;
}

const BANDS: TimeBand[] = ["am-peak", "pm-peak", "off-peak"];

/** One train of the journey. `outcome` is null while the route isn't stored. */
interface Leg {
  from: Station;
  to: Station;
  outcome: Awaited<ReturnType<typeof getCachedRouteScore>>;
}

/** The stations the URL names, dropping any that are unknown, repeated or
 * don't fit together. `from` or `to` can be a Tube station (by its TfL id),
 * making that leg a Tube leg; the change then has to be a mainline station
 * with the Tube nearby. */
async function readParams(props: Props) {
  const params = await props.searchParams;
  const station = (p: Param): Station | null => {
    if (typeof p !== "string") return null;
    if (isTubeId(p)) {
      const tube = tubeStationById(p);
      return tube ? tubeAsStation(tube) : null;
    }
    return stationByCrs(p.toUpperCase()) ?? null;
  };
  const band: TimeBand =
    typeof params.band === "string" && isTimeBand(params.band) ? params.band : "am-peak";
  const from = station(params.from);
  let via = station(params.via);
  let to = station(params.to);
  if (via && (via.crs === from?.crs || isTubeId(via.crs))) via = null;
  if (to && (to.crs === from?.crs || to.crs === via?.crs)) to = null;
  if (to && from && isTubeId(from.crs) && isTubeId(to.crs)) to = null;
  const tube: "none" | "first" | "second" =
    from && isTubeId(from.crs) ? "first" : to && isTubeId(to.crs) ? "second" : "none";
  if (via && tube !== "none" && !interchangeFor(via.crs)) via = null;
  return { from, via, to, band, tube };
}

const scored = (leg: Leg): RouteScoreResult | null =>
  leg.outcome && leg.outcome.noService === false ? leg.outcome : null;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { from, via, to } = await readParams(props);
  if (!from || !via || !to) {
    return { title: "Connection builder", alternates: { canonical: "/connection" } };
  }
  // Each from/via/to combination is a URL: keep them out of the index.
  return {
    title: `${from.name} → ${to.name} via ${via.name}`,
    robots: { index: false, follow: true },
  };
}

export default async function ConnectionPage(props: Props) {
  const { from, via, to, band, tube } = await readParams(props);

  let legs: [Leg, Leg] | null = null;
  let tubeJourney: TubeJourneyData | null = null;
  if (from && via && to && tube !== "none") {
    const [railFrom, railTo] = tube === "second" ? [from, via] : [via, to];
    const [outcome, tubeOutcome] = await Promise.all([
      getCachedRouteScore(railFrom.crs, railTo.crs, band),
      tube === "second" ? getTubeLeg(via, to, band) : getTubeLeg(from, via, band),
    ]);
    tubeJourney = { mode: tube, rail: { from: railFrom, to: railTo, outcome }, tube: tubeOutcome };
  } else if (from && via && to) {
    const [first, second] = await Promise.all([
      getCachedRouteScore(from.crs, via.crs, band),
      getCachedRouteScore(via.crs, to.crs, band),
    ]);
    legs = [
      { from, to: via, outcome: first },
      { from: via, to, outcome: second },
    ];
  }
  const ra = legs && scored(legs[0]);
  const rb = legs && scored(legs[1]);
  const combined = ra && rb ? scoreConnection(ra, rb) : null;

  // With the first train chosen, offer the scored routes onward from the
  // change — the second train is usually one of them.
  const onward =
    from && via && !to
      ? (await getStationRoutes(via.crs, band)).departures
          .filter((r) => r.to.crs !== from.crs)
          .slice(0, 8)
      : [];

  const href = (b: TimeBand, dest: Station | null = to) =>
    "/connection?" +
    [
      from && `from=${from.crs}`,
      via && `via=${via.crs}`,
      dest && `to=${dest.crs}`,
      `band=${b}`,
    ]
      .filter(Boolean)
      .join("&");

  return (
    <div className="mx-auto max-w-5xl px-4 pt-8 pb-12">
      <div className="rise-in">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Connection builder
        </h1>
        <p className="mt-1 text-slate-500">
          Have to change trains, or take the Tube at one end? Put the two
          legs together and see the whole journey.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {BANDS.map((b) => (
            <Link
              key={b}
              href={href(b)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                b === band
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              {BAND_LABELS[b]}
            </Link>
          ))}
        </div>
      </div>

      <div className="rise-in-delay-1 mt-5">
        <ConnectionBuilder
          key={`${from?.crs}-${via?.crs}-${to?.crs}-${band}`}
          band={band}
          initialFrom={from}
          initialVia={via}
          initialTo={to}
        />
      </div>

      {onward.length > 0 && via && (
        <section className="rise-in-delay-2 mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
            Onward from {via.name}
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {onward.map((r) => (
              <li key={r.to.crs}>
                <Link
                  href={href(band, r.to)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white tabular-nums"
                    style={{ background: TIER_COLORS[tierFor(r.score)] }}
                  >
                    {r.score}
                  </span>
                  <span className="truncate">
                    <span className="text-slate-300">→</span> {r.to.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tubeJourney && from && via && to && (
        <TubeJourney
          journey={tubeJourney}
          from={from}
          via={via}
          to={to}
          band={band}
        />
      )}

      {legs && from && via && to && (
        <>
          {combined && (
            <Hero combined={combined} from={from} via={via} to={to} />
          )}

          <div className="rise-in-delay-2 mt-6 grid grid-cols-2 gap-3 sm:gap-6">
            <LegCard leg={legs[0]} band={band} label="First train" />
            <LegCard leg={legs[1]} band={band} label="Second train" />
          </div>

          {combined && ra && rb && (
            <>
              <section className="rise-in-delay-3 mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-center text-sm tabular-nums sm:text-base">
                  <thead>
                    <tr className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-3 py-3 text-left font-semibold sm:px-6" />
                      <th className="px-1 py-3 font-semibold">First</th>
                      <th className="px-1 py-3 font-semibold">Second</th>
                      <th className="bg-slate-50 px-3 py-3 font-semibold sm:px-6">
                        Together
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {metricRows(ra, rb, combined).map((row) => (
                      <tr key={row.label} className="border-t border-slate-100">
                        <th className="px-3 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:px-6">
                          {row.label}
                        </th>
                        <td className="px-1 py-3 font-medium text-slate-600">{row.a}</td>
                        <td className="px-1 py-3 font-medium text-slate-600">{row.b}</td>
                        <td className="bg-slate-50 px-3 py-3 font-bold text-slate-900 sm:px-6">
                          {row.both}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {combined.monthlyScores.length > 1 && (
                <section className="rise-in-delay-3 mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Whole journey, score by month
                  </h2>
                  <TrendChart scores={combined.monthlyScores} />
                </section>
              )}

              <p className="mt-6 max-w-2xl text-xs text-slate-400">
                How it&apos;s worked out: National Rail only records direct
                trains, so the two legs are put together as if their delays
                had nothing to do with each other. The journey counts as on
                time when both trains are, the less frequent train sets the
                frequency, and the result is scored the same way as a direct
                route. The wait at {via.name} is taken as half the gap between
                onward trains. A missed connection isn&apos;t counted, so a
                tight change will feel worse than this.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Hero({
  combined,
  from,
  via,
  to,
}: {
  combined: ConnectionResult;
  from: Station;
  via: Station;
  to: Station;
}) {
  const { expectedMins, journeyMins, changeMins } = combined;
  const delayMins =
    expectedMins !== undefined && journeyMins !== undefined
      ? expectedMins - journeyMins - changeMins
      : 0;
  return (
    <div className="rise-in-delay-1 mt-6 grid items-center gap-x-8 gap-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:grid-cols-[auto_1fr]">
      <div className="mx-auto">
        <ScoreDial score={combined.score} />
      </div>
      <div className="text-center lg:text-left">
        <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
          {from.name} <span className="font-normal text-slate-300">→</span> {to.name}
        </h2>
        <p className="text-sm text-slate-500">Changing at {via.name}</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
          <span
            className="text-xs font-bold uppercase tracking-wider"
            style={{ color: TIER_COLORS[tierFor(combined.score)] }}
          >
            {tierFor(combined.score)}
          </span>
          <TrendBadge trend={combined.trend} />
          {combined.provisional && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
              Provisional
            </span>
          )}
        </div>
        <p className="mt-2 text-xl font-semibold text-slate-900 sm:text-2xl">
          {combined.verdict}
        </p>
        <dl className="mt-4 grid gap-3 text-left sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Expected journey time
            </dt>
            {expectedMins !== undefined && journeyMins !== undefined ? (
              <>
                <dd className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                  About {formatMins(expectedMins)}
                </dd>
                <dd className="text-xs text-slate-500">
                  {formatMins(journeyMins)} on the trains, around{" "}
                  {formatMins(changeMins)} waiting at {via.name}
                  {delayMins > 0 && `, plus ${delayMins} min of average delay`}
                </dd>
              </>
            ) : (
              <>
                <dd className="mt-0.5 text-lg font-bold text-slate-400">Coming soon</dd>
                <dd className="text-xs text-slate-500">
                  We&apos;re still collecting timetable data for these routes
                </dd>
              </>
            )}
          </div>
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Both trains on time
            </dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
              {Math.round(combined.onTimePct)}% of journeys
            </dd>
            <dd className="text-xs text-slate-500">
              And {Math.round(combined.reliabilityPct)}% with neither train
              cancelled or 30+ minutes late
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

interface Row {
  label: string;
  a: ReactNode;
  b: ReactNode;
  both: ReactNode;
}

function metricRows(
  a: RouteScoreResult,
  b: RouteScoreResult,
  both: ConnectionResult
): Row[] {
  const pct = (x: number) => `${Math.round(x)}%`;
  const mins = (m: number | undefined) => (m === undefined ? "—" : formatMins(m));
  return [
    { label: "Score", a: a.score, b: b.score, both: both.score },
    { label: "On time", a: pct(a.onTimePct), b: pct(b.onTimePct), both: pct(both.onTimePct) },
    {
      label: "Reliability",
      a: pct(a.reliabilityPct),
      b: pct(b.reliabilityPct),
      both: pct(both.reliabilityPct),
    },
    {
      label: "Delay when late",
      a: `${a.avgDelayMins} min`,
      b: `${b.avgDelayMins} min`,
      both: `${both.avgDelayMins} min`,
    },
    {
      label: "Time between trains",
      a: formatMins(a.gapMins),
      b: formatMins(b.gapMins),
      both: formatMins(both.gapMins),
    },
    {
      label: "Expected journey",
      a: mins(a.expectedMins),
      b: mins(b.expectedMins),
      both: mins(both.expectedMins),
    },
  ];
}

function LegCard({ leg, band, label }: { leg: Leg; band: TimeBand; label: string }) {
  const r = leg.outcome;
  return (
    <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm sm:p-6">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <h2 className="mt-0.5 text-sm font-bold tracking-tight text-slate-900 sm:text-lg">
        <Link
          href={routePath(leg.from.crs, leg.to.crs, band)}
          className="hover:text-emerald-700 transition-colors"
        >
          {leg.from.name} <span className="font-normal text-slate-300">→</span>{" "}
          {leg.to.name}
        </Link>
      </h2>
      {r === null ? (
        <RouteWarmingInline
          key={`${leg.from.crs}-${leg.to.crs}-${band}`}
          from={leg.from.crs}
          to={leg.to.crs}
          band={band}
        />
      ) : r.noService ? (
        <p className="mt-6 mb-4 text-sm text-slate-500">
          No direct trains in the {BAND_LABELS[band]} band.
        </p>
      ) : (
        <>
          <div className="mt-3">
            <ScoreDial score={r.score} size={96} />
          </div>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">{r.verdict}</p>
          {r.coverage && (
            <p className="mt-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
              Provisional, {r.coverage.months} months so far
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** A journey with one train and one Tube leg. The train is scored as usual;
 * the Tube has no comparable punctuality data, so it adds its time to the
 * journey and its own reliability figures beside the score. */
interface TubeJourneyData {
  mode: "first" | "second";
  rail: Leg;
  tube: TubeOutcome;
}

function TubeJourney({
  journey,
  from,
  via,
  to,
  band,
}: {
  journey: TubeJourneyData;
  from: Station;
  via: Station;
  to: Station;
  band: TimeBand;
}) {
  const tube = journey.mode;
  const rail = scored(journey.rail);
  const leg = journey.tube.ok ? journey.tube.leg : null;
  const railCard = <LegCard leg={journey.rail} band={band} label="Train" />;
  const tubeCard = (
    <TubeLegCard
      outcome={journey.tube}
      fromName={tube === "first" ? from.name : via.name}
      toName={tube === "first" ? via.name : to.name}
      band={band}
      label="Tube"
    />
  );
  return (
    <>
      {rail && leg && (
        <TubeHero rail={rail} leg={leg} tube={tube} from={from} via={via} to={to} band={band} />
      )}

      <div className="rise-in-delay-2 mt-6 grid grid-cols-2 gap-3 sm:gap-6">
        {tube === "first" ? (
          <>
            {tubeCard}
            {railCard}
          </>
        ) : (
          <>
            {railCard}
            {tubeCard}
          </>
        )}
      </div>

      <p className="mt-6 max-w-2xl text-xs text-slate-400">
        How it&apos;s worked out: the score is the train&apos;s, from National
        Rail&apos;s punctuality records. The Tube has nothing comparable, so it
        isn&apos;t in the score. Instead it adds its time to the journey, and
        we show how often its lines ran a good service: we record every
        line&apos;s status every couple of minutes and count weekdays in the{" "}
        {BAND_LABELS[band]}. A line counts as disrupted even when the trouble is
        on a part of it you don&apos;t use. The Tube route, the walk from the
        mainline platforms and the time between trains come from TfL&apos;s
        journey planner and timetables. Powered by TfL Open Data.
      </p>
    </>
  );
}

function TubeHero({
  rail,
  leg,
  tube,
  from,
  via,
  to,
  band,
}: {
  rail: RouteScoreResult;
  leg: Extract<TubeOutcome, { ok: true }>["leg"];
  tube: "first" | "second";
  from: Station;
  via: Station;
  to: Station;
  band: TimeBand;
}) {
  // The first leg's wait isn't counted, as with two trains: you'd time
  // leaving to catch it. The second leg's is half the gap between its trains.
  const changeMins = tube === "second" ? leg.waitMins : Math.round(rail.gapMins / 2);
  const totalMins =
    rail.expectedMins === undefined ? undefined : rail.expectedMins + leg.minutes + changeMins;
  const lineNames = [...new Set(leg.rides.map((r) => r.lineName))];
  return (
    <div className="rise-in-delay-1 mt-6 grid items-center gap-x-8 gap-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:grid-cols-[auto_1fr]">
      <div className="mx-auto text-center">
        <ScoreDial score={rail.score} />
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Train score
        </p>
      </div>
      <div className="text-center lg:text-left">
        <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
          {from.name} <span className="font-normal text-slate-300">→</span> {to.name}
        </h2>
        <p className="text-sm text-slate-500">
          {tube === "second"
            ? `Train to ${via.name}, then the Tube`
            : `Tube to ${via.name}, then the train`}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
          <span
            className="text-xs font-bold uppercase tracking-wider"
            style={{ color: TIER_COLORS[tierFor(rail.score)] }}
          >
            {tierFor(rail.score)}
          </span>
          <TrendBadge trend={rail.trend} />
          {rail.coverage && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
              Provisional
            </span>
          )}
        </div>
        <p className="mt-2 text-xl font-semibold text-slate-900 sm:text-2xl">{rail.verdict}</p>
        <dl className="mt-4 grid gap-3 text-left sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Expected journey time
            </dt>
            {totalMins !== undefined && rail.journeyMins !== undefined ? (
              <>
                <dd className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                  About {formatMins(totalMins)}
                </dd>
                <dd className="text-xs text-slate-500">
                  {formatMins(rail.expectedMins!)} by train (with its average delay),{" "}
                  {formatMins(leg.minutes)} on the Tube and walking, around{" "}
                  {formatMins(changeMins)} waiting at {via.name}
                </dd>
              </>
            ) : (
              <>
                <dd className="mt-0.5 text-lg font-bold text-slate-400">Coming soon</dd>
                <dd className="text-xs text-slate-500">
                  We&apos;re still collecting timetable data for this train
                </dd>
              </>
            )}
          </div>
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {leg.rides.map((r, i) => (
                <LineDot key={i} line={r.line} />
              ))}
              Tube good service
            </dt>
            {leg.rides.length === 0 ? (
              <dd className="mt-0.5 text-sm text-slate-500">
                No Tube needed: it&apos;s quicker to walk.
              </dd>
            ) : leg.goodPct !== null && leg.severePct !== null ? (
              <>
                <dd className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                  {Math.round(leg.goodPct)}% of the time
                </dd>
                <dd className="text-xs text-slate-500">
                  {lineNames.join(" and ")} {lineNames.length > 1 ? "lines" : "line"},{" "}
                  {BAND_LABELS[band]} on weekdays since {formatDay(leg.lines.map((l) => l.since).sort()[0])}.
                  Severely disrupted or closed {Math.round(leg.severePct)}% of the time.
                </dd>
              </>
            ) : (
              <>
                <dd className="mt-0.5 text-lg font-bold text-slate-400">Collecting data</dd>
                <dd className="text-xs text-slate-500">{collectingNote(leg)}</dd>
              </>
            )}
          </div>
        </dl>
      </div>
    </div>
  );
}

function formatDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
