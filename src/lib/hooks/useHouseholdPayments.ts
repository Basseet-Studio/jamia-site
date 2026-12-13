"use client";

/**
 * useHouseholdPayments — families + every payment under a household (all
 * families, including soft-deleted), from the shared householdPaymentsStore.
 * Adds NO Firestore listeners of its own: every screen showing the same
 * household shares one families listener + one payments listener per family.
 *
 * The second argument is kept only for call-site compatibility; it is ignored.
 */
import { useEffect, useState } from "react";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";
import type { Family, Payment } from "@/lib/types";

export interface HouseholdPaymentsState {
  families: Family[];
  payments: Payment[];
  /** New Map on every update so useMemo deps see the change. */
  paymentsByFamily: ReadonlyMap<string, Payment[]>;
  /** True until families and every family's payments have loaded once. */
  loading: boolean;
}

const EMPTY: HouseholdPaymentsState = {
  families: [],
  payments: [],
  paymentsByFamily: new Map(),
  loading: true,
};

export function useHouseholdPayments(
  householdId: string,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _families?: Family[],
): HouseholdPaymentsState {
  const [state, setState] = useState<HouseholdPaymentsState>(EMPTY);

  useEffect(() => {
    setState(EMPTY);
    if (!householdId) return;
    return subscribeHouseholdPayments(householdId, (s) => {
      setState({
        families: s.families,
        payments: s.payments,
        paymentsByFamily: new Map(s.paymentsByFamily),
        loading: !s.ready,
      });
    });
  }, [householdId]);

  return state;
}
