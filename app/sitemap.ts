import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { dbConfigured, getSitemapRoutes } from "@/lib/db";
import { hspConfigured } from "@/lib/hsp";
import { scoreWindow } from "@/lib/provider";
import { getOperatorCards } from "@/lib/operators";
import { getAvailableReportMonths } from "@/lib/report";
import { canonicalRoutePath } from "@/lib/urls";
import { stationByCrs } from "@/lib/stations";
import { comparableMonths } from "@/lib/window";

// Rebuilt daily: new routes appear as the ingest stores them.
export const revalidate = 86400;

/**
 * How many routes to list, busiest first. The site is new to Google, so point
 * it at the routes most people travel rather than thousands at once; the rest
 * can still be found through links. Raise this as the listed ones get indexed
 * (Search Console → Pages). December 2026.
 */
const ROUTE_LIMIT = 500;

/**
 * Every page worth finding in search: the fixed pages, each monthly report,
 * each operator, the busiest routes (one main page each, not one per band)
 * and the stations on them. Routes with nothing stored are left out, since a
 * crawler would only see a loading screen.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = (path: string) => `${SITE_URL}${path}`;

  const pages: MetadataRoute.Sitemap = [
    { url: url("/"), changeFrequency: "daily", priority: 1 },
    { url: url("/leaderboard"), changeFrequency: "daily", priority: 0.9 },
    { url: url("/leaderboard?scope=london"), changeFrequency: "daily", priority: 0.8 },
    { url: url("/reports"), changeFrequency: "monthly", priority: 0.9 },
    { url: url("/operators"), changeFrequency: "daily", priority: 0.8 },
    { url: url("/map"), changeFrequency: "weekly", priority: 0.7 },
    { url: url("/connection"), changeFrequency: "monthly", priority: 0.5 },
    { url: url("/privacy"), changeFrequency: "yearly", priority: 0.1 },
    { url: url("/terms"), changeFrequency: "yearly", priority: 0.1 },
  ];

  if (!hspConfigured() || !dbConfigured()) return pages;

  // Months nearly every route has: over the full window, routes missing half
  // their months would look half as busy as they are.
  const comparable = (await comparableMonths()).all;
  const [routes, operators, months] = await Promise.all([
    getSitemapRoutes(comparable.length > 0 ? comparable : scoreWindow().periods),
    getOperatorCards(),
    getAvailableReportMonths(),
  ]);

  for (const m of months) {
    pages.push({ url: url(`/reports/${m}`), changeFrequency: "yearly", priority: 0.8 });
  }
  for (const op of operators) {
    pages.push({ url: url(`/operator/${op.slug}`), changeFrequency: "weekly", priority: 0.7 });
  }

  const stations = new Set<string>();
  const known = routes.filter((r) => stationByCrs(r.from) && stationByCrs(r.to));
  for (const r of known.slice(0, ROUTE_LIMIT)) {
    stations.add(r.from);
    stations.add(r.to);
    const bands = [
      r.amPeak && ("am-peak" as const),
      r.pmPeak && ("pm-peak" as const),
      r.offPeak && ("off-peak" as const),
    ].filter((b) => b !== false);
    pages.push({
      url: url(canonicalRoutePath(r.from, r.to, bands)),
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }
  for (const crs of [...stations].sort()) {
    pages.push({ url: url(`/station/${crs}`), changeFrequency: "weekly", priority: 0.5 });
  }

  return pages;
}
