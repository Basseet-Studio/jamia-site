import type { Timestamp } from "firebase/firestore";

export type AdminRole = "owner" | "admin" | "clerk";

export interface Admin {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  addedAt: Timestamp;
}

export interface Setting {
  defaultContributionTarget: number;
  openingBalance: number;
  currency: string;
  receiptTitleAr: string;
  receiptTitleMl: string;
  receiptAddress: string;
  receiptSealPath: string | null;
  receiptQrPath: string | null;
}

export interface Household {
  id: string;
  name: string;
  createdAt: Timestamp;
  createdBy: string;
  active: boolean;
  deletedAt: Timestamp | null;
  deletedBy: string | null;
}

export interface Family {
  id: string;
  householdId: string;
  name: string;
  contributionTarget: number;
  createdAt: Timestamp;
  createdBy: string;
  active: boolean;
  deletedAt: Timestamp | null;
  deletedBy: string | null;
  // Per-family member census metadata. memberCount MUST equal memberNames.length.
  memberCount: number;
  memberNames: string[];
  updatedAt: Timestamp | null;
  updatedBy: string | null;
}

export interface TransactionAttachment {
  attachmentPath?: string | null;
  attachmentFileName?: string | null;
  attachmentMimeType?: string | null;
}

export interface Payment extends TransactionAttachment {
  id: string;
  householdId: string;
  familyId: string;
  amount: number;
  date: Timestamp;
  month: string;
  note: string | null;
  recordedAt: Timestamp;
  recordedBy: string;
  // 003 — null for legacy single payments; UUID v4 for cascaded docs.
  coverageGroupId: string | null;
  /** Per-type printed serial (P-n). Null on legacy rows until backfill. */
  receiptNo?: number | null;
}

export interface Contribution extends TransactionAttachment {
  id: string;
  contributorName: string;
  amount: number;
  date: Timestamp;
  note: string | null;
  addedAt: Timestamp;
  addedBy: string;
  /** Per-type printed serial (C-n). Null on legacy rows until backfill. */
  receiptNo?: number | null;
}

// 002: expense "household" (linked to a household) or "mosque".
export type ExpenseType = "household" | "mosque";
// 002: sub-category on mosque-scoped expenses and templates.
export type MosqueSubCategory = "maintenance" | "salary" | "other";

export interface Expense extends TransactionAttachment {
  id: string;
  name: string;
  amount: number;
  date: Timestamp;
  month: string;
  note: string | null;
  isRecurring: boolean;
  recurringId: string | null;
  withdrawn: boolean;
  withdrawnAt: Timestamp | null;
  withdrawnBy: string | null;
  addedAt: Timestamp;
  addedBy: string;
  // 002 fields
  type: ExpenseType;
  householdId: string | null;
  familyId: string | null;
  mosqueSubCategory: MosqueSubCategory | null;
  /** Per-type printed serial (E-n). Null on legacy rows until backfill. */
  receiptNo?: number | null;
}

export interface RecurringTemplate {
  id: string;
  name: string;
  amount: number;
  description: string | null;
  active: boolean;
  createdAt: Timestamp;
  createdBy: string;
  // Mosque-only — household recurring templates are not allowed by product
  // decision. `type` and `mosqueSubCategory` are always set; the household
  // linkage fields are always null and retained only for legacy-row reads.
  type: ExpenseType;
  householdId: null;
  familyId: null;
  mosqueSubCategory: MosqueSubCategory;
  updatedAt?: Timestamp | null;
  updatedBy?: string | null;
  archivedAt?: Timestamp | null;
  archivedBy?: string | null;
}

export type FamilyMonthlyStatus = "Unpaid" | "Partial" | "Met" | "Over";

export interface FamilyMonthlySummary {
  familyId: string;
  month: string;
  totalPaid: number;
  target: number;
  status: FamilyMonthlyStatus;
}

export interface HouseholdMonthlySummary {
  householdId: string;
  month: string;
  totalFamilies: number;
  familiesPaidFull: number;
  familiesPartial: number;
  familiesUnpaid: number;
  totalCollected: number;
  totalTarget: number;
  collectionRate: number | null;
}

export interface MonthlyExpenseSummary {
  month: string;
  totalAdded: number;
  totalWithdrawn: number;
  totalPending: number;
}

export interface AllTimeExpenseSummary {
  totalAdded: number;
  totalWithdrawn: number;
}

export interface MoneyOnHand {
  value: number;
  currency: string;
  asOf: Timestamp;
}

export type RecurringTemplateMonthStatus =
  | "NotAdded"
  | "PendingWithdrawal"
  | "Withdrawn";

export interface RecurringTemplateWithStatus extends RecurringTemplate {
  currentMonthStatus: RecurringTemplateMonthStatus;
  currentMonthExpenseId: string | null;
}

// ============================================================================
// Append-only per-family member-change history.
// Hierarchy: household -> family -> members. History is stored on the family.
// ============================================================================

export interface DeathRecord {
  id: string;
  name: string;
  householdId: string | null;
  houseName: string;
  parentName: string;
  age: number | null;
  dateOfDeath: string;
  placeOfDeath: string;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp | null;
  updatedBy: string | null;
}

export interface BirthRecord {
  id: string;
  name: string;
  householdId: string | null;
  houseName: string;
  parentName: string;
  dateOfBirth: string;
  placeOfBirth: string;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp | null;
  updatedBy: string | null;
}

export interface MarriageRecord {
  id: string;
  householdId: string | null;
  houseName: string;
  groomName: string;
  groomParentName: string;
  brideName: string;
  brideParentName: string;
  brideHouseName: string;
  dateOfMarriage: string;
  placeOfMarriage: string;
  mahr: string;
  note: string;
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp | null;
  updatedBy: string | null;
}

export interface FamilyMemberHistory {
  id: string;
  householdId: string;
  familyId: string;
  previousCount: number;
  previousNames: string[];
  newCount: number;
  newNames: string[];
  changedAt: Timestamp;
  changedBy: string;
}

// ============================================================================
// 002: Filter for the expenses list (US-2).
// ============================================================================

export interface ExpenseFilter {
  type?: ExpenseType;
  mosqueSubCategory?: MosqueSubCategory;
}

// ============================================================================
// 002: Budget shortfall (US-5).
// ============================================================================

export type ShortfallSeverity = "ok" | "watch" | "risk";

export interface MonthlyBudgetShortfall {
  month: string;
  available: number;
  recurringTotal: number;
  shortfall: number;
  severity: ShortfallSeverity;
  asOf: Timestamp;
}

export interface MonthlyExpenseTotals {
  month: string;
  totalAdded: number;
  totalWithdrawn: number;
  totalPending: number;
  shortfall: MonthlyBudgetShortfall;
}

// ============================================================================
// 002: Calendar view (US-4).
// ============================================================================

export type CalendarTemplateStatus =
  | "NotAdded"
  | "PendingWithdrawal"
  | "Withdrawn";

export interface CalendarTemplateRow {
  template: RecurringTemplate;
  status: CalendarTemplateStatus;
  expenseId: string | null;
}

export interface CalendarAdHocRow {
  expense: Expense;
}

export interface CalendarView {
  month: string;
  templates: CalendarTemplateRow[];
  adHoc: CalendarAdHocRow[];
  shortfall: MonthlyBudgetShortfall | null;
}
