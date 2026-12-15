/**
 * Atomicity invariants for addContribution / deleteContribution — the pool
 * (money on hand) side of Sambhaavana.
 *
 *   - addContribution must commit the row AND the MOH bump in a single
 *     transaction; the MOH bump is exactly +amount.
 *   - addContribution must not create a row when the settings read fails
 *     (rollback guarantee).
 *   - deleteContribution must commit the row delete AND the MOH refund in a
 *     single transaction; the refund is exactly -amount.
 */
import { describe, expect, it } from "vitest";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  terminate,
} from "firebase/firestore";
import { initializeApp, deleteApp } from "firebase/app";
import * as contributions from "@/lib/services/contributions";
import * as client from "@/lib/firebase/client";

describe("contributions — module shape (regression: Sambhaavana MOH)", () => {
  it("exports addContribution and deleteContribution as async functions", () => {
    expect(typeof contributions.addContribution).toBe("function");
    expect(typeof contributions.deleteContribution).toBe("function");
  });

  it("does NOT expose updateContribution (contributions are add/delete only)", () => {
    expect(
      (contributions as unknown as Record<string, unknown>)
        .updateContribution,
    ).toBeUndefined();
  });
});

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)(
  "contributions — atomicity with moneyOnHand (requires emulator)",
  () => {
    async function readMoh(db: ReturnType<typeof initializeFirestore>) {
      const snap = await getDoc(doc(db, "settings", "global"));
      return (snap.data()?.moneyOnHand as number | undefined) ?? 0;
    }

    it(
      "addContribution commits the row AND the +amount MOH bump together",
      async () => {
        const app = initializeApp(
          {
            apiKey: "demo",
            projectId: "contribs-add-test",
            appId: "1:0:web:0",
          },
          "contribs-add-test",
        );
        const db = initializeFirestore(app, {}, "contribs-add-test");

        try {
          await setDoc(doc(db, "settings", "global"), {
            defaultContributionTarget: 200,
            openingBalance: 1000,
            currency: "INR",
            moneyOnHand: 1000,
            updatedAt: serverTimestamp(),
            updatedBy: "test",
          });

          const realGetDb = client.getDb;
          (client as { getDb: typeof realGetDb }).getDb = () => db;

          const id = await contributions.addContribution("test-uid", {
            contributorName: "Well-wisher",
            amount: 500,
            date: new Date("2026-12-15"),
            note: null,
          });

          // Row exists with the entered amount and a serial receipt number.
          const rowSnap = await getDoc(doc(db, "contributions", id));
          expect(rowSnap.exists()).toBe(true);
          expect(rowSnap.data()?.amount).toBe(500);
          expect(rowSnap.data()?.receiptNo).toBe(1);

          // Pool went UP by the contribution amount — atomically.
          expect(await readMoh(db)).toBe(1500);
        } finally {
          const realGetDb = client.getDb;
          (client as unknown as { getDb: unknown }).getDb = realGetDb;
          await terminate(db);
          await deleteApp(app);
        }
      },
    );

    it(
      "addContribution rolls back when settings/global is missing (no row, no MOH shift)",
      async () => {
        const app = initializeApp(
          {
            apiKey: "demo",
            projectId: "contribs-rollback-test",
            appId: "1:0:web:0",
          },
          "contribs-rollback-test",
        );
        const db = initializeFirestore(app, {}, "contribs-rollback-test");

        try {
          // NOTE: settings/global deliberately NOT seeded.
          const realGetDb = client.getDb;
          (client as { getDb: typeof realGetDb }).getDb = () => db;

          await expect(
            contributions.addContribution("test-uid", {
              contributorName: "Well-wisher",
              amount: 500,
              date: new Date("2026-12-15"),
              note: null,
            }),
          ).rejects.toThrow(/settings\/global not initialised/);

          const rows = await getDocs(collection(db, "contributions"));
          expect(rows.size).toBe(0);
        } finally {
          const realGetDb = client.getDb;
          (client as unknown as { getDb: unknown }).getDb = realGetDb;
          await terminate(db);
          await deleteApp(app);
        }
      },
    );

    it(
      "deleteContribution refunds the pool: row delete AND the -amount MOH shift together",
      async () => {
        const app = initializeApp(
          {
            apiKey: "demo",
            projectId: "contribs-delete-test",
            appId: "1:0:web:0",
          },
          "contribs-delete-test",
        );
        const db = initializeFirestore(app, {}, "contribs-delete-test");

        try {
          await setDoc(doc(db, "settings", "global"), {
            defaultContributionTarget: 200,
            openingBalance: 1000,
            currency: "INR",
            moneyOnHand: 1500,
            updatedAt: serverTimestamp(),
            updatedBy: "test",
          });
          const rowRef = await addDoc(collection(db, "contributions"), {
            contributorName: "Well-wisher",
            amount: 500,
            date: new Date("2026-12-15"),
            note: null,
            addedAt: serverTimestamp(),
            addedBy: "test",
            receiptNo: 1,
          });

          const realGetDb = client.getDb;
          (client as { getDb: typeof realGetDb }).getDb = () => db;

          await contributions.deleteContribution(rowRef.id);

          const rowSnap = await getDoc(rowRef);
          expect(rowSnap.exists()).toBe(false);

          // Pool went back DOWN by the contribution amount — atomically.
          expect(await readMoh(db)).toBe(1000);
        } finally {
          const realGetDb = client.getDb;
          (client as unknown as { getDb: unknown }).getDb = realGetDb;
          await terminate(db);
          await deleteApp(app);
        }
      },
    );
  },
);
