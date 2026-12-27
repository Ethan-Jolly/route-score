import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Everything public may be crawled except the JSON API: a crawler calling
 * /api/route-score on an unstored route would start HSP fetches. The
 * connection builder and compare pages are also off limits once they have
 * stations picked: there are far too many combinations, none of them indexed,
 * and in December 2026 GPTBot was loading ~2 a second. The plain /connection
 * and /compare pages can still be crawled. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/connection?", "/compare?"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
