import { ADSENSE_CLIENT } from "@/lib/ads";

/**
 * /ads.txt: declares Google as authorised to sell this site's ad space, which
 * AdSense checks for. Built from the publisher id so it can't drift out of
 * step with the ad tag; a 404 while ads are off.
 */
export function GET() {
  if (!ADSENSE_CLIENT) return new Response("Not found", { status: 404 });
  const pub = ADSENSE_CLIENT.replace(/^ca-/, "");
  return new Response(`google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
