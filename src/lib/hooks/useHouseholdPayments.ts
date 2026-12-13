"use client";

/**
 * useHouseholdPayments — live list of every payment under a household,
 * across all of its families (active AND soft-deleted, so old history stays
 * visible). Payments live at households/{hh}/families/{fid}/payments, so we
 * open one listener per family via the payments service.
 *
 * Listeners are keyed on the sorted family-id list, so a family snapshot that
 * only changes names/targets does not tear down and re-open every listener.
 */
import { useEffect, useMemo, useState } from "react";
import { subscribePayments } from "@/lib/services/payments";
import type { Family, Payment } from "@/lib/types";

export function useHouseholdPayments(
  householdId: string,
  families: Family[],
): { payments: Payment[]; loading: boolean } {
  const familyKey = useMemo(
    () =>
      families
        .map((f) => f.id)
        .sort()
        .join("|"),
    [families],
  );
  const [byFamily, setByFamily] = useState<Record<string, Payment[]>>({});

  useEffect(() => {
    const ids = familyKey ? familyKey.split("|") : [];
    setByFamily({});
    if (!householdId || ids.length === 0) return;
    const unsubs = ids.map((fid) =>
      subscribePayments(householdId, fid, (rows) => {
        setByFamily((cur) => ({ ...cur, [fid]: rows }));
      }),
    );
    return () => unsubs.forEach((off) => off());
  }, [householdId, familyKey]);

  const payments = useMemo(() => Object.values(byFamily).flat(), [byFamily]);
  const expected = familyKey ? familyKey.split("|").length : 0;
  const loading = Object.keys(byFamily).length < expected;

  return { payments, loading };
}
