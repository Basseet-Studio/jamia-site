/**
 * Shared household payment listeners (reads commit).
 * Stubs the per-family Firestore subscriptions so we can count how many
 * times they are opened.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Family, Payment } from "@/lib/types";

type FamilyCb = (families: Family[]) => void;
type PaymentCb = (rows: Payment[]) => void;

const mocks = vi.hoisted(() => ({
  familySubs: [] as Array<{
    householdId: string;
    cb: (families: Family[]) => void;
    unsub: ReturnType<typeof vi.fn>;
  }>,
  paymentSubs: [] as Array<{
    householdId: string;
    familyId: string;
    cb: (rows: Payment[]) => void;
    unsub: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("@/lib/services/families", () => ({
  subscribeFamilies: (householdId: string, cb: FamilyCb) => {
    const unsub = vi.fn();
    mocks.familySubs.push({ householdId, cb, unsub });
    return () => unsub();
  },
}));

vi.mock("@/lib/services/payments", () => ({
  subscribePayments: (
    householdId: string,
    familyId: string,
    cb: PaymentCb,
  ) => {
    const unsub = vi.fn();
    mocks.paymentSubs.push({ householdId, familyId, cb, unsub });
    return () => unsub();
  },
}));

import { subscribeFamilyMonthlyStatuses } from "@/lib/services/derived";
import { subscribeHouseholdPayments } from "@/lib/services/householdPaymentsStore";

const IDLE_MS = 5 * 60_000;

function family(
  id: string,
  opts: { active?: boolean; target?: number } = {},
): Family {
  return {
    id,
    householdId: "hh",
    name: id,
    contributionTarget: opts.target ?? 100,
    createdAt: null as unknown as Family["createdAt"],
    createdBy: "u",
    active: opts.active ?? true,
    deletedAt: null,
    deletedBy: null,
    memberCount: 0,
    memberNames: [],
    updatedAt: null,
    updatedBy: null,
  };
}

function payment(
  id: string,
  familyId: string,
  month: string,
  amount: number,
): Payment {
  return {
    id,
    householdId: "hh",
    familyId,
    amount,
    date: null as unknown as Payment["date"],
    month,
    note: null,
    recordedAt: null as unknown as Payment["recordedAt"],
    recordedBy: "u",
    coverageGroupId: null,
  };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  mocks.familySubs.length = 0;
  mocks.paymentSubs.length = 0;
});

describe("subscribeHouseholdPayments", () => {
  it("shares one listener set and does not re-read when families snapshot again", () => {
    const statuses: string[] = [];
    const seen: number[] = [];
    const offStatuses = subscribeFamilyMonthlyStatuses("hh-share", "2026-12", (rows) => {
      statuses.push(rows.map((r) => `${r.familyId}:${r.status}`).join(","));
    });
    const offPayments = subscribeHouseholdPayments("hh-share", (s) => {
      seen.push(s.payments.length);
    });

    expect(mocks.familySubs).toHaveLength(1);
    expect(mocks.paymentSubs).toHaveLength(0);

    mocks.familySubs[0]!.cb([
      family("a", { target: 100 }),
      family("b", { active: false, target: 50 }),
    ]);
    expect(mocks.paymentSubs.map((s) => s.familyId).sort()).toEqual(["a", "b"]);

    const payA = mocks.paymentSubs.find((s) => s.familyId === "a")!;
    const payB = mocks.paymentSubs.find((s) => s.familyId === "b")!;
    payA.cb([
      payment("p1", "a", "2026-12", 100),
      payment("p2", "a", "2026-11", 40),
    ]);
    payB.cb([payment("p3", "b", "2026-12", 20)]);

    // Inactive family is excluded from statuses; its payment still counts in the shared list.
    expect(statuses.at(-1)).toBe("a:Met");
    expect(seen.at(-1)).toBe(3);

    // Same families, new array (name/target edit). Must not open new payment listeners.
    mocks.familySubs[0]!.cb([
      family("a", { target: 80 }),
      family("b", { active: false, target: 50 }),
    ]);
    expect(mocks.paymentSubs).toHaveLength(2);
    expect(payA.unsub).not.toHaveBeenCalled();
    expect(payB.unsub).not.toHaveBeenCalled();
    // Target dropped to 80, December payment is 100 → Over. No new reads.
    expect(statuses.at(-1)).toBe("a:Over");

    // Changing month is a new subscriber, not a new Firestore listener.
    const offNov = subscribeFamilyMonthlyStatuses("hh-share", "2026-11", (rows) => {
      statuses.push(rows.map((r) => `${r.familyId}:${r.status}`).join(","));
    });
    expect(mocks.familySubs).toHaveLength(1);
    expect(mocks.paymentSubs).toHaveLength(2);
    expect(statuses.at(-1)).toBe("a:Partial");

    offStatuses();
    offNov();
    expect(mocks.familySubs[0]!.unsub).not.toHaveBeenCalled();
    offPayments();
  });

  it("attaches only changed families and keeps listeners during the idle window", () => {
    vi.useFakeTimers();
    const deliveries: number[] = [];
    const off = subscribeHouseholdPayments("hh-idle", (s) => {
      deliveries.push(s.payments.length);
    });

    mocks.familySubs[0]!.cb([family("a"), family("b")]);
    mocks.paymentSubs.find((s) => s.familyId === "a")!.cb([
      payment("p1", "a", "2026-12", 10),
    ]);
    mocks.paymentSubs.find((s) => s.familyId === "b")!.cb([
      payment("p2", "b", "2026-12", 10),
    ]);
    expect(mocks.paymentSubs).toHaveLength(2);

    // Drop b, add c. Only b's listener is closed; a stays.
    mocks.familySubs[0]!.cb([family("a"), family("c")]);
    const closed = mocks.paymentSubs.filter((s) => s.unsub.mock.calls.length > 0);
    expect(closed.map((s) => s.familyId)).toEqual(["b"]);
    expect(mocks.paymentSubs.map((s) => s.familyId)).toEqual(["a", "b", "c"]);
    expect(mocks.paymentSubs.find((s) => s.familyId === "a")!.unsub).not.toHaveBeenCalled();

    off();
    expect(mocks.familySubs[0]!.unsub).not.toHaveBeenCalled();

    // Coming back before the idle timeout reuses the same listeners and replays the snapshot.
    const off2 = subscribeHouseholdPayments("hh-idle", (s) => {
      deliveries.push(s.payments.length);
    });
    expect(mocks.familySubs).toHaveLength(1);
    expect(mocks.paymentSubs.filter((s) => s.familyId === "c")).toHaveLength(1);
    expect(deliveries.at(-1)).toBe(1);

    off2();
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(mocks.familySubs[0]!.unsub).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(mocks.familySubs[0]!.unsub).toHaveBeenCalledOnce();
    expect(
      mocks.paymentSubs.find((s) => s.familyId === "a")!.unsub,
    ).toHaveBeenCalledOnce();
    expect(
      mocks.paymentSubs.find((s) => s.familyId === "c")!.unsub,
    ).toHaveBeenCalledOnce();
  });
});
