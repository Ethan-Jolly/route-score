"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ADSENSE_CLIENT, AD_SLOTS, type AdPlacement } from "@/lib/ads";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * One responsive display ad, set apart from the route data and labelled, so
 * it can't be taken for National Rail or TfL content. The box keeps a fixed
 * minimum height whether or not an ad fills it, so the page doesn't jump when
 * one loads. Renders nothing until AdSense and this placement's slot are set.
 */
export function AdSlot({
  placement,
  variant = "",
}: {
  placement: AdPlacement;
  /** What else makes this a different page at the same path (time band, tab). */
  variant?: string;
}) {
  const slot = AD_SLOTS[placement];
  if (!ADSENSE_CLIENT || !slot) return null;
  return <AdUnit client={ADSENSE_CLIENT} slot={slot} variant={variant} />;
}

function AdUnit({
  client,
  slot,
  variant,
}: {
  client: string;
  slot: string;
  variant: string;
}) {
  // A fresh <ins> per page: AdSense fills each element once, so client-side
  // navigation (or switching time band) needs a new one to get a new ad.
  const pathname = usePathname();
  return (
    <aside
      aria-label="Advertisement"
      className="mt-8 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-3"
    >
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400">
        Advertisement
      </p>
      <AdIns key={`${pathname}|${variant}`} client={client} slot={slot} />
    </aside>
  );
}

function AdIns({ client, slot }: { client: string; slot: string }) {
  const ref = useRef<HTMLModElement>(null);
  useEffect(() => {
    if (!ref.current || ref.current.dataset.adsbygoogleStatus) return;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Blocked by an ad blocker or not loaded yet: leave the box empty.
    }
  }, []);
  return (
    <ins
      ref={ref}
      className="adsbygoogle block min-h-[100px] w-full sm:min-h-[90px]"
      data-ad-client={client}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
}
