/** Names crawlers give themselves: most have "bot", "crawler" or "spider" in
 * them somewhere (Googlebot, GPTBot, Reflectionbot); the rest are listed.
 * Cubot is a phone. */
const BOT_UA =
  /(?<!cu)bot\b|crawl|spider|slurp|externalagent|externalfetcher|externalhit|google-|mediapartners|headless|lighthouse|preview|python|curl|wget|axios|node-fetch|go-http|java\/|okhttp|scrapy/i;

/** Whether a request's User-Agent says it isn't a person. No User-Agent at all
 * counts as a bot. One pretending to be an ordinary browser gets through. */
export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !ua || BOT_UA.test(ua);
}
