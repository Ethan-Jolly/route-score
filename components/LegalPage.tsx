import { CONTACT_EMAIL, LEGAL_UPDATED } from "@/lib/site";

/** Shared layout for the privacy policy and terms: plain, readable prose. */
export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article
      className={
        "mx-auto max-w-2xl px-4 pt-8 pb-16 text-sm leading-relaxed text-slate-700 " +
        "[&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-slate-900 " +
        "[&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 " +
        "[&_a]:font-medium [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2"
      }
    >
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
      <p className="!mt-1 text-xs text-slate-400">Last updated {LEGAL_UPDATED}</p>
      <div className="mt-4">{intro}</div>
      {children}
    </article>
  );
}

/** "email us at …" where an address is set, a neutral fallback where not. */
export function ContactLine() {
  return CONTACT_EMAIL ? (
    <>
      email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    </>
  ) : (
    <>contact us using the details on this page</>
  );
}
