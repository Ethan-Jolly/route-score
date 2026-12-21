import type { TimeBand } from "./types";

/**
 * The one address search engines should know a route page by. A route page
 * answers to several (`?band=`, the band in the slug, lower-case codes); this
 * is the form the sitemap lists and every variant points to as canonical.
 * AM peak is the default band, so it gets the short form.
 */
export function canonicalRoutePath(from: string, to: string, band: TimeBand): string {
  const pair = `${from.toUpperCase()}-${to.toUpperCase()}`;
  return band === "am-peak" ? `/route/${pair}` : `/route/${pair}-${band}`;
}
