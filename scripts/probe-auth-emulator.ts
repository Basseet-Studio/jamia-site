/* Probe: is the auth emulator reachable from Node with the web SDK? */
import { initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
} from "firebase/auth";

const app = initializeApp({
  apiKey: "demo",
  authDomain: "demo",
  projectId: "pool-rules-verify",
  appId: "1:0:web:0",
});
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

async function main() {
  try {
    const email = `probe-${Date.now()}@pool-verify.test`;
    const cred = await createUserWithEmailAndPassword(auth, email, "probe-pass-123");
    console.log("PROBE_OK uid=", cred.user.uid);
    process.exit(0);
  } catch (e) {
    console.log("PROBE_FAIL", (e as Error & { code?: string }).code, (e as Error).message);
    process.exit(1);
  }
}

void main();
