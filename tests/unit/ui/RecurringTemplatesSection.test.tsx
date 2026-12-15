/**
 * UI tests for RecurringTemplatesSection — the A5 Print button must appear
 * on rows already withdrawn for the selected month (the same receipt control
 * the Chelavakal table offers), and must NOT appear for NotAdded rows.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { RecurringTemplatesSection } from "@/components/expenses/RecurringTemplatesSection";
import type {
  Expense,
  RecurringTemplateWithStatus,
} from "@/lib/types";

vi.mock("@/lib/hooks/useAuth", () => ({
  useAuth: () => ({ user: { uid: "u1" } }),
}));

vi.mock("@/lib/hooks/usePermissions", () => ({
  usePermissions: () => ({
    canFinancial: true,
    canDelete: true,
    isFullAdmin: true,
    canExport: true,
    canEditFamilies: true,
    canManageAdmins: true,
    canWriteSettings: true,
  }),
}));

vi.mock("@/components/receipts/ReceiptPrintButtons", () => ({
  ReceiptPrintButtons: ({ ctx }: { ctx: unknown }) => (
    <div data-testid={`rp-print-${(ctx as { expense: { id: string } }).expense.id}`}>
      Print
    </div>
  ),
}));

vi.mock("@/components/excel/PerScreenExportButton", () => ({
  PerScreenExportButton: () => <button type="button">Export</button>,
}));

vi.mock("@/components/expenses/AddMosqueTemplateDialog", () => ({
  AddMosqueTemplateDialog: () => <button type="button">Add template</button>,
}));

const WITHDRAWN_EXPENSE_ID = "exp-withdrawn-1";

const monthExpenses: Expense[] = [
  {
    id: WITHDRAWN_EXPENSE_ID,
    name: "Muezzin Salary",
    amount: 200,
    date: { toDate: () => new Date("2026-12-15") } as never,
    month: "2026-12",
    note: null,
    isRecurring: true,
    recurringId: "tpl-1",
    withdrawn: true,
    withdrawnAt: { toDate: () => new Date("2026-12-15") } as never,
    withdrawnBy: "u1",
    addedAt: { toDate: () => new Date("2026-12-01") } as never,
    addedBy: "u1",
    type: "mosque",
    householdId: null,
    familyId: null,
    mosqueSubCategory: "salary",
    receiptNo: 1,
    attachmentPath: null,
    attachmentFileName: null,
    attachmentMimeType: null,
  },
];

function template(
  id: string,
  name: string,
  status: RecurringTemplateWithStatus["currentMonthStatus"],
  expenseId: string | null,
): RecurringTemplateWithStatus {
  return {
    id,
    name,
    amount: 200,
    description: null,
    active: true,
    createdAt: { toDate: () => new Date("2026-01-01") } as never,
    createdBy: "u1",
    type: "mosque",
    householdId: null,
    familyId: null,
    mosqueSubCategory: "salary",
    currentMonthStatus: status,
    currentMonthExpenseId: expenseId,
  };
}

const templates: RecurringTemplateWithStatus[] = [
  template("tpl-1", "Muezzin Salary", "Withdrawn", WITHDRAWN_EXPENSE_ID),
  template("tpl-2", "Sweeper Salary", "NotAdded", null),
];

vi.mock("@/lib/services/recurring", () => ({
  subscribeRecurringTemplates: (
    _includeArchived: boolean,
    cb: (rows: RecurringTemplateWithStatus[]) => void,
  ) => {
    cb(templates);
    return () => undefined;
  },
  listRecurringTemplatesWithStatus: vi.fn(async () => templates),
  addRecurringForMonth: vi.fn(async () => "exp-new"),
  archiveRecurringTemplate: vi.fn(async () => undefined),
}));

vi.mock("@/lib/services/expenses", () => ({
  subscribeExpenses: (
    _month: string,
    cb: (rows: Expense[]) => void,
    _filter?: unknown,
  ) => {
    cb(monthExpenses);
    return () => undefined;
  },
}));

function renderSection() {
  return render(
    <I18nProvider initialLocale="en">
      <RecurringTemplatesSection month="2026-12" currency="INR" />
    </I18nProvider>,
  );
}

describe("RecurringTemplatesSection — print on withdrawn rows", () => {
  it("shows the Print control on the withdrawn row only", async () => {
    renderSection();

    // Both template rows render once loaded.
    expect(await screen.findByText("Muezzin Salary")).toBeInTheDocument();
    expect(screen.getByText("Sweeper Salary")).toBeInTheDocument();

    // The withdrawn row (currentMonthExpenseId → month expense) gets Print.
    expect(
      screen.getByTestId(`rp-print-${WITHDRAWN_EXPENSE_ID}`),
    ).toBeInTheDocument();

    // Exactly ONE print control — the NotAdded row must not have one.
    expect(screen.getAllByTestId(/rp-print-/)).toHaveLength(1);
  });

  it("keeps the add/archive controls alongside the print control", async () => {
    renderSection();
    await screen.findByText("Muezzin Salary");

    // Add button is disabled for an already-added (withdrawn) month…
    const addButtons = screen
      .getAllByRole("button")
      .filter((b) => /add for this month/i.test(b.textContent ?? ""));
    expect(addButtons).toHaveLength(2);
    // …but Print is still there for the withdrawn row.
    await waitFor(() => {
      expect(screen.getByTestId(`rp-print-${WITHDRAWN_EXPENSE_ID}`)).toBeInTheDocument();
    });
  });
});
