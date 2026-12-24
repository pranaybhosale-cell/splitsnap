"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
} from "lucide-react";
import { calculateTripSettlement } from "@/lib/simplifyDebts";
import { buildTripSummaryText, formatMoney } from "@/lib/upi";
import {
  CURRENCIES,
  type CurrencyCode,
  type Person,
  type TripExpense,
} from "@/lib/types";
import { QrPayModal } from "./QrPayModal";

interface TripSettleViewProps {
  title: string;
  currency: CurrencyCode;
  upiId: string;
  payeeName: string;
  people: Person[];
  expenses: TripExpense[];
  onChangeExpenses: (expenses: TripExpense[]) => void;
}

export function TripSettleView({
  title,
  currency,
  upiId,
  payeeName,
  people,
  expenses,
  onChangeExpenses,
}: TripSettleViewProps) {
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [paidBy, setPaidBy] = useState(people[0]?.id ?? "");
  const [splitAmong, setSplitAmong] = useState<string[]>(
    people.map((p) => p.id)
  );
  const [showRaw, setShowRaw] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [qrTarget, setQrTarget] = useState<{
    fromName: string;
    toName: string;
    amountCents: number;
  } | null>(null);

  const currencySymbol = CURRENCIES[currency].symbol;

  const validPaidBy = people.some((p) => p.id === paidBy)
    ? paidBy
    : (people[0]?.id ?? "");

  const result = useMemo(
    () => calculateTripSettlement(people, expenses),
    [people, expenses]
  );

  const personMap = useMemo(() => {
    const map = new Map<string, Person>();
    people.forEach((p) => map.set(p.id, p));
    return map;
  }, [people]);

  const activeTransfers = showRaw
    ? result.rawTransfers
    : result.simplifiedTransfers;

  const maxAbsBalance = Math.max(
    1,
    ...result.balances.map((b) => Math.abs(b.netCents))
  );

  const handleToggleSplit = (pid: string) => {
    setSplitAmong((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(expAmount);
    const validSplit = splitAmong.filter((id) => personMap.has(id));
    if (
      !expTitle.trim() ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !validPaidBy ||
      validSplit.length === 0
    ) {
      return;
    }

    const next: TripExpense = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: expTitle.trim(),
      amount,
      paidBy: validPaidBy,
      splitAmong: validSplit,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    onChangeExpenses([next, ...expenses]);
    setExpTitle("");
    setExpAmount("");
    setSplitAmong(people.map((p) => p.id));
  };

  const handleCopySummary = async () => {
    const text = buildTripSummaryText({ title, currency, upiId, result });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Log Expense + Timeline */}
      <div className="space-y-5 lg:col-span-7">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Log Group Expense
          </h2>
          <p className="mb-3.5 text-xs text-slate-500 dark:text-slate-400">
            Track who paid for what. SplitSnap simplifies all IOUs automatically.
          </p>

          <form onSubmit={handleAddExpense} className="space-y-3">
            <div className="grid grid-cols-12 gap-2.5">
              <input
                type="text"
                placeholder="What for? (e.g. Beach Villa, Cabs)"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                className="col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none sm:col-span-5"
              />
              <div className="relative col-span-6 sm:col-span-3">
                <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-medium text-slate-400">
                  {currencySymbol}
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Amount"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 py-2 pr-2 pl-6 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              </div>
              <select
                value={validPaidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-2.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none sm:col-span-4"
                aria-label="Paid by"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    Paid by {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Split among:
                </span>
                {people.map((p) => {
                  const active =
                    splitAmong.includes(p.id) ||
                    (splitAmong.length === 0 && false);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleToggleSplit(p.id)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                        active
                          ? "text-white"
                          : "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700"
                      }`}
                      style={active ? { backgroundColor: p.color } : undefined}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {p.name}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSplitAmong(people.map((p) => p.id))}
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 underline-offset-2 hover:text-slate-800 hover:underline"
                >
                  Everyone
                </button>
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                Add Expense
              </button>
            </div>
          </form>

          {/* Expense list */}
          <div className="mt-4 space-y-2.5">
            {expenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No trip expenses yet. Add one above or load the{" "}
                <strong className="font-semibold text-slate-700 dark:text-slate-300">
                  Goa Trip
                </strong>{" "}
                sample.
              </div>
            ) : (
              expenses.map((exp) => {
                const payer = personMap.get(exp.paidBy);
                const splitNames = exp.splitAmong
                  .map((id) => personMap.get(id)?.name)
                  .filter(Boolean)
                  .join(", ");

                return (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 transition hover:border-slate-300 dark:hover:border-slate-700"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {exp.title}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        Paid by{" "}
                        <strong className="font-medium text-slate-700 dark:text-slate-300">
                          {payer?.name ?? "Unknown"}
                        </strong>{" "}
                        • Split: {splitNames || "—"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(Math.round(exp.amount * 100), currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeExpenses(
                            expenses.filter((item) => item.id !== exp.id)
                          )
                        }
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Delete ${exp.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right: Min-Cash-Flow Settlement Engine */}
      <div className="lg:col-span-5">
        <div className="sticky top-5 space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Group Spend
              </p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(result.totalSpendCents, currency)}
              </p>
            </div>
            {result.transfersSaved > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-500/30">
                <Sparkles className="h-3.5 w-3.5" />
                {result.reductionPercent}% fewer payments
              </span>
            )}
          </div>

          {/* Before vs After algorithm toggle */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 p-3">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {showRaw
                  ? `Without Simplification (${result.rawTransfers.length})`
                  : `Simplified Transfers (${result.simplifiedTransfers.length})`}
              </p>
              <button
                type="button"
                onClick={() => setShowRaw((v) => !v)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {showRaw
                  ? `Show Simplified (${result.simplifiedTransfers.length})`
                  : `Compare Raw (${result.rawTransfers.length})`}
              </button>
            </div>

            {activeTransfers.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
                Everyone is settled up!
              </p>
            ) : (
              <div className="space-y-2">
                {activeTransfers.map((tx, idx) => (
                  <div
                    key={`${tx.fromId}-${tx.toId}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-1.5 text-sm">
                      <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {tx.fromName}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate font-semibold text-emerald-700 dark:text-emerald-300">
                        {tx.toName}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(tx.amountCents, currency)}
                      </span>
                      {!showRaw && (
                        <button
                          type="button"
                          onClick={() =>
                            setQrTarget({
                              fromName: tx.fromName,
                              toName: tx.toName,
                              amountCents: tx.amountCents,
                            })
                          }
                          className="rounded-lg border border-slate-200 dark:border-slate-800 p-1 text-slate-500 dark:text-slate-400 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                          aria-label={`Pay QR from ${tx.fromName} to ${tx.toName}`}
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Net Balances */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Net Balances</p>
            {result.balances.map((b) => {
              const pct = Math.min(
                100,
                Math.round((Math.abs(b.netCents) / maxAbsBalance) * 100)
              );
              const getsBack = b.netCents > 0;
              const settled = b.netCents === 0;

              return (
                <div key={b.personId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{b.name}</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        settled
                          ? "text-slate-400"
                          : getsBack
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {settled
                        ? "Settled"
                        : `${getsBack ? "Gets " : "Owes "}${formatMoney(
                            Math.abs(b.netCents),
                            currency
                          )}`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        settled
                          ? "bg-slate-200"
                          : getsBack
                            ? "bg-emerald-500"
                            : "bg-rose-400"
                      }`}
                      style={{ width: `${settled ? 0 : Math.max(8, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            {copiedSummary ? (
              <>
                <Check className="h-4 w-4" />
                Copied Trip Settlement!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy WhatsApp Settlement
              </>
            )}
          </button>
        </div>
      </div>

      <QrPayModal
        open={qrTarget !== null}
        onClose={() => setQrTarget(null)}
        title={title}
        payerName={qrTarget?.fromName ?? ""}
        payeeName={qrTarget?.toName || payeeName}
        upiId={upiId}
        amountCents={qrTarget?.amountCents ?? 0}
        currency={currency}
        note={`SplitSnap: ${qrTarget?.fromName ?? ""} to ${qrTarget?.toName ?? ""}`}
      />
    </div>
  );
}
