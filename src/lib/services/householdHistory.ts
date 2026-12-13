import type { Payment } from "@/lib/types";

/** Sentinel family id for the household history table's "all families" filter. */
export const ALL_FAMILIES = "__all__";

/**
 * Household payment-history filters.
 * All-time keeps every month; a family filter keeps that family's rows only.
 */
export function filterHouseholdHistoryPayments(
  payments: Payment[],
  opts: {
    familyId: string;
    allTime: boolean;
    month: string;
  },
): Payment[] {
  return payments.filter((p) => {
    if (opts.familyId !== ALL_FAMILIES && p.familyId !== opts.familyId)
      return false;
    if (!opts.allTime && p.month !== opts.month) return false;
    return true;
  });
}
