import { fromCents } from "./splitBill";
import type { BillSplitResult } from "./splitBill";
import type { TripSettlementResult } from "./simplifyDebts";
import { CURRENCIES, type CurrencyCode } from "./types";

export function formatMoney(cents: number, currency: CurrencyCode): string {
  const meta = CURRENCIES[currency];
  const amount = fromCents(cents);
  return new Intl.NumberFormat(meta.locale, {
    style: "currency",
    currency: meta.code,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amountCents: number;
  note: string;
}): string {
  const cleanId = params.upiId.trim();
  const amount = fromCents(Math.max(0, params.amountCents)).toFixed(2);
  const query = new URLSearchParams({
    pa: cleanId,
    pn: (params.payeeName || "SplitSnap").trim(),
    am: amount,
    cu: "INR",
    tn: params.note.slice(0, 60),
  });
  return `upi://pay?${query.toString()}`;
}

export function buildReceiptSummaryText(params: {
  title: string;
  currency: CurrencyCode;
  upiId: string;
  result: BillSplitResult;
}): string {
  const lines: string[] = [
    `*${params.title || "SplitSnap Bill"}*`,
    `Total: ${formatMoney(params.result.grandTotalCents, params.currency)}`,
    "",
  ];

  for (const person of params.result.breakdowns) {
    if (person.totalCents <= 0) continue;
    lines.push(
      `• ${person.name}: *${formatMoney(person.totalCents, params.currency)}*`
    );
  }

  if (params.currency === "INR" && params.upiId.trim()) {
    lines.push("", `Pay via UPI: ${params.upiId.trim()}`);
  }

  lines.push("", "Split with SplitSnap");
  return lines.join("\n");
}

export function buildTripSummaryText(params: {
  title: string;
  currency: CurrencyCode;
  upiId: string;
  result: TripSettlementResult;
}): string {
  const lines: string[] = [
    `*${params.title || "Trip Settlement"}*`,
    `Total Group Spend: ${formatMoney(params.result.totalSpendCents, params.currency)}`,
  ];

  if (params.result.transfersSaved > 0) {
    lines.push(
      `Simplified from ${params.result.rawTransfers.length} → ${params.result.simplifiedTransfers.length} transfers`
    );
  }

  lines.push("");

  if (params.result.simplifiedTransfers.length === 0) {
    lines.push("Everyone is settled up!");
  } else {
    for (const tx of params.result.simplifiedTransfers) {
      lines.push(
        `• ${tx.fromName} → ${tx.toName}: *${formatMoney(tx.amountCents, params.currency)}*`
      );
    }
  }

  if (params.currency === "INR" && params.upiId.trim()) {
    lines.push("", `UPI: ${params.upiId.trim()}`);
  }

  lines.push("", "Calculated with SplitSnap");
  return lines.join("\n");
}
