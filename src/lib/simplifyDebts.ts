import { splitEqually, toCents } from "./splitBill.ts";
import type { Person, TripExpense } from "./types";

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amountCents: number;
}

export interface PersonTripBalance {
  personId: string;
  name: string;
  color: string;
  paidCents: number;
  owedCents: number;
  netCents: number; // positive = gets back, negative = owes
}

export interface TripSettlementResult {
  totalSpendCents: number;
  balances: PersonTripBalance[];
  simplifiedTransfers: SettlementTransfer[];
  rawTransfers: SettlementTransfer[];
  transfersSaved: number;
  reductionPercent: number;
}

/**
 * Computes net balances, naive pairwise debts (before simplification),
 * and greedy Min-Cash-Flow simplified transfers (after simplification).
 */
export function calculateTripSettlement(
  people: Person[],
  expenses: TripExpense[]
): TripSettlementResult {
  const personMap = new Map<string, Person>();
  people.forEach((p) => personMap.set(p.id, p));

  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  people.forEach((p) => {
    paid.set(p.id, 0);
    owed.set(p.id, 0);
  });

  // Pairwise debt matrix: rawMatrix[from][to] = cents `from` owes `to`
  const rawMatrix = new Map<string, Map<string, number>>();
  const addRawDebt = (from: string, to: string, cents: number) => {
    if (from === to || cents <= 0) return;
    if (!rawMatrix.has(from)) rawMatrix.set(from, new Map());
    const row = rawMatrix.get(from)!;
    row.set(to, (row.get(to) ?? 0) + cents);
  };

  let totalSpendCents = 0;

  for (const exp of expenses) {
    const amountCents = Math.max(0, toCents(exp.amount));
    if (amountCents === 0 || !personMap.has(exp.paidBy)) continue;

    const participants = Array.from(new Set(exp.splitAmong)).filter((id) =>
      personMap.has(id)
    );
    if (participants.length === 0) continue;

    totalSpendCents += amountCents;
    paid.set(exp.paidBy, (paid.get(exp.paidBy) ?? 0) + amountCents);

    const shares = splitEqually(amountCents, participants.length);
    participants.forEach((pid, idx) => {
      owed.set(pid, (owed.get(pid) ?? 0) + shares[idx]);
      addRawDebt(pid, exp.paidBy, shares[idx]);
    });
  }

  // Collapse opposite pairwise edges (A owes B & B owes A -> net edge)
  const rawTransfers: SettlementTransfer[] = [];
  const ids = people.map((p) => p.id);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const aToB = rawMatrix.get(a)?.get(b) ?? 0;
      const bToA = rawMatrix.get(b)?.get(a) ?? 0;
      const net = aToB - bToA;
      if (net > 0) {
        rawTransfers.push({
          fromId: a,
          fromName: personMap.get(a)!.name,
          toId: b,
          toName: personMap.get(b)!.name,
          amountCents: net,
        });
      } else if (net < 0) {
        rawTransfers.push({
          fromId: b,
          fromName: personMap.get(b)!.name,
          toId: a,
          toName: personMap.get(a)!.name,
          amountCents: Math.abs(net),
        });
      }
    }
  }
  rawTransfers.sort((a, b) => b.amountCents - a.amountCents);

  const balances: PersonTripBalance[] = people.map((p) => {
    const pPaid = paid.get(p.id) ?? 0;
    const pOwed = owed.get(p.id) ?? 0;
    return {
      personId: p.id,
      name: p.name,
      color: p.color,
      paidCents: pPaid,
      owedCents: pOwed,
      netCents: pPaid - pOwed,
    };
  });

  // Greedy Min-Cash-Flow simplification
  const creditors = balances
    .filter((b) => b.netCents > 0)
    .map((b) => ({ id: b.personId, name: b.name, amount: b.netCents }));
  const debtors = balances
    .filter((b) => b.netCents < 0)
    .map((b) => ({ id: b.personId, name: b.name, amount: Math.abs(b.netCents) }));

  const simplifiedTransfers: SettlementTransfer[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort((a, b) => b.amount - a.amount);
    debtors.sort((a, b) => b.amount - a.amount);

    const cred = creditors[0];
    const debt = debtors[0];
    const settleCents = Math.min(cred.amount, debt.amount);

    if (settleCents > 0) {
      simplifiedTransfers.push({
        fromId: debt.id,
        fromName: debt.name,
        toId: cred.id,
        toName: cred.name,
        amountCents: settleCents,
      });
    }

    cred.amount -= settleCents;
    debt.amount -= settleCents;

    if (cred.amount === 0) creditors.shift();
    if (debt.amount === 0) debtors.shift();
  }

  const transfersSaved = Math.max(0, rawTransfers.length - simplifiedTransfers.length);
  const reductionPercent =
    rawTransfers.length > 0
      ? Math.round((transfersSaved / rawTransfers.length) * 100)
      : 0;

  return {
    totalSpendCents,
    balances,
    simplifiedTransfers,
    rawTransfers,
    transfersSaved,
    reductionPercent,
  };
}
