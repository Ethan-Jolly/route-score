"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { searchStations } from "@/lib/stations";
import { BAND_LABELS } from "@/lib/score";
import type { Station, TimeBand } from "@/lib/types";
import { useKnownRoutes } from "./useKnownRoutes";
import { routePath } from "@/lib/urls";

const BANDS: TimeBand[] = ["am-peak", "pm-peak", "off-peak"];

const BAND_HINTS: Record<TimeBand, string> = {
  "am-peak": "06:00–09:00",
  "pm-peak": "16:00–19:00",
  "off-peak": "09:00–16:00",
};

export function StationField({
  label,
  placeholder,
  selected,
  onSelect,
  autoFocus,
  options,
  optionsLabel,
  allowUnlisted = true,
  codeOf = (s) => s.crs,
}: {
  label: string;
  placeholder: string;
  selected: Station | null;
  onSelect: (s: Station | null) => void;
  autoFocus?: boolean;
  /** The stations that make a known route with the other field's choice.
   * When given, they are all this field offers, listed before any typing. */
  options?: Station[] | null;
  /** Heading for that list, e.g. "Direct from Brighton". */
  optionsLabel?: string;
  /** Offer every station when the typed name matches none of `options`.
   * Off when only those stations can work, e.g. Tube stations. */
  allowUnlisted?: boolean;
  /** The short code shown beside each name. */
  codeOf?: (s: Station) => string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const pool = options && options.length > 0 ? options : null;
  const typed = query.trim() !== "";
  const known = !open || !pool ? [] : typed ? searchStations(query, 8, pool) : pool;
  // The list of routes isn't the whole network, so a name that matches none
  // of them can still be looked up — it just hasn't been scored yet.
  const unlisted = open && known.length === 0 && allowUnlisted;
  const results = unlisted ? searchStations(query) : known;
  const heading = !pool
    ? null
    : unlisted
      ? results.length > 0
        ? "No route scored yet, but you can try one"
        : null
      : optionsLabel;

  useEffect(() => {
    listRef.current?.children[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function choose(s: Station) {
    onSelect(s);
    setQuery("");
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative flex-1">
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
        {label}
      </label>
      {selected ? (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm font-medium text-slate-900 hover:border-slate-400 flex items-center justify-between gap-2"
        >
          <span>
            {selected.name}{" "}
            <span className="text-slate-400 font-mono text-xs">{codeOf(selected)}</span>
          </span>
          <span className="text-slate-300 text-xs" aria-hidden>✕</span>
        </button>
      ) : (
        <input
          autoFocus={autoFocus}
          data-station-input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setHighlighted(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlighted((h) => Math.min(h + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlighted((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter" && results[highlighted]) {
              e.preventDefault();
              choose(results[highlighted]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
        />
      )}
      {open && results.length > 0 && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
          {heading && (
            <p className="border-b border-slate-100 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {heading}
            </p>
          )}
          <ul ref={listRef} className="max-h-64 overflow-y-auto">
          {results.map((s, i) => (
            <li key={s.crs}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(s)}
                onMouseEnter={() => setHighlighted(i)}
                className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between ${
                  i === highlighted ? "bg-emerald-50 text-emerald-900" : "text-slate-700"
                }`}
              >
                <span>{s.name}</span>
                <span className="font-mono text-xs text-slate-400">{codeOf(s)}</span>
              </button>
            </li>
          ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function StationSearch({
  initialBand = "am-peak",
  initialFrom = null,
  autoFocus = true,
}: {
  initialBand?: TimeBand;
  initialFrom?: Station | null;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [from, setFrom] = useState<Station | null>(initialFrom);
  const [to, setTo] = useState<Station | null>(null);
  const [band, setBand] = useState<TimeBand>(initialBand);
  const [loading, setLoading] = useState(false);
  const fromRoutes = useKnownRoutes(from);
  const toRoutes = useKnownRoutes(to);

  const ready = from && to && from.crs !== to.crs;
  // One station on its own opens that station's page of every route.
  const single = from && !to ? from : to && !from ? to : null;

  function swap() {
    setFrom(to);
    setTo(from);
  }

  function go() {
    if (ready) {
      setLoading(true);
      router.push(routePath(from.crs, to.crs, band));
    } else if (single) {
      setLoading(true);
      router.push(
        `/station/${single.crs}?band=${band}&dir=${single === from ? "from" : "to"}`
      );
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col sm:flex-row gap-3">
        <StationField
          label="From"
          placeholder="e.g. Brighton"
          selected={from}
          onSelect={setFrom}
          autoFocus={autoFocus}
          options={toRoutes?.origins}
          optionsLabel={to ? `Direct to ${to.name}` : undefined}
        />
        <button
          type="button"
          onClick={swap}
          disabled={!from && !to}
          aria-label="Swap from and to"
          title="Swap from and to"
          className="-my-1.5 flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full border border-slate-200 text-slate-500 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:border-transparent disabled:text-slate-300 disabled:hover:bg-transparent transition-colors sm:my-0 sm:mb-[5px] sm:self-end"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="rotate-90 sm:rotate-0"
            aria-hidden
          >
            <path d="M2 5.5h11M10.5 3 13 5.5 10.5 8M14 10.5H3M5.5 8 3 10.5 5.5 13" />
          </svg>
        </button>
        <StationField
          label="To"
          placeholder="e.g. London Bridge"
          selected={to}
          onSelect={setTo}
          options={fromRoutes?.destinations}
          optionsLabel={from ? `Direct from ${from.name}` : undefined}
        />
      </div>

      <div className="mt-4">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          When do you travel?
        </span>
        <div className="grid grid-cols-3 gap-2">
          {BANDS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBand(b)}
              className={`rounded-lg border px-2 py-2 text-sm font-medium transition-colors ${
                band === b
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              {BAND_LABELS[b]}
              <span
                className={`block text-[10px] font-normal ${
                  band === b ? "text-slate-300" : "text-slate-400"
                }`}
              >
                {BAND_HINTS[b]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={go}
        disabled={!(ready || single) || loading}
        className="mt-4 w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        {loading
          ? single
            ? "Loading station…"
            : "Loading route…"
          : single
            ? `See every route ${single === from ? "from" : "to"} ${single.name}`
            : "Show the score"}
      </button>
      <p className="mt-2 text-center text-xs text-slate-400">
        Or pick just one station to see every route we&apos;ve scored there.
      </p>
    </div>
  );
}
