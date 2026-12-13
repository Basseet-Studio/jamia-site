/**
 * householdPaymentsStore — ONE shared set of Firestore listeners per household.
 *
 * Why: before this, the household page alone opened the full payments
 * subcollection of every family 2–3 times (subscribeFamilyMonthlyStatuses,
 * useHouseholdFinancialSummary, payment history), and the dashboard did it
 * again per household. Every families snapshot (any family edit, soft-delete,
 * member change) tore down ALL payment listeners and re-read every payment.
 *
 * Now:
 *  - one families listener + one payments listener per family, shared by all
 *    subscribers (ref-counted);
 *  - family changes are diffed — only added/removed families attach/detach;
 *  - listeners stay alive for IDLE_MS after the last subscriber leaves, so
 *    navigating dashboard -> household -> back does not re-read everything.
 */
import type { Unsubscribe } from "firebase/firestore";
import { subscribeFamilies } from "@/lib/services/families";
import { subscribePayments } from "@/lib/services/payments";
import type { Family, Payment } from "@/lib/types";

export interface HouseholdPaymentsSnapshot {
  /** All families, active AND soft-deleted. */
  families: Family[];
  /** Every payment across all families of the household. */
  payments: Payment[];
  paymentsByFamily: ReadonlyMap<string, Payment[]>;
  /** True once families and every family's payments have loaded once. */
  ready: boolean;
}

type Listener = (s: HouseholdPaymentsSnapshot) => void;

const IDLE_MS = 5 * 60_000;

interface Entry {
  families: Family[];
  familiesLoaded: boolean;
  byFamily: Map<string, Payment[]>;
  unsubs: Map<string, Unsubscribe>;
  listeners: Set<Listener>;
  offFamilies: Unsubscribe | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  last: HouseholdPaymentsSnapshot | null;
}

const entries = new Map<string, Entry>();

function emit(entry: Entry): void {
  const payments: Payment[] = [];
  for (const f of entry.families) {
    const rows = entry.byFamily.get(f.id);
    if (rows) payments.push(...rows);
  }
  const ready =
    entry.familiesLoaded &&
    entry.families.every((f) => entry.byFamily.has(f.id));
  entry.last = {
    families: entry.families,
    payments,
    paymentsByFamily: entry.byFamily,
    ready,
  };
  const snap = entry.last;
  entry.listeners.forEach((l) => l(snap));
}

function start(householdId: string): Entry {
  const entry: Entry = {
    families: [],
    familiesLoaded: false,
    byFamily: new Map(),
    unsubs: new Map(),
    listeners: new Set(),
    offFamilies: null,
    idleTimer: null,
    last: null,
  };
  entry.offFamilies = subscribeFamilies(householdId, (families: Family[]) => {
    entry.families = families;
    entry.familiesLoaded = true;
    const wanted = new Set(families.map((f) => f.id));
    // Detach removed families.
    for (const [fid, off] of entry.unsubs) {
      if (!wanted.has(fid)) {
        off();
        entry.unsubs.delete(fid);
        entry.byFamily.delete(fid);
      }
    }
    // Attach only NEW families — existing listeners are kept.
    for (const fid of wanted) {
      if (entry.unsubs.has(fid)) continue;
      entry.unsubs.set(
        fid,
        subscribePayments(householdId, fid, (rows: Payment[]) => {
          entry.byFamily.set(fid, rows);
          emit(entry);
        }),
      );
    }
    emit(entry);
  });
  return entry;
}

function stop(householdId: string, entry: Entry): void {
  entry.offFamilies?.();
  entry.unsubs.forEach((off) => off());
  entry.unsubs.clear();
  entries.delete(householdId);
}

export function subscribeHouseholdPayments(
  householdId: string,
  listener: Listener,
): Unsubscribe {
  let entry = entries.get(householdId);
  if (!entry) {
    entry = start(householdId);
    entries.set(householdId, entry);
  }
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }
  entry.listeners.add(listener);
  if (entry.last) listener(entry.last);

  const e = entry;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    e.listeners.delete(listener);
    if (e.listeners.size === 0 && !e.idleTimer) {
      e.idleTimer = setTimeout(() => {
        e.idleTimer = null;
        if (e.listeners.size === 0 && entries.get(householdId) === e) {
          stop(householdId, e);
        }
      }, IDLE_MS);
    }
  };
}
