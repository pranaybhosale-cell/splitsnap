import type { BillExtras, BillItem, Person } from "./types";

export interface PersonBillBreakdown {
  personId: string;
  name: string;
  color: string;
  subtotalCents: number;
  discountShareCents: number;
  taxShareCents: number;
  serviceChargeShareCents: number;
  tipShareCents: number;
  totalCents: number;
  items: Array<{
    itemId: string;
    name: string;
    shareCents: number;
    splitCount: number;
  }>;
}

export interface BillSplitResult {
  subtotalCents: number;
  unassignedCents: number;
  unassignedItems: BillItem[];
  discountCents: number;
  taxCents: number;
  serviceChargeCents: number;
  tipCents: number;
  grandTotalCents: number;
  allocatedTotalCents: number;
  isBalanced: boolean;
  breakdowns: PersonBillBreakdown[];
}

export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * Allocates an integer `total` across buckets proportionally to `weights`
 * using the Largest-Remainder (Hamilton) method so the returned integers
 * sum EXACTLY to `total` (zero rounding drift).
 */
export function allocateProportionally(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const weightSum = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (weightSum <= 0 || total === 0) {
    return new Array<number>(n).fill(0);
  }

  const sign = total < 0 ? -1 : 1;
  const absTotal = Math.abs(total);

  const exactShares = weights.map((w) => (absTotal * Math.max(0, w)) / weightSum);
  const floored = exactShares.map((s) => Math.floor(s));
  let remainder = absTotal - floored.reduce((acc, v) => acc + v, 0);

  const order = exactShares
    .map((s, idx) => ({ idx, frac: s - Math.floor(s) }))
    .sort((a, b) => b.frac - a.frac || a.idx - b.idx);

  for (let i = 0; i < remainder; i++) {
    floored[order[i % n].idx] += 1;
  }

  return floored.map((v) => v * sign);
}

/**
 * Splits `total` equally across `count` buckets using Largest-Remainder.
 */
export function splitEqually(total: number, count: number): number[] {
  if (count <= 0) return [];
  return allocateProportionally(total, new Array<number>(count).fill(1));
}

/**
 * Calculates a complete itemized bill split with proportional discount,
 * GST/tax, service charge, and tip — guaranteed to balance to the exact cent/paise.
 */
export function calculateBillSplit(
  people: Person[],
  items: BillItem[],
  extras: BillExtras
): BillSplitResult {
  const validPeopleIds = new Set(people.map((p) => p.id));
  const personIndex = new Map<string, number>();
  people.forEach((p, idx) => personIndex.set(p.id, idx));

  const subtotals = new Array<number>(people.length).fill(0);
  const itemLines: PersonBillBreakdown["items"][] = people.map(() => []);
  const unassignedItems: BillItem[] = [];

  let subtotalCents = 0;
  let unassignedCents = 0;

  for (const item of items) {
    const qty = Math.max(0, Number.isFinite(item.quantity) ? item.quantity : 0);
    const unitCents = Math.max(0, toCents(item.unitPrice));
    const lineCents = Math.round(qty * unitCents);
    if (lineCents === 0) continue;

    subtotalCents += lineCents;
    const assigned = Array.from(new Set(item.sharedBy)).filter((id) =>
      validPeopleIds.has(id)
    );

    if (assigned.length === 0) {
      unassignedCents += lineCents;
      unassignedItems.push(item);
      continue;
    }

    const shares = splitEqually(lineCents, assigned.length);
    assigned.forEach((pid, i) => {
      const pIdx = personIndex.get(pid);
      if (pIdx === undefined) return;
      subtotals[pIdx] += shares[i];
      itemLines[pIdx].push({
        itemId: item.id,
        name: item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name,
        shareCents: shares[i],
        splitCount: assigned.length,
      });
    });
  }

  const assignedSubtotalCents = subtotals.reduce((acc, v) => acc + v, 0);
  const discountCents = Math.min(
    assignedSubtotalCents,
    Math.max(0, toCents(extras.discountAmount))
  );
  const taxableBaseCents = Math.max(0, assignedSubtotalCents - discountCents);

  const taxPct = Math.max(0, Number.isFinite(extras.taxPercent) ? extras.taxPercent : 0);
  const servicePct = Math.max(
    0,
    Number.isFinite(extras.serviceChargePercent) ? extras.serviceChargePercent : 0
  );
  const tipPct = Math.max(0, Number.isFinite(extras.tipPercent) ? extras.tipPercent : 0);

  const hasFlatTax =
    typeof extras.taxAmount === "number" &&
    Number.isFinite(extras.taxAmount) &&
    extras.taxAmount >= 0;

  const taxCents = hasFlatTax
    ? toCents(extras.taxAmount!)
    : Math.round((taxableBaseCents * taxPct) / 100);
  const serviceChargeCents = Math.round((taxableBaseCents * servicePct) / 100);
  const tipCents = Math.round((taxableBaseCents * tipPct) / 100);

  const discountShares = allocateProportionally(discountCents, subtotals);
  const taxableWeights = subtotals.map((s, idx) => Math.max(0, s - discountShares[idx]));

  const taxShares = allocateProportionally(taxCents, taxableWeights);
  const serviceShares = allocateProportionally(serviceChargeCents, taxableWeights);
  const tipShares = allocateProportionally(tipCents, taxableWeights);

  const breakdowns: PersonBillBreakdown[] = people.map((p, idx) => {
    const totalCents =
      subtotals[idx] -
      discountShares[idx] +
      taxShares[idx] +
      serviceShares[idx] +
      tipShares[idx];

    return {
      personId: p.id,
      name: p.name,
      color: p.color,
      subtotalCents: subtotals[idx],
      discountShareCents: discountShares[idx],
      taxShareCents: taxShares[idx],
      serviceChargeShareCents: serviceShares[idx],
      tipShareCents: tipShares[idx],
      totalCents,
      items: itemLines[idx],
    };
  });

  const grandTotalCents =
    taxableBaseCents + taxCents + serviceChargeCents + tipCents;
  const allocatedTotalCents = breakdowns.reduce((acc, b) => acc + b.totalCents, 0);

  return {
    subtotalCents,
    unassignedCents,
    unassignedItems,
    discountCents,
    taxCents,
    serviceChargeCents,
    tipCents,
    grandTotalCents,
    allocatedTotalCents,
    isBalanced: grandTotalCents === allocatedTotalCents,
    breakdowns,
  };
}
