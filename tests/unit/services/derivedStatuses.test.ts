/**
 * deriveFamilyMonthlyStatuses — pure status math the household page now
 * computes in memory from the shared store (no listener per month).
 */
import { describe, expect, it } from "vitest";
import { deriveFamilyMonthlyStatuses } from "@/lib/services/derived";
import type { Family, Payment } from "@/lib/types";

function family(id: string, target: number, active = true): Family {
  return {
    id,
    householdId: "hh",
    name: id,
    contributionTarget: target,
    createdAt: null as unknown as Family["createdAt"],
    createdBy: "u",
    active,
    deletedAt: null,
    deletedBy: null,
    memberCount: 0,
    memberNames: [],
    updatedAt: null,
    updatedBy: null,
  };
}

function payment(familyId: string, month: string, amount: number): Payment {
  return {
    id: `${familyId}-${month}-${amount}`,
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

describe("deriveFamilyMonthlyStatuses", () => {
  const families = [
    family("unpaid", 100),
    family("partial", 100),
    family("met", 100),
    family("over", 100),
    family("removed", 100, false),
  ];
  const byFamily = new Map<string, Payment[]>([
    ["partial", [payment("partial", "2026-12", 40)]],
    ["met", [payment("met", "2026-12", 60), payment("met", "2026-12", 40)]],
    ["over", [payment("over", "2026-12", 150), payment("over", "2026-11", 100)]],
    ["removed", [payment("removed", "2026-12", 100)]],
  ]);

  it("derives each status for the month and skips inactive families", () => {
    const rows = deriveFamilyMonthlyStatuses(families, byFamily, "2026-12");
    expect(rows.map((r) => `${r.familyId}:${r.status}:${r.totalPaid}`)).toEqual([
      "unpaid:Unpaid:0",
      "partial:Partial:40",
      "met:Met:100",
      "over:Over:150",
    ]);
  });

  it("switching month only re-computes from the same data", () => {
    const rows = deriveFamilyMonthlyStatuses(families, byFamily, "2026-11");
    expect(rows.find((r) => r.familyId === "over")?.status).toBe("Met");
    expect(rows.find((r) => r.familyId === "met")?.status).toBe("Unpaid");
  });
});
