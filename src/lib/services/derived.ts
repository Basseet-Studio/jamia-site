/**
 * Derived / live subscriptions: family statuses, household summaries, expense summaries.
 */
import {
  collection,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase/client";
import type {
  AllTimeExpenseSummary,
  Expense,
  Family,
  FamilyMonthlyStatus,
  FamilyMonthlySummary,
  HouseholdMonthlySummary,
  MonthlyExpenseSummary,
  Payment,
} from "@/lib/types";
import { stepMonthKey, toMonthKey } from "@/lib/utils/dates";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";

export type {
  AllTimeExpenseSummary,
  FamilyMonthlyStatus,
  FamilyMonthlySummary,
  HouseholdMonthlySummary,
  MonthlyExpenseSummary,
};

function deriveStatus(totalPaid: number, target: number): FamilyMonthlyStatus {
  if (totalPaid === 0) return "Unpaid";
  if (totalPaid < target) return "Partial";
  if (totalPaid === target) return "Met";
  return "Over";
}

function sumPaidForFamilyInMonth(payments: Payment[], month: string): number {
  return payments
    .filter((p) => p.month === month)
    .reduce((s, p) => s + (p.amount ?? 0), 0);
}

export function deriveHouseholdFinancialSummary(
  payments: Payment[],
  expenses: Expense[],
): { totalContributions: number; totalExpenses: number; net: number } {
  const totalContributions = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalExpenses = expenses
    .filter((expense) => !expense.withdrawn)
    .reduce((sum, expense) => sum + expense.amount, 0);
  return {
    totalContributions,
    totalExpenses,
    net: totalContributions - totalExpenses,
  };
}

export function deriveFamilySummary(
  family: Family,
  payments: Payment[],
  asOfDate: Date,
): { totalPaid: number; totalExpected: number } {
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const start = family.createdAt?.toDate
    ? toMonthKey(family.createdAt.toDate())
    : toMonthKey(asOfDate);
  const end = toMonthKey(asOfDate);
  let months = 0;
  let cursor = start > end ? end : start;
  while (cursor <= end) {
    months += 1;
    cursor = stepMonthKey(cursor, 1);
  }
  return {
    totalPaid,
    totalExpected: family.contributionTarget * months,
  };
}

/**
 * Pure: per-family status for one month, active families only. Used by the
 * live subscription below and directly by screens that already hold the
 * household's payments (no extra listener).
 */
export function deriveFamilyMonthlyStatuses(
  families: Family[],
  paymentsByFamily: ReadonlyMap<string, Payment[]>,
  month: string,
): FamilyMonthlySummary[] {
  return families
    .filter((f) => f.active)
    .map((f) => {
      const total = sumPaidForFamilyInMonth(
        paymentsByFamily.get(f.id) ?? [],
        month,
      );
      return {
        familyId: f.id,
        month,
        totalPaid: total,
        target: f.contributionTarget,
        status: deriveStatus(total, f.contributionTarget),
      };
    });
}

/**
 * Per-family status for a household in a given month. One summary per active
 * family. Uses the shared household payments store — changing the month no
 * longer re-reads any payments (it is just a re-computation).
 */
export function subscribeFamilyMonthlyStatuses(
  householdId: string,
  month: string,
  callback: (summaries: FamilyMonthlySummary[]) => void,
): Unsubscribe {
  return subscribeHouseholdPayments(householdId, (s) => {
    callback(deriveFamilyMonthlyStatuses(s.families, s.paymentsByFamily, month));
  });
}

/**
 * Monthly summary for one household. totalCollected = sum of payments for
 * the month across all families (active AND inactive). Shares the same
 * listeners as the household page.
 */
export function subscribeHouseholdMonthlySummary(
  householdId: string,
  month: string,
  callback: (s: HouseholdMonthlySummary) => void,
): Unsubscribe {
  return subscribeHouseholdPayments(householdId, (s) => {
    const activeFamilies = s.families.filter((f) => f.active);
    const statusById = new Map(
      deriveFamilyMonthlyStatuses(s.families, s.paymentsByFamily, month).map(
        (x) => [x.familyId, x],
      ),
    );
    const familiesPaidFull = activeFamilies.filter(
      (f) =>
        statusById.get(f.id)?.status === "Met" ||
        statusById.get(f.id)?.status === "Over",
    ).length;
    const familiesPartial = activeFamilies.filter(
      (f) => statusById.get(f.id)?.status === "Partial",
    ).length;
    const familiesUnpaid = activeFamilies.filter(
      (f) =>
        statusById.get(f.id)?.status === "Unpaid" || !statusById.has(f.id),
    ).length;
    const totalCollected = s.payments
      .filter((p) => p.month === month)
      .reduce((sum, p) => sum + (p.amount ?? 0), 0);
    const totalTarget = activeFamilies.reduce(
      (sum, f) => sum + f.contributionTarget,
      0,
    );
    const collectionRate =
      totalTarget > 0 ? totalCollected / totalTarget : null;
    callback({
      householdId,
      month,
      totalFamilies: activeFamilies.length,
      familiesPaidFull,
      familiesPartial,
      familiesUnpaid,
      totalCollected,
      totalTarget,
      collectionRate,
    });
  });
}

/** Live monthly expense summary. */
export function subscribeMonthlyExpenseSummary(
  month: string,
  callback: (s: MonthlyExpenseSummary) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(getDb(), "expenses"), where("month", "==", month)),
    (snap) => {
      const docs = snap.docs.map((d) => d.data());
      const totalAdded = docs.reduce(
        (s, d) => s + (typeof d.amount === "number" ? (d.amount as number) : 0),
        0,
      );
      const totalWithdrawn = docs
        .filter((d) => d.withdrawn === true)
        .reduce(
          (s, d) =>
            s + (typeof d.amount === "number" ? (d.amount as number) : 0),
          0,
        );
      callback({
        month,
        totalAdded,
        totalWithdrawn,
        totalPending: totalAdded - totalWithdrawn,
      });
    },
  );
}

/** Live all-time expense summary. */
export function subscribeAllTimeExpenseSummary(
  callback: (s: AllTimeExpenseSummary) => void,
): Unsubscribe {
  return onSnapshot(collection(getDb(), "expenses"), (snap) => {
    const docs = snap.docs.map((d) => d.data());
    const totalAdded = docs.reduce(
      (s, d) => s + (typeof d.amount === "number" ? (d.amount as number) : 0),
      0,
    );
    const totalWithdrawn = docs
      .filter((d) => d.withdrawn === true)
      .reduce(
        (s, d) => s + (typeof d.amount === "number" ? (d.amount as number) : 0),
        0,
      );
    callback({ totalAdded, totalWithdrawn });
  });
}

/**
 * Live total of active (non-withdrawn) recurring expenses scheduled for a
 * given month. Used by the Expenses page warning chip to compare against
 * expected family contributions for a future month.
 */
export function subscribeRecurringTotalForMonth(
  month: string,
  callback: (total: number) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(getDb(), "expenses"), where("month", "==", month)),
    (snap) => {
      const total = snap.docs.reduce((s, d) => {
        const data = d.data();
        if (data.isRecurring !== true) return s;
        if (data.withdrawn === true) return s;
        return s + (typeof data.amount === "number" ? (data.amount as number) : 0);
      }, 0);
      callback(total);
    },
  );
}
