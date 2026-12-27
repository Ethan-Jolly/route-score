import Link from "next/link";
import { BAND_LABELS, TIER_COLORS, formatMins, tierFor } from "@/lib/score";
import { routePath } from "@/lib/urls";
import type { RouteScoreResult, Station } from "@/lib/types";

/**
 * "Is this train reliable?" in a sentence or two, then every band side by
 * side. This is what lets one page stand for the whole route in search.
 */
export function RouteReliability({
  from,
  to,
  shown,
  results,
}: {
  from: Station;
  to: Station;
  /** The band the rest of the page is about. */
  shown: RouteScoreResult;
  /** Every band with a score, in display order. */
  results: RouteScoreResult[];
}) {
  const onTime = (r: RouteScoreResult) => Math.round(r.onTimePct);
  const disrupted = (r: RouteScoreResult) => Math.max(0, 100 - Math.round(r.reliabilityPct));
  const byPunctuality = [...results].sort((a, b) => b.onTimePct - a.onTimePct);
  const best = byPunctuality[0];
  const worst = byPunctuality[byPunctuality.length - 1];
  const period = shown.coverage
    ? `the most recent ${shown.coverage.months} months`
    : "the past 12 months";

  return (
    <section className="rise-in-delay-2 mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">
        Is the {from.name} to {to.name} train reliable?
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-slate-600">
        {shown.verdict}. Over {period}, {onTime(shown)}% of {BAND_LABELS[shown.band]} trains
        arrived within 5 minutes of the timetable, and {disrupted(shown)}% were cancelled or
        more than 30 minutes late.
        {results.length > 1 && onTime(best) > onTime(worst) && (
          <>
            {" "}
            {BAND_LABELS[best.band]} is the most punctual time to travel ({onTime(best)}% on
            time) and {BAND_LABELS[worst.band]} the least ({onTime(worst)}%).
          </>
        )}
      </p>
      {results.length > 1 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-4 font-semibold">Time of day</th>
                <th className="py-2 pr-4 font-semibold">Score</th>
                <th className="py-2 pr-4 font-semibold">On time</th>
                <th className="py-2 pr-4 font-semibold">Cancelled or 30+ late</th>
                <th className="py-2 pr-4 font-semibold">Journey</th>
                <th className="py-2 font-semibold">Between trains</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.band} className="border-t border-slate-100 text-slate-700">
                  <th scope="row" className="whitespace-nowrap py-2 pr-4 font-semibold">
                    <Link
                      href={routePath(from.crs, to.crs, r.band)}
                      className="text-slate-900 hover:text-emerald-700 transition-colors"
                    >
                      {BAND_LABELS[r.band]}
                    </Link>
                  </th>
                  <td className="py-2 pr-4 font-bold" style={{ color: TIER_COLORS[tierFor(r.score)] }}>
                    {r.score}
                  </td>
                  <td className="py-2 pr-4">{onTime(r)}%</td>
                  <td className="py-2 pr-4">{disrupted(r)}%</td>
                  <td className="whitespace-nowrap py-2 pr-4">
                    {r.expectedMins !== undefined ? formatMins(r.expectedMins) : "–"}
                  </td>
                  <td className="whitespace-nowrap py-2">{formatMins(r.gapMins)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
