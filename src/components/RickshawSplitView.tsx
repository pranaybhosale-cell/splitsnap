"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Car,
  Check,
  Copy,
  Plus,
  QrCode,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { allocateProportionally, toCents } from "@/lib/splitBill";
import { formatMoney } from "@/lib/upi";
import {
  CURRENCIES,
  type CurrencyCode,
  type Person,
  type RickshawRide,
} from "@/lib/types";
import { QrPayModal } from "./QrPayModal";

interface RickshawSplitViewProps {
  currency: CurrencyCode;
  upiId: string;
  payeeName: string;
  people: Person[];
  rides: RickshawRide[];
  onChangeRides: (rides: RickshawRide[]) => void;
  onSendRideToTrip: (ride: RickshawRide) => void;
}

const QUICK_ROUTES = [
  { label: "Station ↔ College", fare: 80 },
  { label: "Hostel ↔ Metro", fare: 60 },
  { label: "Mall / Movie", fare: 140 },
  { label: "Late-Night Cab", fare: 280 },
];

const WEIGHT_OPTIONS = [
  { value: 0.5, label: "Half" },
  { value: 1, label: "Full" },
  { value: 1.5, label: "Extra" },
];

export function RickshawSplitView({
  currency,
  upiId,
  payeeName,
  people,
  rides,
  onChangeRides,
  onSendRideToTrip,
}: RickshawSplitViewProps) {
  const [route, setRoute] = useState("");
  const [fareInput, setFareInput] = useState("");
  const [paidBy, setPaidBy] = useState(people[0]?.id ?? "");
  const [splitStyle, setSplitStyle] = useState<"equal" | "dropoff">("equal");
  const [riderWeights, setRiderWeights] = useState<Record<string, number>>(() =>
    Object.fromEntries(people.map((p) => [p.id, 1]))
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sentTripId, setSentTripId] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<{
    payerName: string;
    toName: string;
    amountCents: number;
    note: string;
  } | null>(null);

  const currencySymbol = CURRENCIES[currency].symbol;
  const personMap = useMemo(
    () => new Map(people.map((p) => [p.id, p])),
    [people]
  );

  const validPaidBy = personMap.has(paidBy) ? paidBy : (people[0]?.id ?? "");
  const fareCents = Math.max(0, toCents(parseFloat(fareInput || "0") || 0));

  const activeRiders = useMemo(() => {
    return people
      .filter((p) => (riderWeights[p.id] ?? 1) > 0)
      .map((p) => ({
        person: p,
        weight: splitStyle === "equal" ? 1 : (riderWeights[p.id] ?? 1),
      }));
  }, [people, riderWeights, splitStyle]);

  const liveShares = useMemo(() => {
    const shares = allocateProportionally(
      fareCents,
      activeRiders.map((r) => r.weight)
    );
    return activeRiders.map((r, idx) => ({
      ...r,
      shareCents: shares[idx] ?? 0,
    }));
  }, [fareCents, activeRiders]);

  const toggleRider = (personId: string) => {
    setRiderWeights((prev) => {
      const current = prev[personId] ?? 1;
      return { ...prev, [personId]: current > 0 ? 0 : 1 };
    });
  };

  const setWeight = (personId: string, weight: number) => {
    setRiderWeights((prev) => ({ ...prev, [personId]: weight }));
  };

  const handleSaveRide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!route.trim() || fareCents <= 0 || activeRiders.length === 0 || !validPaidBy) {
      return;
    }
    const ride: RickshawRide = {
      id: `ride-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      route: route.trim(),
      fare: fareCents / 100,
      paidBy: validPaidBy,
      riders: activeRiders.map((r) => ({
        personId: r.person.id,
        weight: r.weight,
      })),
      createdAt: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    onChangeRides([ride, ...rides]);
  };

  const handleCopyRideWhatsApp = async (ride?: RickshawRide) => {
    const targetRoute = ride ? ride.route : route;
    const targetFareCents = ride ? toCents(ride.fare) : fareCents;
    const targetPayer = personMap.get(ride ? ride.paidBy : validPaidBy)?.name ?? "Me";
    const rows = ride
      ? (() => {
          const valid = ride.riders.filter((r) => personMap.has(r.personId));
          const shares = allocateProportionally(
            targetFareCents,
            valid.map((r) => r.weight)
          );
          return valid.map((r, i) => ({
            name: personMap.get(r.personId)!.name,
            shareCents: shares[i] ?? 0,
            id: r.personId,
          }));
        })()
      : liveShares.map((s) => ({
          name: s.person.name,
          shareCents: s.shareCents,
          id: s.person.id,
        }));

    const lines = [
      `Auto / Cab: *${targetRoute}* (${formatMoney(targetFareCents, currency)})`,
      `Paid by ${targetPayer}`,
      "",
      ...rows
        .filter((r) => r.name !== targetPayer)
        .map((r) => `• ${r.name}: *${formatMoney(r.shareCents, currency)}*`),
    ];
    if (currency === "INR" && upiId.trim()) {
      lines.push("", `UPI: ${upiId.trim()}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      const key = ride ? ride.id : "live";
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Quick Auto Fare Calculator */}
      <div className="space-y-5 lg:col-span-7">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Car className="h-4 w-4" />
                </span>
                Auto / Rickshaw Split
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Split auto, metro cab, or Ola/Uber fares — even if someone drops off halfway.
              </p>
            </div>
          </div>

          {/* 1-Tap Quick Routes */}
          <div className="mb-4">
            <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
              Quick Routes
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_ROUTES.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    setRoute(q.label);
                    setFareInput(String(q.fare));
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    route === q.label
                      ? "border-amber-300 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {q.label} · {currencySymbol}
                  {q.fare}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveRide} className="space-y-4">
            <div className="grid grid-cols-12 gap-3">
              <label className="col-span-12 space-y-1 sm:col-span-5">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Route
                </span>
                <input
                  type="text"
                  value={route}
                  onChange={(e) => setRoute(e.target.value)}
                  placeholder="e.g. Hostel to Station"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              </label>

              <label className="col-span-6 space-y-1 sm:col-span-3">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Total Fare ({currencySymbol})
                </span>
                <input
                  type="number"
                  min={0}
                  step="1"
                  placeholder="0"
                  value={fareInput}
                  onChange={(e) => setFareInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              </label>

              <label className="col-span-6 space-y-1 sm:col-span-4">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Who Paid Driver?
                </span>
                <select
                  value={validPaidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Split Style */}
            <div className="space-y-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Who was in the auto?
                </span>
                <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 p-0.5 ring-1 ring-slate-200">
                  <button
                    type="button"
                    onClick={() => setSplitStyle("equal")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      splitStyle === "equal"
                        ? "bg-slate-900 dark:bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    Equal Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitStyle("dropoff")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      splitStyle === "dropoff"
                        ? "bg-slate-900 dark:bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
                    }`}
                  >
                    Half-way Drop
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {people.map((person) => {
                  const weight = riderWeights[person.id] ?? 1;
                  const active = weight > 0;
                  return (
                    <div
                      key={person.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                        active
                          ? "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                          : "border-dashed border-slate-200 dark:border-slate-800 bg-transparent opacity-60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleRider(person.id)}
                        className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100"
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: person.color }}
                        >
                          {active ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            person.name.slice(0, 1).toUpperCase()
                          )}
                        </span>
                        {person.name}
                      </button>

                      {active && splitStyle === "dropoff" && (
                        <div className="inline-flex gap-1">
                          {WEIGHT_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setWeight(person.id, opt.value)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                weight === opt.value
                                  ? "bg-amber-500 text-white"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={fareCents <= 0 || activeRiders.length === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Save Ride to Today&apos;s Log
            </button>
          </form>
        </div>

        {/* Today's Ride Log */}
        {rides.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
              Saved Rides ({rides.length})
            </h3>
            <div className="space-y-2.5">
              {rides.map((ride) => {
                const payerName = personMap.get(ride.paidBy)?.name ?? "Unknown";
                return (
                  <div
                    key={ride.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ride.route}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {payerName} paid • {ride.riders.length} riders •{" "}
                        {ride.createdAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="mr-1 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(toCents(ride.fare), currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSendRideToTrip(ride);
                          setSentTripId(ride.id);
                          setTimeout(() => setSentTripId(null), 1600);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                        title="Add this ride to Trip Settle"
                      >
                        {sentTripId === ride.id ? (
                          <>
                            <Check className="h-3 w-3" />
                            Added
                          </>
                        ) : (
                          <>
                            <ArrowRight className="h-3 w-3" />
                            Trip
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyRideWhatsApp(ride)}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Copy WhatsApp message"
                      >
                        {copiedId === ride.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRides(rides.filter((r) => r.id !== ride.id))
                        }
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Delete ride"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right: Live Instant Share Card */}
      <div className="lg:col-span-5">
        <div className="sticky top-5 space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Fare Per Ride
              </p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(fareCents, currency)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {route || "Auto ride"} · {activeRiders.length}{" "}
                {activeRiders.length === 1 ? "rider" : "riders"}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-500/30">
              <ShieldCheck className="h-3.5 w-3.5" />
              Exact fare
            </span>
          </div>

          <div className="space-y-2">
            {liveShares.length === 0 ? (
              <p className="rounded-xl bg-slate-50 dark:bg-slate-950/70 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tap at least one rider on the left.
              </p>
            ) : (
              liveShares.map((s) => {
                const isPayer = s.person.id === validPaidBy;
                const payerName = personMap.get(validPaidBy)?.name ?? payeeName;
                return (
                  <div
                    key={s.person.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: s.person.color }}
                      >
                        {s.person.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {s.person.name}
                          {isPayer && (
                            <span className="ml-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              Paid driver
                            </span>
                          )}
                        </p>
                        {splitStyle === "dropoff" && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {s.weight === 0.5
                              ? "Half-way drop"
                              : s.weight === 1.5
                                ? "Extra stop"
                                : "Full ride"}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(s.shareCents, currency)}
                      </span>
                      {!isPayer && s.shareCents > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQrTarget({
                              payerName: s.person.name,
                              toName: payerName,
                              amountCents: s.shareCents,
                              note: `Auto: ${route}`,
                            })
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-400 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                          title={`Show UPI QR for ${s.person.name}`}
                        >
                          <QrCode className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            disabled={fareCents <= 0 || liveShares.length === 0}
            onClick={() => handleCopyRideWhatsApp()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {copiedId === "live" ? (
              <>
                <Check className="h-4 w-4" />
                Copied for WhatsApp!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Auto Split for WhatsApp
              </>
            )}
          </button>
        </div>
      </div>

      <QrPayModal
        open={qrTarget !== null}
        onClose={() => setQrTarget(null)}
        title={route}
        payerName={qrTarget?.payerName ?? ""}
        payeeName={qrTarget?.toName || payeeName}
        upiId={upiId}
        amountCents={qrTarget?.amountCents ?? 0}
        currency={currency}
        note={qrTarget?.note ?? "SplitSnap Auto"}
      />
    </div>
  );
}
