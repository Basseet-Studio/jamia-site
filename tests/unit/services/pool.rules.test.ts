/**
 * Pool (money-on-hand) end-to-end verification — runs the REAL services
 * against the Firebase emulators with firestore.rules ENFORCED and a signed-in
 * owner. Proves the whole chain the mosque reported:
 *
 *   1. recordPayment adds to the pool.
 *   2. addContribution (Sambhaavana) adds to the pool.
 *   3. Recurring Chelavakal: template → add-for-month → withdraw succeeds for
 *      a full admin under the FIXED rules (this exact flow used to fail with
 *      "Missing or insufficient permissions") and the withdraw takes from
 *      the pool.
 *   4. recalculateMoneyOnHand includes Sambhaavana in the rebuild.
 *   5. deleteContribution refunds the pool.
 *
 * Gated behind POOL_VERIFY=1 so the normal unit run skips it. To run:
 *
 *   # Terminal 1 — auth + firestore emulators (rules enforced).
 *   # firebase-tools 15 needs Java 21+; this Mac has it at
 *   # /opt/homebrew/opt/openjdk@21 (system java is 17 and will fail):
 *   PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" \
 *     npx firebase-tools emulators:start --only auth,firestore
 *
 *   # Terminal 2:
 *   POOL_VERIFY=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *   NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true \
 *   NEXT_PUBLIC_FIREBASE_PROJECT_ID=pool-rules-verify \
 *   NEXT_PUBLIC_FIREBASE_API_KEY=demo \
 *   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo \
 *   NEXT_PUBLIC_FIREBASE_APP_ID=1:0:web:0 \
 *   npx vitest run tests/unit/services/pool.rules.test.ts
 */
// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { getDb, getFirebaseAuth } from "@/lib/firebase/client";
import { addContribution, deleteContribution } from "@/lib/services/contributions";
import { createHousehold } from "@/lib/services/households";
import { createFamily } from "@/lib/services/families";
import { recordPayment } from "@/lib/services/payments";
import {
  addRecurringForMonth,
  createRecurringTemplate,
} from "@/lib/services/recurring";
import { withdrawExpense } from "@/lib/services/expenses";
import { recalculateMoneyOnHand } from "@/lib/services/recalculateMoneyOnHand";

const OPENING = 1000;
const EMAIL = "owner@pool-verify.test";
const PASSWORD = "pool-verify-pass-123";

async function readMoh(): Promise<number> {
  const snap = await getDoc(doc(getDb(), "settings", "global"));
  return (snap.data()?.moneyOnHand as number | undefined) ?? 0;
}

describe.skipIf(
  !(process.env.POOL_VERIFY === "1" && process.env.FIRESTORE_EMULATOR_HOST),
)("pool — money on hand end-to-end (requires emulators + POOL_VERIFY=1)", () => {
  it(
    "payments and Sambhaavana fill the pool; recurring withdraw drains it",
    { timeout: 120_000 },
    async () => {
      const auth = getFirebaseAuth();
      const db = getDb();
      // Node has no `window`, so client.ts's browser-only auto-connect is
      // skipped — wire the emulators explicitly before the first request.
      try {
        connectFirestoreEmulator(db, "127.0.0.1", 8080);
      } catch {
        // already connected
      }
      try {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", {
          disableWarnings: true,
        });
      } catch {
        // already connected
      }

      // The emulator keeps documents between runs — clear this project's data
      // so the scenario (and its absolute sums) are deterministic on every
      // re-run. Auth users are separate; the sign-in fallback below handles
      // those.
      try {
        await fetch(
          "http://127.0.0.1:8080/emulator/v1/projects/pool-rules-verify/databases/(default)/documents",
          { method: "DELETE" },
        );
      } catch {
        // Fresh emulator — nothing to clear.
      }

      // Sign in (auth emulator keeps users across re-runs — fall back to sign-in).
      let cred;
      try {
        cred = await createUserWithEmailAndPassword(auth, EMAIL, PASSWORD);
      } catch {
        cred = await signInWithEmailAndPassword(auth, EMAIL, PASSWORD);
      }
      const uid = cred.user.uid;

      // Self-bootstrap the staff doc (rule: a signed-in user may create
      // their own owner/admin doc).
      await setDoc(doc(db, "staff", uid), {
        email: EMAIL,
        displayName: "Pool Verify Owner",
        role: "owner",
      });

      // Seed the pool at OPENING.
      await setDoc(doc(db, "settings", "global"), {
        defaultContributionTarget: 500,
        openingBalance: OPENING,
        currency: "INR",
        moneyOnHand: OPENING,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
      expect(await readMoh()).toBe(OPENING);

      // 1) Varisankya (payment) fills the pool.
      const householdId = await createHousehold(uid, {
        name: "Pool Verify HH",
      });
      const familyId = await createFamily(uid, {
        householdId,
        name: "Pool Verify Family",
        contributionTarget: 500,
      });
      await recordPayment(uid, {
        householdId,
        familyId,
        amount: 500,
        date: new Date("2026-12-15"),
        note: null,
      });
      expect(await readMoh()).toBe(OPENING + 500);

      // 2) Sambhaavana (contribution) fills the pool.
      const contributionId = await addContribution(uid, {
        contributorName: "Well-wisher",
        amount: 300,
        date: new Date("2026-12-15"),
        note: null,
      });
      expect(await readMoh()).toBe(OPENING + 500 + 300);

      // 3) Recurring Chelavakal — the reported bug: template → add for the
      //    month → withdraw. Under the pre-fix rules this withdraw was denied
      //    for a full admin ("Missing or insufficient permissions").
      const templateId = await createRecurringTemplate(uid, {
        name: "Asif Iqbal",
        amount: 200,
        description: null,
        type: "mosque",
        mosqueSubCategory: "salary",
      });
      const expenseId = await addRecurringForMonth(uid, templateId, "2026-12");
      await withdrawExpense(uid, expenseId);
      const expenseSnap = await getDoc(doc(db, "expenses", expenseId));
      expect(expenseSnap.data()?.withdrawn).toBe(true);
      expect(await readMoh()).toBe(OPENING + 500 + 300 - 200);

      // 4) Recalculate includes Sambhaavana in the rebuild formula.
      const result = await recalculateMoneyOnHand(uid);
      expect(result.paymentsSum).toBe(500);
      expect(result.contributionsSum).toBe(300);
      expect(result.withdrawnSum).toBe(200);
      expect(result.next).toBe(OPENING + 500 + 300 - 200);
      expect(await readMoh()).toBe(OPENING + 500 + 300 - 200);

      // 5) Deleting a Sambhaavana refunds the pool.
      await deleteContribution(contributionId);
      expect(await readMoh()).toBe(OPENING + 500 - 200);

      // No orphan contribution row left behind.
      const contributionSnap = await getDoc(
        doc(db, "contributions", contributionId),
      );
      expect(contributionSnap.exists()).toBe(false);
    },
  );
});
