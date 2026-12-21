/**
 * Settings service: singleton at `settings/global`.
 * Read on every screen; written only from /settings.
 */
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase/client";
import { updateSettingsSchema, type UpdateSettingsInput } from "@/lib/schemas/setting";
import { RECEIPT_ADDRESS, RECEIPT_TITLE_AR, RECEIPT_TITLE_ML } from "@/lib/brand";
import { isReceiptBrandingPath } from "@/lib/attachments/receiptPaths";
import type { Setting } from "@/lib/types";

function titleOrDefault(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : fallback;
}

function optionalPath(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function toSetting(data: Record<string, unknown>): Setting | null {
  if (
    typeof data.defaultContributionTarget !== "number" ||
    typeof data.openingBalance !== "number" ||
    typeof data.currency !== "string"
  ) {
    return null;
  }
  return {
    defaultContributionTarget: data.defaultContributionTarget,
    openingBalance: data.openingBalance,
    currency: data.currency,
    receiptTitleAr: titleOrDefault(data.receiptTitleAr, RECEIPT_TITLE_AR),
    receiptTitleMl: titleOrDefault(data.receiptTitleMl, RECEIPT_TITLE_ML),
    receiptAddress: titleOrDefault(data.receiptAddress, RECEIPT_ADDRESS),
    receiptSealPath: optionalPath(data.receiptSealPath),
    receiptQrPath: optionalPath(data.receiptQrPath),
  };
}

export async function getSettings(): Promise<Setting | null> {
  const snap = await getDoc(doc(getDb(), "settings", "global"));
  if (!snap.exists()) return null;
  return toSetting(snap.data());
}

/** Full settings row for dump export (includes moneyOnHand + actors). */
export async function getSettingsDump(): Promise<{
  defaultContributionTarget: number;
  openingBalance: number;
  currency: string;
  moneyOnHand: number;
  updatedAt: unknown;
  updatedBy: string | null;
  receiptTitleAr: string;
  receiptTitleMl: string;
  receiptAddress: string;
} | null> {
  const snap = await getDoc(doc(getDb(), "settings", "global"));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  if (
    typeof data.defaultContributionTarget !== "number" ||
    typeof data.openingBalance !== "number" ||
    typeof data.currency !== "string"
  ) {
    return null;
  }
  const opening = data.openingBalance;
  return {
    defaultContributionTarget: data.defaultContributionTarget,
    openingBalance: opening,
    currency: data.currency,
    moneyOnHand:
      typeof data.moneyOnHand === "number" ? data.moneyOnHand : opening,
    updatedAt: data.updatedAt ?? null,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : null,
    receiptTitleAr: titleOrDefault(data.receiptTitleAr, RECEIPT_TITLE_AR),
    receiptTitleMl: titleOrDefault(data.receiptTitleMl, RECEIPT_TITLE_ML),
    receiptAddress: titleOrDefault(data.receiptAddress, RECEIPT_ADDRESS),
  };
}

export function subscribeSettings(callback: (s: Setting | null) => void): Unsubscribe {
  return onSnapshot(doc(getDb(), "settings", "global"), (snap) => {
    if (!snap.exists()) {
      callback(null);
      return;
    }
    callback(toSetting(snap.data()));
  });
}

/**
 * Update settings. Money-on-hand adjustment for an opening-balance change
 * is handled by shifting the running total in a transaction (FR-039, SC-009).
 */
export async function updateSettings(
  uid: string,
  input: UpdateSettingsInput
): Promise<void> {
  const parsed = updateSettingsSchema.parse(input);
  if (
    parsed.receiptSealPath &&
    !isReceiptBrandingPath(parsed.receiptSealPath)
  ) {
    throw new Error("Invalid receipt seal path");
  }
  if (parsed.receiptQrPath && !isReceiptBrandingPath(parsed.receiptQrPath)) {
    throw new Error("Invalid receipt QR path");
  }

  await runTransaction(getDb(), async (tx) => {
    const ref = doc(getDb(), "settings", "global");
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error("settings/global is not initialised — run seed:settings first");
    }
    const current = toSetting(snap.data());
    if (!current) throw new Error("settings/global is malformed");

    const newOpening =
      parsed.openingBalance !== undefined ? parsed.openingBalance : current.openingBalance;
    const deltaOpening = newOpening - current.openingBalance;

    const next: Record<string, unknown> = {
      defaultContributionTarget:
        parsed.defaultContributionTarget ?? current.defaultContributionTarget,
      openingBalance: newOpening,
      currency: parsed.currency ?? current.currency,
      receiptTitleAr: parsed.receiptTitleAr ?? current.receiptTitleAr,
      receiptTitleMl: parsed.receiptTitleMl ?? current.receiptTitleMl,
      receiptAddress: parsed.receiptAddress ?? current.receiptAddress,
      receiptSealPath:
        parsed.receiptSealPath !== undefined
          ? parsed.receiptSealPath
          : current.receiptSealPath,
      receiptQrPath:
        parsed.receiptQrPath !== undefined
          ? parsed.receiptQrPath
          : current.receiptQrPath,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    };
    tx.update(ref, next);

    if (deltaOpening !== 0) {
      // Money on hand also lives on settings/global as a running total (T025).
      // Shift by deltaOpening in the same transaction.
      const currentMoH =
        typeof snap.data().moneyOnHand === "number"
          ? (snap.data().moneyOnHand as number)
          : current.openingBalance;
      tx.update(ref, { moneyOnHand: currentMoH + deltaOpening });
    }
  });
}
