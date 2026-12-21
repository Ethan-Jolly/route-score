import Link from "next/link";
import type { Metadata } from "next";
import { getAvailableReportMonths, getMonthReport } from "@/lib/report";
import { formatMonthLong } from "@/lib/score";

export const metadata: Metadata = {
  title: "Monthly reports: Britain's best and worst commutes",
  description:
    "Every month, every UK rail route we track ranked on that month's peak-time trains: the best, the worst, the biggest movers and the operators.",
  alternates: { canonical: "/reports" },
};

export const revalidate = 21600;

export default async function ReportsPage() {
  const months = await getAvailableReportMonths();
  const latest = months[0] ? await getMonthReport(months[0]) : null;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-12">
      <section className="pt-8 pb-5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Monthly reports
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Each month, every route we track ranked on that month&apos;s weekday
          peak trains: the most and least reliable, the biggest movers, and
          how each operator did.
        </p>
      </section>

      {!latest ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-500">
          The first report appears once a whole month of data is stored.
        </p>
      ) : (
        <>
          <Link
            href={`/reports/${latest.month}`}
            className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:shadow-md hover:border-slate-300 transition-all"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Latest
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              {formatMonthLong(latest.month)}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {Math.round(latest.network.onTimePct)}% of peak trains on time
              {latest.worst[0] && (
                <>
                  . Worst route: {latest.worst[0].from.name} →{" "}
                  {latest.worst[0].to.name} ({latest.worst[0].score}/100)
                </>
              )}
              .
            </p>
            <p className="mt-3 text-sm font-semibold text-emerald-700">Read the report →</p>
          </Link>

          {months.length > 1 && (
            <ul className="mt-6 grid gap-2 sm:grid-cols-2">
              {months.slice(1).map((m) => (
                <li key={m}>
                  <Link
                    href={`/reports/${m}`}
                    prefetch={false}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:border-slate-300 hover:shadow-sm transition-all"
                  >
                    {formatMonthLong(m)}
                    <span className="text-slate-300" aria-hidden>
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className="mt-8 text-xs text-slate-400">
        Want the long view? The{" "}
        <Link href="/leaderboard" className="underline hover:text-slate-600">
          leaderboard
        </Link>{" "}
        ranks routes on the past twelve months, and every route page shows its
        score month by month.
      </p>
    </div>
  );
}
