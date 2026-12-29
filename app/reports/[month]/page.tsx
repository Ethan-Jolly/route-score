import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import {
  getAvailableReportMonths,
  getMonthReport,
  isMonth,
  type MonthReport,
  type ReportOperator,
  type ReportRoute,
} from "@/lib/report";
import { TIER_COLORS, formatMonthLong, tierFor } from "@/lib/score";

// A closed month doesn't change; the newest one settles over a day or two.
export const revalidate = 21600;

interface Props {
  params: Promise<{ month: string }>;
}

async function load(props: Props): Promise<MonthReport | null> {
  const { month } = await props.params;
  if (!isMonth(month)) return null;
  return getMonthReport(month);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const report = await load(props);
  if (!report) return { title: "Report not found", robots: { index: false } };
  const name = formatMonthLong(report.month);
  const worst = report.worst[0];
  return {
    title: `Britain's best and worst commutes, ${name}`,
    description:
      `${Math.round(report.network.onTimePct)}% of weekday peak trains ran on time in ${name}` +
      (worst ? `. The worst route was ${worst.from.name} → ${worst.to.name}, scoring ${worst.score}/100` : "") +
      `. ${report.routesScored.toLocaleString("en-GB")} routes ranked.`,
    alternates: { canonical: `/reports/${report.month}` },
  };
}

export default async function MonthReportPage(props: Props) {
  const report = await load(props);
  if (!report) notFound();
  const months = await getAvailableReportMonths();
  const i = months.indexOf(report.month);
  const newer = i > 0 ? months[i - 1] : null;
  const older = i >= 0 && i < months.length - 1 ? months[i + 1] : null;
  const name = formatMonthLong(report.month);
  const prev = report.previous;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-12">
      <section className="pt-8 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          <Link href="/reports" className="hover:underline">
            Monthly report
          </Link>
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Britain&apos;s best and worst commutes, {name}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Every route we track with at least two weekday peak trains, scored
          out of 100 on {name}&apos;s trains alone (06:00–09:00 and
          16:00–19:00). {report.routesScored.toLocaleString("en-GB")} routes
          made the cut.
        </p>
      </section>

      {/* Headline figures */}
      <section className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Peak trains on time"
          value={`${Math.round(report.network.onTimePct)}%`}
          detail="arrived within 5 minutes"
          change={prev ? prev.now.onTimePct - prev.then.onTimePct : null}
          since={report.previous?.month ?? null}
          unit="pts"
        />
        <Stat
          label="Not cancelled or 30+ late"
          value={`${Math.round(report.network.reliabilityPct)}%`}
          detail="of peak trains"
          change={prev ? prev.now.reliabilityPct - prev.then.reliabilityPct : null}
          since={report.previous?.month ?? null}
          unit="pts"
        />
        <Stat
          label="Typical route score"
          value={`${report.network.score}/100`}
          detail={report.verdict}
          change={prev ? prev.now.score - prev.then.score : null}
          since={report.previous?.month ?? null}
          unit=""
        />
      </section>
      {report.yearAgo && (
        <p className="mt-3 text-xs text-slate-500">
          A year earlier, in {formatMonthLong(report.yearAgo.month)},{" "}
          {Math.round(report.yearAgo.then.onTimePct)}% of peak trains were on
          time, against {Math.round(report.yearAgo.now.onTimePct)}% this time, on
          the {report.yearAgo.routes.toLocaleString("en-GB")} routes we have for
          both.
        </p>
      )}

      {/* Best and worst */}
      <section className="mt-8 grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <RouteList
          title="Most reliable"
          accent="text-emerald-600"
          subtitle={`The ten best routes in ${name}`}
          routes={report.best}
        />
        <RouteList
          title="Least reliable"
          accent="text-red-600"
          subtitle={`The ten worst routes in ${name}`}
          routes={report.worst}
        />
      </section>

      {/* Movers */}
      {(report.improved.length > 0 || report.declined.length > 0) && report.previous && (
        <section className="mt-10 grid gap-x-8 gap-y-6 lg:grid-cols-2">
          <RouteList
            title="Most improved"
            accent="text-emerald-600"
            subtitle={`Biggest rise since ${formatMonthLong(report.previous.month)}`}
            routes={report.improved}
            showChange
          />
          <RouteList
            title="Biggest falls"
            accent="text-red-600"
            subtitle={`Biggest drop since ${formatMonthLong(report.previous.month)}`}
            routes={report.declined}
            showChange
          />
        </section>
      )}

      <AdSlot placement="leaderboard" variant={`report-${report.month}`} />

      {/* Operators */}
      {report.operators.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold text-slate-900">Operators, {name}</h2>
          <p className="text-xs text-slate-400">
            Each operator&apos;s routes pooled as one, on {name}&apos;s peak trains.
          </p>
          <ol className="mt-3 space-y-2">
            {report.operators.map((o, i) => (
              <OperatorRow key={o.slug} rank={i + 1} op={o} />
            ))}
          </ol>
        </section>
      )}

      <nav className="mt-10 flex items-center justify-between gap-4 border-t border-slate-200 pt-5 text-sm font-medium">
        {older ? (
          <Link href={`/reports/${older}`} className="text-slate-600 hover:text-emerald-700">
            ← {formatMonthLong(older)}
          </Link>
        ) : (
          <span />
        )}
        {newer ? (
          <Link href={`/reports/${newer}`} className="text-slate-600 hover:text-emerald-700">
            {formatMonthLong(newer)} →
          </Link>
        ) : (
          <Link href="/leaderboard" className="text-slate-600 hover:text-emerald-700">
            The leaderboard →
          </Link>
        )}
      </nav>

      <p className="mt-6 max-w-2xl text-xs text-slate-400">
        Scores use the same formula as every route page: 50% trains within 5
        minutes, 25% not cancelled or 30+ minutes late, 15% how late the late
        ones were and 10% frequency. A route counts only when all its peak
        hours are stored for the whole month, so earlier months cover fewer
        routes. Changes only compare routes we have in both months.
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  change,
  since,
  unit,
}: {
  label: string;
  value: string;
  detail: string;
  /** This month minus the previous one, unrounded. */
  change: number | null;
  since: string | null;
  unit: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
      {change !== null && since && (
        <p className="mt-2 text-xs text-slate-500">
          <Change value={change} unit={unit} /> on {formatMonthLong(since)}
        </p>
      )}
    </div>
  );
}

