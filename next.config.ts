import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next streams a dynamic page's metadata into <body> for any browser or bot
  // it thinks can cope, Googlebot included. Google ignores a canonical link
  // outside <head> (Search Console showed none for route pages in December
  // 2026), so make every request wait for its metadata.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
