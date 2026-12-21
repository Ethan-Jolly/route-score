import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Everything public may be crawled except the JSON API: a crawler calling
 * /api/route-score on an unstored route would start HSP fetches. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
