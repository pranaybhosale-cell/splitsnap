"use client";

import React, { useEffect, useState } from "react";
import {
  Car,
  Check,
  Moon,
  Plane,
  ReceiptText,
  RotateCcw,
  Share2,
  Sun,
  UserPlus,
  X,
} from "lucide-react";
import {
  AUTO_SAMPLE,
  CANTEEN_SAMPLE,
  EMPTY_BILL_STATE,
  GOA_TRIP_SAMPLE,
} from "@/lib/samples";
import {
  STORAGE_KEY,
  buildShareUrl,
  decodeStateFromHash,
} from "@/lib/shareState";
import {
  CURRENCIES,
  PERSON_COLORS,
  type CurrencyCode,
  type RickshawRide,
  type SplitSnapState,
} from "@/lib/types";
import { ReceiptSplitView } from "./ReceiptSplitView";
import { RickshawSplitView } from "./RickshawSplitView";
import { TripSettleView } from "./TripSettleView";

const THEME_KEY = "splitsnap:theme";

export function SplitSnapApp() {
  const [state, setState] = useState<SplitSnapState>(CANTEEN_SAMPLE);
  const [hydrated, setHydrated] = useState(false);
  const [dark, setDark] = useState(true);
  const [newPersonName, setNewPersonName] = useState("");
  const [shareCopied, setShareCopied] = useState(false);

  // Hydrate theme (default sleek dark mode if unset)
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      const useDark =
        savedTheme === "dark"
          ? true
          : savedTheme === "light"
            ? false
            : window.matchMedia?.("(prefers-color-scheme: light)").matches
              ? false
              : true;
      setDark(useDark);
      document.documentElement.classList.toggle("dark", useDark);
    } catch {
      document.documentElement.classList.add("dark");
    }
  }, []);

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem(THEME_KEY, next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Hydrate app state from URL hash (shared link) first, then localStorage
  useEffect(() => {
    const fromHash = decodeStateFromHash(window.location.hash);
    if (fromHash) {
      setState({
        ...fromHash,
        currency: "INR",
        rickshawRides: fromHash.rickshawRides ?? [],
      });
      setHydrated(true);
      return;
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SplitSnapState>;
        if (
          parsed.version === 1 &&
          Array.isArray(parsed.people) &&
          Array.isArray(parsed.items) &&
          Array.isArray(parsed.tripExpenses) &&
          parsed.extras
        ) {
          setState({
            ...(parsed as SplitSnapState),
            currency: "INR",
            rickshawRides: parsed.rickshawRides ?? [],
          });
        }
      }
    } catch {
      // ignore corrupted localStorage
    }
    setHydrated(true);
  }, []);

  // Persist to localStorage after hydration
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state, hydrated]);

  const handleAddPerson = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    const color = PERSON_COLORS[state.people.length % PERSON_COLORS.length];
    const nextPerson = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      color,
    };
    setState((prev) => ({ ...prev, people: [...prev.people, nextPerson] }));
    setNewPersonName("");
  };

  const handleRemovePerson = (personId: string) => {
    if (state.people.length <= 1) return;
    setState((prev) => ({
      ...prev,
      people: prev.people.filter((p) => p.id !== personId),
      items: prev.items.map((item) => ({
        ...item,
        sharedBy: item.sharedBy.filter((id) => id !== personId),
      })),
      tripExpenses: prev.tripExpenses.map((exp) => ({
        ...exp,
        splitAmong: exp.splitAmong.filter((id) => id !== personId),
      })),
      rickshawRides: (prev.rickshawRides ?? []).map((ride) => ({
        ...ride,
        riders: ride.riders.filter((r) => r.personId !== personId),
      })),
    }));
  };

  const handleSendRideToTrip = (ride: RickshawRide) => {
    setState((prev) => ({
      ...prev,
      tripExpenses: [
        {
          id: `ride-trip-${Date.now()}`,
          title: `Auto: ${ride.route}`,
          amount: ride.fare,
          paidBy: ride.paidBy,
          splitAmong: ride.riders.map((r) => r.personId),
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...prev.tripExpenses,
      ],
    }));
  };

  const handleCopyShareLink = async () => {
    try {
      const url = buildShareUrl(state);
      window.history.replaceState(null, "", url);
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const loadPreset = (preset: SplitSnapState) => {
    setState({ ...preset, rickshawRides: preset.rickshawRides ?? [] });
    if (window.location.hash) {
      window.history.replaceState(
        null,
        "",
        window.location.origin + window.location.pathname
      );
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      {/* Subtle Ambient Gradient Glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 -z-0 h-80 bg-[radial-gradient(ellipse_at_20%_0%,rgba(16,185,129,0.12),transparent_55%),radial-gradient(ellipse_at_80%_0%,rgba(245,158,11,0.10),transparent_50%)] dark:bg-[radial-gradient(ellipse_at_20%_0%,rgba(16,185,129,0.16),transparent_55%),radial-gradient(ellipse_at_80%_0%,rgba(245,158,11,0.10),transparent_50%)]" />

      {/* Glass Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl dark:border-slate-800/80 dark:bg-slate-950/75">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg leading-tight font-extrabold tracking-tight text-slate-900 dark:text-white">
                SplitSnap
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Canteen, shared auto &amp; hostel trip splits
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Currency badge locked to INR */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              ₹ INR
            </div>

            {/* Dark / Light Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-slate-800"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Share Link */}
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500"
            >
              {shareCopied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied!
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-4 px-4 py-5 sm:px-6 sm:py-6">
        {/* Friendly 3-Mode Pill Switcher + Quick Presets */}
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-3 shadow-sm backdrop-blur-xs md:flex-row md:items-center dark:border-slate-800 dark:bg-slate-900/90">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1 sm:inline-flex dark:bg-slate-950/80">
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, mode: "receipt" }))}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                state.mode === "receipt"
                  ? "bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-1 dark:ring-emerald-500/30"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <ReceiptText className="h-4 w-4" />
              Bill Split
            </button>
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, mode: "rickshaw" }))}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                state.mode === "rickshaw"
                  ? "bg-white text-amber-700 shadow-sm dark:bg-amber-500/15 dark:text-amber-300 dark:ring-1 dark:ring-amber-500/30"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Car className="h-4 w-4" />
              Auto / Cab
            </button>
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, mode: "trip" }))}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                state.mode === "trip"
                  ? "bg-white text-sky-700 shadow-sm dark:bg-sky-500/15 dark:text-sky-300 dark:ring-1 dark:ring-sky-500/30"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Plane className="h-4 w-4" />
              Trip Settle
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Try:
            </span>
            <button
              type="button"
              onClick={() => loadPreset(CANTEEN_SAMPLE)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Canteen &amp; Chai
            </button>
            <button
              type="button"
              onClick={() => loadPreset(AUTO_SAMPLE)}
              className="rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
            >
              Auto Split
            </button>
            <button
              type="button"
              onClick={() => loadPreset(GOA_TRIP_SAMPLE)}
              className="rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
            >
              Hostel Trip
            </button>
            <button
              type="button"
              onClick={() => loadPreset(EMPTY_BILL_STATE)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400 dark:hover:text-slate-200"
              title="Start blank"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          </div>
        </div>

        {/* Who's In? Group Bar + Title */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
              Who&apos;s in? ({state.people.length})
            </span>
            {state.people.map((person) => (
              <span
                key={person.id}
                className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2 pl-2.5 text-xs font-semibold text-white shadow-xs ring-1 ring-white/15"
                style={{ backgroundColor: person.color }}
              >
                {person.name}
                {state.people.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePerson(person.id)}
                    className="rounded-full p-0.5 transition hover:bg-black/25"
                    aria-label={`Remove ${person.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            ))}

            <form
              onSubmit={handleAddPerson}
              className="inline-flex items-center gap-1.5"
            >
              <input
                type="text"
                placeholder="Add friend..."
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                className="w-28 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-32 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              >
                <UserPlus className="h-3 w-3" />
                Add
              </button>
            </form>
          </div>

          <input
            type="text"
            value={state.title}
            onChange={(e) =>
              setState((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="Name this split..."
            className="w-full rounded-xl border border-transparent bg-slate-50 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:border-slate-200 focus:border-emerald-500 focus:bg-white focus:outline-none sm:w-52 sm:text-right dark:bg-slate-950/70 dark:text-slate-100 dark:hover:border-slate-700 dark:focus:bg-slate-950"
            aria-label="Split title"
          />
        </div>

        {/* Active Mode View */}
        {state.mode === "receipt" ? (
          <ReceiptSplitView
            title={state.title}
            currency={state.currency}
            upiId={state.upiId}
            payeeName={state.payeeName}
            people={state.people}
            items={state.items}
            extras={state.extras}
            onChangeItems={(items) => setState((prev) => ({ ...prev, items }))}
            onChangeExtras={(extras) => setState((prev) => ({ ...prev, extras }))}
            onChangeUpiId={(upiId) => setState((prev) => ({ ...prev, upiId }))}
            onChangePayeeName={(payeeName) =>
              setState((prev) => ({ ...prev, payeeName }))
            }
            onChangeCurrency={(currency) =>
              setState((prev) => ({ ...prev, currency }))
            }
          />
        ) : state.mode === "rickshaw" ? (
          <RickshawSplitView
            currency={state.currency}
            upiId={state.upiId}
            payeeName={state.payeeName}
            people={state.people}
            rides={state.rickshawRides ?? []}
            onChangeRides={(rickshawRides) =>
              setState((prev) => ({ ...prev, rickshawRides }))
            }
            onSendRideToTrip={handleSendRideToTrip}
          />
        ) : (
          <TripSettleView
            title={state.title}
            currency={state.currency}
            upiId={state.upiId}
            payeeName={state.payeeName}
            people={state.people}
            expenses={state.tripExpenses}
            onChangeExpenses={(tripExpenses) =>
              setState((prev) => ({ ...prev, tripExpenses }))
            }
          />
        )}

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
          <p>
            <strong className="text-slate-700 dark:text-slate-200">
              SplitSnap
            </strong>{" "}
            — Made for everyday canteen bills, shared autos &amp; hostel trips.
          </p>
          <p>No login · Exact rounding · WhatsApp &amp; UPI ready</p>
        </footer>
      </main>
    </div>
  );
}
