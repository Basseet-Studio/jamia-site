import {
  collection,
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase/client";
import {
  contributionSchema,
  type ContributionSchema,
} from "@/lib/schemas/contribution";
import {
  attachmentFieldsFromInput,
  deleteReceiptAttachment,
  parseAttachmentFields,
  uploadReceiptAttachment,
} from "@/lib/services/attachments";
import type { Contribution } from "@/lib/types";
import {
  getSettingsSnapInTx,
  moneyOnHandFromData,
  shiftMoneyOnHandInTx,
} from "@/lib/services/moneyOnHand";
import { nextReceiptNumbers } from "@/lib/services/receiptSerial";

function toContribution(id: string, data: Record<string, unknown>): Contribution {
  return {
    id,
    contributorName: String(data.contributorName ?? ""),
    amount: typeof data.amount === "number" ? data.amount : 0,
    date: data.date as Contribution["date"],
    note: (data.note as Contribution["note"]) ?? null,
    addedAt: data.addedAt as Contribution["addedAt"],
    addedBy: String(data.addedBy ?? ""),
    receiptNo:
      typeof data.receiptNo === "number" && data.receiptNo > 0
        ? Math.trunc(data.receiptNo)
        : null,
    ...parseAttachmentFields(data),
  };
}

export async function addContribution(
  uid: string,
  input: ContributionSchema,
  attachmentFile?: File | null,
): Promise<string> {
  const parsed = contributionSchema.parse(input);
  const db = getDb();
  const newRef = doc(collection(db, "contributions"));
  const attachment = attachmentFile
    ? await uploadReceiptAttachment("contributions", newRef.id, attachmentFile)
    : null;
  await runTransaction(db, async (tx) => {
    const { ref: settingsRef, data: settingsData } =
      await getSettingsSnapInTx(tx);
    const { numbers, field, nextSeq } = nextReceiptNumbers(
      settingsData,
      "contribution",
      1,
    );
    // Sambhaavana is real money in — shift MoH atomically with the row write.
    // One settings read, one settings update: shiftMoneyOnHandInTx re-reads
    // settings/global, and a tx.get AFTER the tx.update below would abort on
    // the emulator ("all reads before all writes"; see payments.ts note).
    tx.update(settingsRef, {
      [field]: nextSeq,
      moneyOnHand: moneyOnHandFromData(settingsData) + parsed.amount,
      updatedAt: serverTimestamp(),
    });
    tx.set(newRef, {
      contributorName: parsed.contributorName,
      amount: parsed.amount,
      date: parsed.date,
      note: parsed.note,
      addedAt: serverTimestamp(),
      addedBy: uid,
      receiptNo: numbers[0],
      ...attachmentFieldsFromInput(attachment),
    });
  });
  return newRef.id;
}

export async function deleteContribution(contributionId: string): Promise<void> {
  const ref = doc(getDb(), "contributions", contributionId);
  let attachmentPath: string | null = null;
  await runTransaction(getDb(), async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const data = snap.data() as Record<string, unknown>;
    attachmentPath =
      typeof data.attachmentPath === "string"
        ? (data.attachmentPath as string)
        : null;
    const amount = typeof data.amount === "number" ? data.amount : 0;
    // Deleting a Sambhaavana takes the money back out of MoH, atomically.
    await shiftMoneyOnHandInTx(tx, -amount);
    tx.delete(ref);
  });
  if (attachmentPath) {
    try {
      await deleteReceiptAttachment(attachmentPath);
    } catch {
      // best-effort storage cleanup
    }
  }
}

export async function listContributions(): Promise<Contribution[]> {
  const snap = await getDocs(collection(getDb(), "contributions"));
  return snap.docs.map((d) =>
    toContribution(d.id, d.data() as Record<string, unknown>),
  );
}

export { toContribution };
