"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  QrCode,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { calculateBillSplit, toCents } from "@/lib/splitBill";
import { buildReceiptSummaryText, formatMoney } from "@/lib/upi";
import {
  CURRENCIES,
  type BillExtras,
  type BillItem,
  type CurrencyCode,
  type Person,
} from "@/lib/types";
import { QrPayModal } from "./QrPayModal";
import { ReceiptScannerModal } from "./ReceiptScannerModal";

interface ReceiptSplitViewProps {
  title: string;
  currency: CurrencyCode;
  upiId: string;
  payeeName: string;
  people: Person[];
  items: BillItem[];
  extras: BillExtras;
  onChangeItems: (items: BillItem[]) => void;
  onChangeExtras: (extras: BillExtras) => void;
  onChangeUpiId: (upiId: string) => void;
  onChangePayeeName: (name: string) => void;
  onChangeCurrency: (currency: CurrencyCode) => void;
}

export function ReceiptSplitView({
  title,
  currency,
  upiId,
  payeeName,
  people,
  items,
  extras,
  onChangeItems,
  onChangeExtras,
  onChangeUpiId,
  onChangePayeeName,
  onChangeCurrency,
}: ReceiptSplitViewProps) {
  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState("1");
  const [newPrice, setNewPrice] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showExtras, setShowExtras] = useState(
    () =>
      extras.taxPercent > 0 ||
      (extras.taxAmount ?? 0) > 0 ||
      extras.serviceChargePercent > 0 ||
      extras.tipPercent > 0 ||
      extras.discountAmount > 0
  );
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [qrTarget, setQrTarget] = useState<{
    name: string;
    amountCents: number;
  } | null>(null);

  const result = useMemo(
    () => calculateBillSplit(people, items, extras),
    [people, items, extras]
  );

  const currencySymbol = CURRENCIES[currency].symbol;

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseFloat(newPrice);
    const qty = Math.max(1, parseInt(newQty || "1", 10) || 1);
    if (!newName.trim() || !Number.isFinite(price) || price <= 0) return;

    const item: BillItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: newName.trim(),
      quantity: qty,
      unitPrice: price,
      sharedBy: people.map((p) => p.id),
    };

    onChangeItems([...items, item]);
    setNewName("");
    setNewQty("1");
    setNewPrice("");
  };

  const togglePersonOnItem = (itemId: string, personId: string) => {
    onChangeItems(
      items.map((item) => {
        if (item.id !== itemId) return item;
        const exists = item.sharedBy.includes(personId);
        return {
          ...item,
          sharedBy: exists
            ? item.sharedBy.filter((id) => id !== personId)
            : [...item.sharedBy, personId],
        };
      })
    );
  };

  const setAllPeopleOnItem = (itemId: string, assignAll: boolean) => {
    onChangeItems(
      items.map((item) =>
        item.id === itemId
          ? { ...item, sharedBy: assignAll ? people.map((p) => p.id) : [] }
          : item
      )
    );
  };

  const updateItemField = (
    itemId: string,
    patch: Partial<Pick<BillItem, "name" | "quantity" | "unitPrice">>
  ) => {
    onChangeItems(
      items.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    );
  };

  const removeItem = (itemId: string) => {
    onChangeItems(items.filter((item) => item.id !== itemId));
  };

  const handleCopySummary = async () => {
    const text = buildReceiptSummaryText({ title, currency, upiId, result });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleImportScanned = (payload: {
    items: Array<{ name: string; quantity: number; unitPrice: number }>;
    currency?: CurrencyCode;
    taxAmount?: number;
    taxPercent?: number;
    serviceChargePercent?: number;
    discountAmount?: number;
    replaceExisting: boolean;
    engineLabel: string;
  }) => {
    const allIds = people.map((p) => p.id);
    const imported: BillItem[] = payload.items.map((it, idx) => ({
      id: `scan-${Date.now()}-${idx}`,
      name: it.name,
      quantity: Math.max(1, it.quantity || 1),
      unitPrice: Math.max(0, it.unitPrice || 0),
      sharedBy: allIds,
    }));

    onChangeItems(payload.replaceExisting ? imported : [...items, ...imported]);

    // Always keep currency in user's selected currency (default INR / ₹)
    onChangeExtras({
      ...extras,
      taxAmount:
        typeof payload.taxAmount === "number" ? payload.taxAmount : undefined,
      taxPercent:
        typeof payload.taxPercent === "number"
          ? payload.taxPercent
          : payload.replaceExisting
            ? 0
            : extras.taxPercent,
      serviceChargePercent:
        typeof payload.serviceChargePercent === "number"
          ? payload.serviceChargePercent
          : payload.replaceExisting
            ? 0
            : extras.serviceChargePercent,
      tipPercent: payload.replaceExisting ? 0 : extras.tipPercent,
      discountAmount:
        typeof payload.discountAmount === "number"
          ? payload.discountAmount
          : payload.replaceExisting
            ? 0
            : extras.discountAmount,
    });

    const hasAnyExtra =
      (payload.taxAmount ?? 0) > 0 ||
      (payload.taxPercent ?? 0) > 0 ||
      (payload.serviceChargePercent ?? 0) > 0 ||
      (payload.discountAmount ?? 0) > 0;
    if (hasAnyExtra) setShowExtras(true);

    setScanNotice(
      `${payload.replaceExisting ? "Loaded" : "Added"} ${imported.length} items using ${payload.engineLabel}.`
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left column: Items + Extras */}
      <div className="space-y-5 lg:col-span-7">
        {/* Add item card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:p-5">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Bill Items
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add items, then tap the people who shared each one.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-100"
            >
              <Camera className="h-3.5 w-3.5" />
              Camera / Scan Receipt
            </button>
          </div>

          {scanNotice && (
            <div className="mb-3.5 flex items-start gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
              <span>{scanNotice}</span>
            </div>
          )}

          <form
            onSubmit={handleAddItem}
            className="grid grid-cols-12 gap-2 sm:gap-2.5"
          >
            <input
              type="text"
              placeholder="Item name (e.g. Paneer Tikka)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none sm:col-span-6"
            />
            <input
              type="number"
              min={1}
              step={1}
              placeholder="Qty"
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-2.5 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none sm:col-span-2"
              aria-label="Quantity"
            />
            <div className="relative col-span-5 sm:col-span-2">
              <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-medium text-slate-400">
                {currencySymbol}
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Price"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 py-2 pr-2 pl-6 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                aria-label="Unit price"
              />
            </div>
            <button
              type="submit"
              className="col-span-4 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 dark:bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 dark:hover:bg-emerald-500 sm:col-span-2"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          {/* Item list */}
          <div className="mt-4 space-y-3">
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No items yet. Add one above or try the{" "}
                <strong className="font-semibold text-slate-700 dark:text-slate-300">
                  Friday Dinner
                </strong>{" "}
                preset.
              </div>
            ) : (
              items.map((item) => {
                const lineCents = Math.round(
                  item.quantity * toCents(item.unitPrice)
                );
                const unassigned = item.sharedBy.length === 0;
                const allSelected =
                  people.length > 0 && item.sharedBy.length === people.length;

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-3 transition ${
                      unassigned
                        ? "border-amber-300 bg-amber-50/40"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            updateItemField(item.id, { name: e.target.value })
                          }
                          className="min-w-0 flex-1 rounded-lg bg-transparent px-1 py-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/70 focus:bg-slate-50 focus:outline-none"
                          aria-label="Item name"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) =>
                            updateItemField(item.id, {
                              quantity: Math.max(
                                1,
                                parseInt(e.target.value || "1", 10) || 1
                              ),
                            })
                          }
                          className="w-12 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-1.5 py-1 text-center text-xs tabular-nums text-slate-800 dark:text-slate-200 focus:border-emerald-500 focus:outline-none"
                          aria-label="Item quantity"
                        />
                        <span className="text-xs text-slate-400">×</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) =>
                            updateItemField(item.id, {
                              unitPrice: Math.max(
                                0,
                                parseFloat(e.target.value || "0") || 0
                              ),
                            })
                          }
                          className="w-20 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-2 py-1 text-right text-xs tabular-nums text-slate-800 dark:text-slate-200 focus:border-emerald-500 focus:outline-none"
                          aria-label="Item unit price"
                        />
                        <span className="min-w-[4.5rem] text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(lineCents, currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Person chips */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setAllPeopleOnItem(item.id, !allSelected)
                        }
                        className="rounded-full border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {allSelected ? "None" : "All"}
                      </button>

                      {people.map((person) => {
                        const active = item.sharedBy.includes(person.id);
                        return (
                          <button
                            key={person.id}
                            type="button"
                            onClick={() =>
                              togglePersonOnItem(item.id, person.id)
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                              active
                                ? "text-white shadow-2xs"
                                : "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700"
                            }`}
                            style={
                              active
                                ? { backgroundColor: person.color }
                                : undefined
                            }
                          >
                            {active && <Check className="h-3 w-3" />}
                            {person.name}
                          </button>
                        );
                      })}

                      {unassigned && (
                        <span className="ml-auto text-[11px] font-medium text-amber-700">
                          Select at least 1 person
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Collapsible Tax, Service, Tip, Discount */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <button
            type="button"
            onClick={() => setShowExtras((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left sm:px-5"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tax, Tip &amp; Discount{" "}
                <span className="font-normal text-slate-500 dark:text-slate-400">
                  (optional — split fairly)
                </span>
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {showExtras ? (
                <>
                  Hide <ChevronUp className="h-4 w-4" />
                </>
              ) : (
                <>
                  Edit <ChevronDown className="h-4 w-4" />
                </>
              )}
            </span>
          </button>
          {showExtras && (
          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800/80 p-4 sm:grid-cols-4 sm:p-5">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {typeof extras.taxAmount === "number"
                    ? `Tax (${currencySymbol})`
                    : "GST / Tax (%)"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeExtras({
                      ...extras,
                      taxAmount:
                        typeof extras.taxAmount === "number"
                          ? undefined
                          : Math.round(result.taxCents) / 100,
                    })
                  }
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50"
                  title="Switch between percentage and exact flat tax amount"
                >
                  {typeof extras.taxAmount === "number" ? "Use %" : "Use Flat"}
                </button>
              </div>
              {typeof extras.taxAmount === "number" ? (
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={extras.taxAmount}
                  onChange={(e) =>
                    onChangeExtras({
                      ...extras,
                      taxAmount: Math.max(
                        0,
                        parseFloat(e.target.value || "0") || 0
                      ),
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              ) : (
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={extras.taxPercent}
                  onChange={(e) =>
                    onChangeExtras({
                      ...extras,
                      taxPercent: Math.max(
                        0,
                        parseFloat(e.target.value || "0") || 0
                      ),
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
                />
              )}
            </div>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Service (%)
              </span>
              <input
                type="number"
                min={0}
                step="0.5"
                value={extras.serviceChargePercent}
                onChange={(e) =>
                  onChangeExtras({
                    ...extras,
                    serviceChargePercent: Math.max(
                      0,
                      parseFloat(e.target.value || "0") || 0
                    ),
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Tip (%)</span>
              <input
                type="number"
                min={0}
                step="1"
                value={extras.tipPercent}
                onChange={(e) =>
                  onChangeExtras({
                    ...extras,
                    tipPercent: Math.max(0, parseFloat(e.target.value || "0") || 0),
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Discount ({currencySymbol})
              </span>
              <input
                type="number"
                min={0}
                step="1"
                value={extras.discountAmount}
                onChange={(e) =>
                  onChangeExtras({
                    ...extras,
                    discountAmount: Math.max(
                      0,
                      parseFloat(e.target.value || "0") || 0
                    ),
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none"
              />
            </label>
          </div>
          )}
        </div>
      </div>

      {/* Right column: Sticky Breakdown */}
      <div className="lg:col-span-5">
        <div className="sticky top-5 space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Grand Total</p>
              <p className="text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {formatMoney(result.grandTotalCents, currency)}
              </p>
            </div>
            {result.isBalanced && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-500/30"
                title="Largest-Remainder rounding guarantees allocated shares match the grand total exactly."
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Exact match
              </span>
            )}
          </div>

          {/* Subtotals row */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 p-3 text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal</span>
              <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                {formatMoney(result.subtotalCents, currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Discount</span>
              <span className="font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
                −{formatMoney(result.discountCents, currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>
                {typeof extras.taxAmount === "number"
                  ? "Tax (exact)"
                  : `Tax (${extras.taxPercent}%)`}
              </span>
              <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                {formatMoney(result.taxCents, currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Svc + Tip</span>
              <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                {formatMoney(
                  result.serviceChargeCents + result.tipCents,
                  currency
                )}
              </span>
            </div>
          </div>

          {result.unassignedCents > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                <strong>{formatMoney(result.unassignedCents, currency)}</strong>{" "}
                isn&apos;t assigned to anyone yet.
              </span>
            </div>
          )}

          {/* Per-person cards */}
          <div className="space-y-2.5">
            {result.breakdowns.map((person) => (
              <div
                key={person.personId}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 transition hover:border-slate-300 dark:hover:border-slate-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: person.color }}
                    >
                      {person.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {person.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {person.items.length}{" "}
                        {person.items.length === 1 ? "item" : "items"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(person.totalCents, currency)}
                    </span>
                    {person.totalCents > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQrTarget({
                            name: person.name,
                            amountCents: person.totalCents,
                          })
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-400 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                        title={`Show payment QR for ${person.name}`}
                        aria-label={`Show payment QR for ${person.name}`}
                      >
                        <QrCode className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {person.items.length > 0 && (
                  <div className="mt-2 border-t border-slate-100 dark:border-slate-800/80 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {person.items.map((it) => (
                        <span key={it.itemId}>
                          {it.name} ({formatMoney(it.shareCents, currency)})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* UPI details (shown for INR) */}
          {currency === "INR" && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3 sm:grid-cols-2">
              <input
                type="text"
                placeholder="Your UPI ID (name@okaxis)"
                value={upiId}
                onChange={(e) => onChangeUpiId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Payee name"
                value={payeeName}
                onChange={(e) => onChangePayeeName(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          {/* Action */}
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            {copiedSummary ? (
              <>
                <Check className="h-4 w-4" />
                Copied WhatsApp Summary!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy WhatsApp Summary
              </>
            )}
          </button>
        </div>
      </div>

      <QrPayModal
        open={qrTarget !== null}
        onClose={() => setQrTarget(null)}
        title={title}
        payerName={qrTarget?.name ?? ""}
        payeeName={payeeName}
        upiId={upiId}
        amountCents={qrTarget?.amountCents ?? 0}
        currency={currency}
        note={`SplitSnap: ${title}`}
      />

      <ReceiptScannerModal
        open={scannerOpen}
        currency={currency}
        existingItemCount={items.length}
        onClose={() => setScannerOpen(false)}
        onImport={handleImportScanned}
      />
    </div>
  );
}
