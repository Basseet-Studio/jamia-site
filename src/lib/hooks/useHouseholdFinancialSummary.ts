"use client";

import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
  type FirestoreError,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase/client";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";
import { deriveHouseholdFinancialSummary } from "@/lib/services/derived";
import { parseAttachmentFields } from "@/lib/services/attachments";
import type { Expense, Payment } from "@/lib/types";

function toExpense(id: string, data: Record<string, unknown>): Expense {
  return {
    id,
    name: String(data.name ?? ""),
    amount: typeof data.amount === "number" ? data.amount : 0,
    date: data.date as Expense["date"],
    month: String(data.month ?? ""),
    note: (data.note as Expense["note"]) ?? null,
    isRecurring: data.isRecurring === true,
    recurringId: (data.recurringId as Expense["recurringId"]) ?? null,
    withdrawn: data.withdrawn === true,
    withdrawnAt: (data.withdrawnAt as Expense["withdrawnAt"]) ?? null,
    withdrawnBy: (data.withdrawnBy as Expense["withdrawnBy"]) ?? null,
    addedAt: data.addedAt as Expense["addedAt"],
    addedBy: String(data.addedBy ?? ""),
    type: "household",
    householdId: (data.householdId as string | undefined) ?? null,
    familyId: (data.familyId as string | undefined) ?? null,
    mosqueSubCategory: null,
    ...parseAttachmentFields(data),
  };
}

export function useHouseholdFinancialSummary(householdId: string): {
  totalContributions: number;
  totalExpenses: number;
  net: number;
} {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Shared listeners — previously this hook opened its own families listener
  // plus a full payments listener per family, and re-opened ALL of them on
  // every families snapshot (the families array is new on every snapshot).
  useEffect(
    () =>
      subscribeHouseholdPayments(householdId, (s) => setPayments(s.payments)),
    [householdId],
  );

  useEffect(() => {
    const ref = query(
      collection(getDb(), "expenses"),
      where("type", "==", "household"),
      where("householdId", "==", householdId),
      where("withdrawn", "==", false),
    );
    return onSnapshot(
      ref,
      (snap) => {
        setExpenses(
          snap.docs.map((d) =>
            toExpense(d.id, d.data() as Record<string, unknown>),
          ),
        );
      },
      (error: FirestoreError) => {
        console.error("[jamia:expense] summary listener failed", {
          householdId,
          code: error.code,
          message: error.message,
        });
      },
    );
  }, [householdId]);

  return deriveHouseholdFinancialSummary(payments, expenses);
}
