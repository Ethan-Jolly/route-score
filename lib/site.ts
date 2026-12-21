/** The site's name and the line that says what it is, wherever both appear. */
export const SITE_NAME = "CommuteScore";
export const STRAPLINE = "UK train routes scored out of 100";

/** The site's canonical origin, no trailing slash: what sitemaps, canonical
 * links and share cards point at. Set NEXT_PUBLIC_SITE_URL in production. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

/**
 * Who runs the site and how to reach them, for the privacy policy and terms
 * (UK GDPR needs the data controller named, and AdSense reviews for a contact
 * route). Set both in the Vercel project's environment variables before
 * applying for ads; until they are, the pages leave out the sentence naming
 * the operator and the email.
 */
export const OPERATOR_NAME = process.env.NEXT_PUBLIC_OPERATOR_NAME || null;
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || null;

/** When the privacy policy and terms last changed. Bump it when they do. */
export const LEGAL_UPDATED = "21 December 2026";
