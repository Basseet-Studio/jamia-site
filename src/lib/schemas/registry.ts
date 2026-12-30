import { z } from "zod";

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date as YYYY-MM-DD");

const personName = z.string().trim().min(1, "Name is required").max(80);
const optionalText = z.string().trim().max(120);
const houseName = z.string().trim().max(80);

export const deathRecordInputSchema = z.object({
  name: personName,
  householdId: z.string().min(1).nullable(),
  houseName,
  parentName: optionalText,
  age: z.number().int().min(0).max(150).nullable(),
  dateOfDeath: isoDate,
  placeOfDeath: optionalText,
});

export const birthRecordInputSchema = z.object({
  name: personName,
  householdId: z.string().min(1).nullable(),
  houseName,
  parentName: optionalText,
  dateOfBirth: isoDate,
  placeOfBirth: optionalText,
});

export const marriageRecordInputSchema = z.object({
  householdId: z.string().min(1).nullable(),
  houseName,
  groomName: personName,
  groomParentName: optionalText,
  brideName: personName,
  brideParentName: optionalText,
  brideHouseName: optionalText,
  dateOfMarriage: isoDate,
  placeOfMarriage: optionalText,
  mahr: optionalText,
  note: z.string().trim().max(280),
});

export type DeathRecordInput = z.infer<typeof deathRecordInputSchema>;
export type BirthRecordInput = z.infer<typeof birthRecordInputSchema>;
export type MarriageRecordInput = z.infer<typeof marriageRecordInputSchema>;