function Change({ value, unit }: { value: number; unit: string }) {
  const v = Math.round(value);
  if (v === 0) return <span className="font-semibold text-slate-500">No change</span>;
  const up = v > 0;
  return (
    <span className={`font-semibold tabular-nums ${up ? "text-emerald-700" : "text-red-600"}`}>
      {up ? "▲" : "▼"} {up ? "+" : "−"}
      {Math.abs(v)}
      {unit ? ` ${unit}` : ""}
    </span>
  );
}

function RouteList({
  title,
  subtitle,
  accent,
  routes,
  showChange = false,
}: {
  title: string;
  subtitle: string;
  accent: string;
  routes: ReportRoute[];
  showChange?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-3">
        <h2 className={`text-lg font-bold ${accent}`}>{title}</h2>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>
      {routes.length === 0 ? (
        <p className="text-sm text-slate-400">None this month.</p>
      ) : (
        <ol className="space-y-2">
          {routes.map((r, i) => (
            <li key={`${r.from.crs}-${r.to.crs}`}>
              <Link
                href={`/route/${r.from.crs}-${r.to.crs}`}
                prefetch={false}
                className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:shadow-md hover:border-slate-300 transition-all"
              >
                <span className="w-5 shrink-0 text-center text-sm font-semibold text-slate-300 tabular-nums">
                  {i + 1}
                </span>
                <ScoreBubble score={r.score} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {r.from.name} → {r.to.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-400 tabular-nums">
                    {Math.round(r.onTimePct)}% on time · about {r.trainsPerDay} peak
                    trains a day
                  </span>
                </span>
                {showChange && r.change !== null ? (
                  <span className="shrink-0 text-xs">
                    <Change value={r.change} unit="" />
                  </span>
                ) : (
                  <span className="text-slate-300 group-hover:text-slate-500 transition-colors" aria-hidden>
                    →
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function OperatorRow({ rank, op }: { rank: number; op: ReportOperator }) {
  return (
    <li>
      <Link
        href={`/operator/${op.slug}`}
        prefetch={false}
        className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:shadow-md hover:border-slate-300 transition-all"
      >
        <span className="w-6 shrink-0 text-center text-sm font-semibold text-slate-300 tabular-nums">
          {rank}
        </span>
        <ScoreBubble score={op.score} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900">{op.name}</span>
          <span className="mt-0.5 block text-xs text-slate-400 tabular-nums">
            {Math.round(op.onTimePct)}% on time · {op.routes} routes
          </span>
        </span>
        {op.change !== null && (
          <span className="shrink-0 text-xs">
            <Change value={op.change} unit="" />
          </span>
        )}
      </Link>
    </li>
  );
}

function ScoreBubble({ score }: { score: number }) {
  return (
    <span
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-bold text-white tabular-nums"
      style={{ background: TIER_COLORS[tierFor(score)] }}
    >
      {score}
    </span>
  );
}
