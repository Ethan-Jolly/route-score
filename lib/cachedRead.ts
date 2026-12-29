/**
 * Database reads kept in Vercel's data cache for a few hours, so a crawler
 * walking the site doesn't query (and keep awake) the database for every page.
 * Stored months only move with the ingest, so a few hours behind is fine.
 *
 * Two things unstable_cache doesn't do by itself:
 * - `keep` decides whether a value may be cached. A route still being filled
 *   must be read fresh, because its page refreshes as each month lands.
 * - values are gzipped: cache usage is counted in 8 KB units, and a year of a
 *   route's hours is about 35 KB of very repetitive JSON.
 *
 * A read that throws is never cached.
 */

import { gunzipSync, gzipSync } from "node:zlib";
import { unstable_cache } from "next/cache";

export const DATA_CACHE_SECONDS = 6 * 3600;

/** Carries a value out of the cached function without it being stored. */
class NotKept extends Error {
  constructor(readonly value: unknown) {
    super("not cached: still being filled");
  }
}

export function cachedRead<A extends unknown[], T>(
  name: string,
  read: (...args: A) => Promise<T>,
  keep: (value: T) => boolean = () => true
): (...args: A) => Promise<T> {
  const cached = unstable_cache(
    async (...args: A): Promise<string> => {
      const value = await read(...args);
      if (!keep(value)) throw new NotKept(value);
      return gzipSync(JSON.stringify(value)).toString("base64");
    },
    [name],
    { revalidate: DATA_CACHE_SECONDS }
  );
  return async (...args: A): Promise<T> => {
    let packed: string;
    try {
      packed = await cached(...args);
    } catch (e) {
      if (e instanceof NotKept) return e.value as T;
      throw e;
    }
    return JSON.parse(gunzipSync(Buffer.from(packed, "base64")).toString("utf8")) as T;
  };
}
