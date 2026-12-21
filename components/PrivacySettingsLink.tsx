"use client";

import { adsEnabled } from "@/lib/ads";

declare global {
  interface Window {
    googlefc?: {
      callbackQueue?: unknown[];
      showRevocationMessage?: () => void;
    };
  }
}

/**
 * Reopens Google's consent message so a visitor can change or withdraw their
 * ad choices at any time (UK GDPR: as easy to withdraw as to give). Only shown
 * when ads are on, since there's nothing to consent to otherwise.
 */
export function PrivacySettingsLink({ className }: { className?: string }) {
  if (!adsEnabled) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        const fc = (window.googlefc = window.googlefc || {});
        (fc.callbackQueue = fc.callbackQueue || []).push(() =>
          window.googlefc?.showRevocationMessage?.()
        );
      }}
    >
      Privacy settings
    </button>
  );
}
