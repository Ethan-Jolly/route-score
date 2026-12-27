import type { TimeBand } from "./types";

/** Bands in the order a route's main page prefers them. */
export const BANDS: TimeBand[] = ["am-peak", "pm-peak", "off-peak"];

/**
 * The address of one band of a route: what every link on the site uses. A
 * route page also answers to `?band=` and lower-case codes, but linking to
 * those would show search engines several addresses for one page. AM peak is
 * the default band, so it gets the short form.
 */
export function routePath(from: string, to: string, band: TimeBand): string {
  const pair = `${from.toUpperCase()}-${to.toUpperCase()}`;
  return band === "am-peak" ? `/route/${pair}` : `/route/${pair}-${band}`;
}

/**
 * The one page search engines should know a route by, which every band of it
 * points to as canonical and the sitemap lists: AM peak, or the first band
 * that has trains when AM peak has none. Every band's page compares all
 * three, so the main page answers for the others.
 */
export function canonicalRoutePath(from: string, to: string, withTrains: TimeBand[]): string {
  return routePath(from, to, BANDS.find((b) => withTrains.includes(b)) ?? "am-peak");
}
