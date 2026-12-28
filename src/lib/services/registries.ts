import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { getDb } from "@/lib/firebase/client";
import {
  birthRecordInputSchema,
  deathRecordInputSchema,
  type BirthRecordInput,
  type DeathRecordInput,
} from "@/lib/schemas/registry";
import type { BirthRecord, DeathRecord } from "@/lib/types";

function toDeath(id: string, data: Record<string, unknown>): DeathRecord {
  return {
    id,
    name: String(data.name ?? ""),
    householdId:
      typeof data.householdId === "string" && data.householdId
        ? data.householdId
        : null,
    houseName: String(data.houseName ?? ""),
    parentName: String(data.parentName ?? ""),
    age: typeof data.age === "number" ? data.age : null,
    dateOfDeath: String(data.dateOfDeath ?? ""),
    placeOfDeath: String(data.placeOfDeath ?? ""),
    createdAt: data.createdAt as DeathRecord["createdAt"],
    createdBy: String(data.createdBy ?? ""),
    updatedAt: (data.updatedAt as DeathRecord["updatedAt"]) ?? null,
    updatedBy: (data.updatedBy as DeathRecord["updatedBy"]) ?? null,
  };
}

function toBirth(id: string, data: Record<string, unknown>): BirthRecord {
  return {
    id,
    name: String(data.name ?? ""),
    householdId:
      typeof data.householdId === "string" && data.householdId
        ? data.householdId
        : null,
    houseName: String(data.houseName ?? ""),
    parentName: String(data.parentName ?? ""),
    dateOfBirth: String(data.dateOfBirth ?? ""),
    placeOfBirth: String(data.placeOfBirth ?? ""),
    createdAt: data.createdAt as BirthRecord["createdAt"],
    createdBy: String(data.createdBy ?? ""),
    updatedAt: (data.updatedAt as BirthRecord["updatedAt"]) ?? null,
    updatedBy: (data.updatedBy as BirthRecord["updatedBy"]) ?? null,
  };
}

export function subscribeDeathRecords(
  callback: (rows: DeathRecord[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(getDb(), "deathRecords"),
    (snap) => {
      callback(snap.docs.map((d) => toDeath(d.id, d.data())));
    },
    (error) => {
      onError?.(error);
    },
  );
}

export function subscribeBirthRecords(
  callback: (rows: BirthRecord[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(getDb(), "birthRecords"),
    (snap) => {
      callback(snap.docs.map((d) => toBirth(d.id, d.data())));
    },
    (error) => {
      onError?.(error);
    },
  );
}

export async function listDeathRecords(): Promise<DeathRecord[]> {
  const snap = await getDocs(collection(getDb(), "deathRecords"));
  return snap.docs.map((d) => toDeath(d.id, d.data()));
}

export async function listBirthRecords(): Promise<BirthRecord[]> {
  const snap = await getDocs(collection(getDb(), "birthRecords"));
  return snap.docs.map((d) => toBirth(d.id, d.data()));
}

export async function createDeathRecord(
  uid: string,
  input: DeathRecordInput,
): Promise<string> {
  const parsed = deathRecordInputSchema.parse(input);
  const ref = await addDoc(collection(getDb(), "deathRecords"), {
    ...parsed,
    createdAt: serverTimestamp(),
    createdBy: uid,
    updatedAt: null,
    updatedBy: null,
  });
  return ref.id;
}

export async function createBirthRecord(
  uid: string,
  input: BirthRecordInput,
): Promise<string> {
  const parsed = birthRecordInputSchema.parse(input);
  const ref = await addDoc(collection(getDb(), "birthRecords"), {
    ...parsed,
    createdAt: serverTimestamp(),
    createdBy: uid,
    updatedAt: null,
    updatedBy: null,
  });
  return ref.id;
}

export async function updateDeathRecord(
  uid: string,
  id: string,
  input: DeathRecordInput,
): Promise<void> {
  const parsed = deathRecordInputSchema.parse(input);
  await updateDoc(doc(getDb(), "deathRecords", id), {
    ...parsed,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });
}

export async function updateBirthRecord(
  uid: string,
  id: string,
  input: BirthRecordInput,
): Promise<void> {
  const parsed = birthRecordInputSchema.parse(input);
  await updateDoc(doc(getDb(), "birthRecords", id), {
    ...parsed,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });
}

export async function deleteDeathRecord(id: string): Promise<void> {
  await deleteDoc(doc(getDb(), "deathRecords", id));
}

export async function deleteBirthRecord(id: string): Promise<void> {
  await deleteDoc(doc(getDb(), "birthRecords", id));
}
