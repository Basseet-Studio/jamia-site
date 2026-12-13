"use client";

import { useEffect, useState } from "react";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";
import { subscribeHouseholdPendingExpenses } from "@/lib/services/expenses";
import { deriveHouseholdFinancialSummary } from "@/lib/services/derived";
import type { Expense, Payment } from "@/lib/types";

/**
 * Household totals + the pending (non-withdrawn) household expenses.
 *
 * Payments come from the shared household store. Expenses use the same
 * service query the household page used to open separately
 * (subscribeHouseholdPendingExpenses), and the list is returned as
 * `pendingExpenses` so the page no longer opens a second copy.
 */
export function useHouseholdFinancialSummary(householdId: string): {
  totalContributions: number;
  totalExpenses: number;
  net: number;
  pendingExpenses: Expense[];
} {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  useEffect(
    () =>
      subscribeHouseholdPayments(householdId, (s) => setPayments(s.payments)),
    [householdId],
  );

  useEffect(
    () => subscribeHouseholdPendingExpenses(householdId, setExpenses),
    [householdId],
  );

  return {
    ...deriveHouseholdFinancialSummary(payments, expenses),
    pendingExpenses: expenses,
  };
}
