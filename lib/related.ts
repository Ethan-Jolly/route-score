/** The other routes worth linking to from a route page. */

import { unstable_cache } from "next/cache";
import { dbConfigured, ensureSchema, getBusiestDepartures } from "./db";
import { hspConfigured } from "./hsp";
import { getStationRoutes, scoreWindow } from "./provider";
import { BAND_HOURS } from "./score";
import type { TimeBand } from "./types";

export interface RelatedRoute {
  from: string;
  to: string;
  onTimePct: number;
}

/** Enough to fill the list once the current route is taken out. */
const KEPT = 9;

/** Busiest departures of one station in one band. A station's list is shared
 * by every route page out of it and only moves with the daily ingest. A DB
 * failure throws, so it isn't cached as "no routes". */
export const getBusiestFrom = unstable_cache(
  async (crs: string, band: TimeBand): Promise<RelatedRoute[]> => {
    if (!hspConfigured()) {
      const { departures } = await getStationRoutes(crs, band);
      return [...departures]
        .sort((a, b) => b.totalTrains - a.totalTrains)
        .slice(0, KEPT)
        .map((r) => ({ from: r.from.crs, to: r.to.crs, onTimePct: r.onTimePct }));
    }
    if (!dbConfigured()) return [];
    await ensureSchema();
    const rows = await getBusiestDepartures(crs, scoreWindow().periods, BAND_HOURS[band], KEPT);
    return rows.map((r) => ({
      from: r.from,
      to: r.to,
      onTimePct: (r.within5 / r.trains) * 100,
    }));
  },
  ["busiest-from-v1"],
  { revalidate: 86400 }
);
