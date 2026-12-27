import Link from "next/link";
import { getBusiestFrom } from "@/lib/related";
import { stationByCrs } from "@/lib/stations";
import { routePath } from "@/lib/urls";
import type { Station, TimeBand } from "@/lib/types";

const SHOWN = 8;

/** The way back, and the busiest other routes from the same station. */
export async function RelatedRoutes({
  from,
  to,
  band,
}: {
  from: Station;
  to: Station;
  band: TimeBand;
}) {
  const busiest = await getBusiestFrom(from.crs, band).catch(() => []);
  const others = busiest.filter((r) => r.to !== to.crs && stationByCrs(r.to)).slice(0, SHOWN);
  // Someone who goes out in the morning peak comes back in the evening one.
  const backBand: TimeBand =
    band === "am-peak" ? "pm-peak" : band === "pm-peak" ? "am-peak" : band;

  return (
    <section className="rise-in-delay-3 mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">
        Other train routes from {from.name}
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        Coming back?{" "}
        <Link
          href={routePath(to.crs, from.crs, backBand)}
          prefetch={false}
          className="font-medium text-emerald-700 hover:underline"
        >
          {to.name} to {from.name} trains
        </Link>
      </p>
      {others.length > 0 && (
        <ul className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {others.map((r) => (
            <li key={r.to} className="flex items-baseline justify-between gap-3">
              <Link
                href={routePath(r.from, r.to, band)}
                prefetch={false}
                className="min-w-0 truncate text-slate-700 hover:text-emerald-700 transition-colors"
              >
                {from.name} to {stationByCrs(r.to)?.name}
              </Link>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">
                {Math.round(r.onTimePct)}% on time
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm">
        <Link
          href={`/station/${from.crs}`}
          prefetch={false}
          className="font-medium text-emerald-700 hover:underline"
        >
          Every route from {from.name}
        </Link>
      </p>
    </section>
  );
}
