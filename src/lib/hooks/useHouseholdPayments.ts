"use client";

/**
 * useHouseholdPayments — every payment under a household (all families,
 * including soft-deleted). Uses the shared householdPaymentsStore, so it adds
 * NO extra Firestore reads when the household page is already open.
 *
 * The second argument is kept only for call-site compatibility; it is ignored.
 */
import { useEffect, useState } from "react";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";
import type { Family, Payment } from "@/lib/types";

export function useHouseholdPayments(
  householdId: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _families?: Family[],
): { payments: Payment[]; loading: boolean } {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!householdId) return;
    setLoading(true);
    return subscribeHouseholdPayments(householdId, (s) => {
      setPayments(s.payments);
      setLoading(!s.ready);
    });
  }, [householdId]);

  return { payments, loading };
}
