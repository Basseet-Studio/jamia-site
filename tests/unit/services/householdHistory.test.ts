/**
 * Household payment history + receipt printing (history commit).
 */
import { afterEach, describe, expect, it } from "vitest";
import { prefersNewTabPrint } from "@/lib/services/receiptPdfClient";
import {
  ALL_FAMILIES,
  filterHouseholdHistoryPayments,
} from "@/lib/services/householdHistory";
import type { Payment } from "@/lib/types";

function payment(id: string, familyId: string, month: string): Payment {
  return {
    id,
    householdId: "hh",
    familyId,
    amount: 10,
    date: null as unknown as Payment["date"],
    month,
    note: null,
    recordedAt: null as unknown as Payment["recordedAt"],
    recordedBy: "u",
    coverageGroupId: null,
  };
}

const rows = [
  payment("a1", "fam-a", "2026-11"),
  payment("a2", "fam-a", "2026-12"),
  payment("b1", "fam-b", "2026-12"),
];

const originalUA = navigator.userAgent;
const originalPlatform = navigator.platform;

afterEach(() => {
  Object.defineProperty(navigator, "userAgent", {
    value: originalUA,
    configurable: true,
  });
  Object.defineProperty(navigator, "platform", {
    value: originalPlatform,
    configurable: true,
  });
  Object.defineProperty(navigator, "maxTouchPoints", {
    value: 0,
    configurable: true,
  });
});

describe("filterHouseholdHistoryPayments", () => {
  it("keeps every month by default and can narrow by family or month", () => {
    expect(
      filterHouseholdHistoryPayments(rows, {
        familyId: ALL_FAMILIES,
        allTime: true,
        month: "2026-12",
      }).map((p) => p.id),
    ).toEqual(["a1", "a2", "b1"]);

    expect(
      filterHouseholdHistoryPayments(rows, {
        familyId: "fam-a",
        allTime: true,
        month: "2026-12",
      }).map((p) => p.id),
    ).toEqual(["a1", "a2"]);

    expect(
      filterHouseholdHistoryPayments(rows, {
        familyId: ALL_FAMILIES,
        allTime: false,
        month: "2026-12",
      }).map((p) => p.id),
    ).toEqual(["a2", "b1"]);

    expect(
      filterHouseholdHistoryPayments(rows, {
        familyId: "fam-a",
        allTime: false,
        month: "2026-12",
      }).map((p) => p.id),
    ).toEqual(["a2"]);
  });
});

describe("prefersNewTabPrint", () => {
  it("opens a tab for Safari, Firefox, and phones, and uses an iframe for Chrome", () => {
    const setUA = (ua: string, platform = "MacIntel", touch = 0) => {
      Object.defineProperty(navigator, "userAgent", {
        value: ua,
        configurable: true,
      });
      Object.defineProperty(navigator, "platform", {
        value: platform,
        configurable: true,
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        value: touch,
        configurable: true,
      });
    };

    setUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    );
    expect(prefersNewTabPrint()).toBe(false);

    setUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    );
    expect(prefersNewTabPrint()).toBe(true);

    setUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0",
    );
    expect(prefersNewTabPrint()).toBe(true);

    setUA(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    );
    expect(prefersNewTabPrint()).toBe(true);

    setUA("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36");
    expect(prefersNewTabPrint()).toBe(true);
  });
});
