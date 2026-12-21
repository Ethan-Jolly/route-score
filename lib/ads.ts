/**
 * Google AdSense settings. Everything is off until NEXT_PUBLIC_ADSENSE_CLIENT
 * (the "ca-pub-…" publisher id) is set: no script loads, ad slots render
 * nothing and /ads.txt is a 404, so the site looks exactly as before.
 *
 * Consent is handled by Google's own certified CMP (AdSense → Privacy &
 * messaging → "European regulations" message, which covers the UK). Google
 * serves it through the same AdSense tag, and it holds back personalised ads
 * until a visitor agrees. The message must be published in AdSense before ads
 * go live, or UK/EEA visitors get no consent prompt.
 *
 * Each slot id comes from an ad unit made in AdSense → Ads → By ad unit. A
 * slot whose id isn't set renders nothing.
 */
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT || null;

export const AD_SLOTS = {
  route: process.env.NEXT_PUBLIC_AD_SLOT_ROUTE || null,
  leaderboard: process.env.NEXT_PUBLIC_AD_SLOT_LEADERBOARD || null,
} as const;

export type AdPlacement = keyof typeof AD_SLOTS;

export const adsEnabled = ADSENSE_CLIENT !== null;
