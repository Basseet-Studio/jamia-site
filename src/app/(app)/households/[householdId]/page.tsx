"use client";

import { use, useEffect, useMemo, useState } from "react";
import { deriveFamilyMonthlyStatuses } from "@/lib/services/derived";
import { subscribeHousehold } from "@/lib/services/households";
import { AddFamilyDialog } from "@/components/households/AddFamilyDialog";
import { AddExpenseDialog } from "@/components/expenses/AddExpenseDialog";
import { ExpenseTable } from "@/components/expenses/ExpenseTable";
import { FamilyRow } from "@/components/households/FamilyRow";
import { MonthNavigator } from "@/components/nav/MonthNavigator";
import { PaymentHistoryTable } from "@/components/payments/PaymentHistoryTable";
import { currentMonthKey, toMonthKey } from "@/lib/utils/dates";
import { useT } from "@/lib/i18n";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  Family,
  FamilyMonthlyStatus,
  FamilyMonthlySummary,
  Household,
  Payment,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils/currency";
import { useMoneyOnHand } from "@/lib/hooks/useMoneyOnHand";
import { useHouseholdFinancialSummary } from "@/lib/hooks/useHouseholdFinancialSummary";
import { useHouseholdPayments } from "@/lib/hooks/useHouseholdPayments";
import {
  ALL_FAMILIES,
  filterHouseholdHistoryPayments,
} from "@/lib/services/householdHistory";
import { FullReportButton } from "@/components/excel/FullReportButton";
import { PerScreenExportButton } from "@/components/excel/PerScreenExportButton";
import { usePermissions } from "@/lib/hooks/usePermissions";

const STATUS_OPTIONS: FamilyMonthlyStatus[] = [
  "Unpaid",
  "Partial",
  "Met",
  "Over",
];

const NO_PAYMENTS: Payment[] = [];

export default function HouseholdDetailPage({
  params,
}: {
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = use(params);
  const t = useT();
  const { canExport, canFinancial } = usePermissions();
  const { moh } = useMoneyOnHand();
  const cur = moh.currency || t("common.dash");
  const [household, setHousehold] = useState<Household | null>(null);
  const [month, setMonth] = useState<string>(currentMonthKey());
  const [showSoftDeleted, setShowSoftDeleted] = useState<boolean>(false);
  const [nameSort, setNameSort] = useState<"asc" | "desc">("asc");
  const [statusFilter, setStatusFilter] = useState<"all" | FamilyMonthlyStatus>(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  // Payment history section (all families of this member/household).
  const [historyAllTime, setHistoryAllTime] = useState(true);
  const [historyFamilyId, setHistoryFamilyId] = useState<string>(ALL_FAMILIES);

  // ONE shared listener set for this household: families + payments per
  // family. Family rows, statuses, totals and history all read from it.
  const {
    families,
    payments: householdPayments,
    paymentsByFamily,
    loading: paymentsLoading,
  } = useHouseholdPayments(householdId);
  // Totals + pending household expenses (one expenses listener, shared).
  const financialSummary = useHouseholdFinancialSummary(householdId);
  const householdExpenses = financialSummary.pendingExpenses;

  useEffect(() => {
    const off = subscribeHousehold(householdId, (h) => {
      setHousehold(h);
      setLoading(false);
    });
    return off;
  }, [householdId]);

  // Month change is a re-computation only — no Firestore reads.
  const statuses = useMemo(
    () => deriveFamilyMonthlyStatuses(families, paymentsByFamily, month),
    [families, paymentsByFamily, month],
  );

  const statusById = useMemo(() => {
    const m = new Map<string, FamilyMonthlySummary>();
    statuses.forEach((s) => m.set(s.familyId, s));
    return m;
  }, [statuses]);

  const familiesById = useMemo(() => {
    const m: Record<string, Family> = {};
    families.forEach((f) => {
      m[f.id] = f;
    });
    return m;
  }, [families]);

  const historyPayments = useMemo(
    () =>
      filterHouseholdHistoryPayments(householdPayments, {
        familyId: historyFamilyId,
        allTime: historyAllTime,
        month,
      }),
    [householdPayments, historyFamilyId, historyAllTime, month],
  );
  const historyTotal = historyPayments.reduce((s, p) => s + (p.amount ?? 0), 0);

  const visibleFamilies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = families.filter((f) => {
      if (!showSoftDeleted && !f.active) return false;
      if (statusFilter !== "all") {
        const status = statusById.get(f.id)?.status ?? "Unpaid";
        if (status !== statusFilter) return false;
      }
      if (q) {
        const nameMatch = f.name.toLowerCase().includes(q);
        const memberMatch = f.memberNames.some((n) =>
          n.toLowerCase().includes(q),
        );
        if (!nameMatch && !memberMatch) return false;
      }
      return true;
    });
    return filtered.sort((a, b) => {
      const cmp = a.name.localeCompare(b.name, undefined, {
        sensitivity: "base",
        numeric: true,
      });
      return nameSort === "asc" ? cmp : -cmp;
    });
  }, [
    families,
    showSoftDeleted,
    statusFilter,
    statusById,
    nameSort,
    searchQuery,
  ]);

  const sortedFamiliesForPicker = useMemo(
    () =>
      [...families].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          sensitivity: "base",
          numeric: true,
        }),
      ),
    [families],
  );

  if (loading) {
    return (
      <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
    );
  }

  if (!household || !household.active) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("householdDetail.notFound")}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{household.name}</h1>
        <div className="flex items-center gap-3">
          <MonthNavigator month={month} onChange={setMonth} />
          <AddFamilyDialog householdId={householdId} />
          {canExport ? <FullReportButton /> : null}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("householdDetail.totalContributions")}</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {formatCurrency(financialSummary.totalContributions, cur)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("householdDetail.totalExpenses")}</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {formatCurrency(financialSummary.totalExpenses, cur)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("householdDetail.net")}</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {formatCurrency(financialSummary.net, cur)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CardTitle>{t("householdDetail.families")}</CardTitle>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              // TODO: localise this later
              placeholder="Search families…"
              className="w-[180px]"
              data-testid="family-search"
              aria-label="Search families"
            />
            <div className="flex items-center gap-2">
              <Label
                htmlFor="family-name-sort"
                className="text-xs text-muted-foreground"
              >
                {t("householdDetail.sortByName")}
              </Label>
              <Select
                value={nameSort}
                onValueChange={(value) =>
                  setNameSort(value as "asc" | "desc")
                }
              >
                <SelectTrigger
                  id="family-name-sort"
                  size="sm"
                  className="w-[140px]"
                  data-testid="family-name-sort"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">
                    {t("householdDetail.sortAsc")}
                  </SelectItem>
                  <SelectItem value="desc">
                    {t("householdDetail.sortDesc")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Label
                htmlFor="family-status-filter"
                className="text-xs text-muted-foreground"
              >
                {t("householdDetail.filterByStatus")}
              </Label>
              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  setStatusFilter(value as "all" | FamilyMonthlyStatus)
                }
              >
                <SelectTrigger
                  id="family-status-filter"
                  size="sm"
                  className="w-[130px]"
                  data-testid="family-status-filter"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {t("householdDetail.statusAll")}
                  </SelectItem>
                  {STATUS_OPTIONS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {t(`paymentStatus.${status}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={showSoftDeleted}
                onChange={(e) => setShowSoftDeleted(e.target.checked)}
                className="size-3.5 rounded border-border"
                data-testid="show-soft-deleted-toggle"
              />
              {/* TODO: localise this later */}
              Show soft-deleted
            </label>
            {canExport ? (
              <PerScreenExportButton
                buildFilter={() => ({
                  kind: "families",
                  householdId,
                  showSoftDeleted,
                  month,
                })}
                buildData={() => ({
                  households: household ? [household] : [],
                  families,
                  payments: [],
                  expenses: [],
                  recurringTemplates: [],
                })}
                // TODO: localise this later
                label="Export families"
              />
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {paymentsLoading && families.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("common.loading")}
            </p>
          ) : families.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("householdDetail.noFamilies")}
            </p>
          ) : visibleFamilies.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("householdDetail.noMatchingFamilies")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("householdDetail.tableName")}</TableHead>
                  <TableHead className="text-right">
                    {t("householdDetail.tableTarget")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("householdDetail.tablePaid", {
                      month: toMonthKey(new Date(month + "-01")),
                    })}
                  </TableHead>
                  <TableHead className="text-center">
                    {t("householdDetail.tableStatus")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("families.tableMembers")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("householdDetail.tableActions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleFamilies.map((f) => (
                  <FamilyRow
                    key={f.id}
                    householdId={householdId}
                    family={f}
                    status={statusById.get(f.id) ?? null}
                    payments={paymentsByFamily.get(f.id) ?? NO_PAYMENTS}
                  />
                ))}
              </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="household-payment-history">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CardTitle>
            {/* TODO: localise this later */}
            Varisankya history
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={historyFamilyId}
              onValueChange={(v) => setHistoryFamilyId(v)}
            >
              <SelectTrigger size="sm" className="w-[180px]" aria-label="Family">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_FAMILIES}>
                  {/* TODO: localise this later */}
                  All families
                </SelectItem>
                {sortedFamiliesForPicker.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                    {f.active ? "" : ` ${t("families.removed")}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant={historyAllTime ? "default" : "outline"}
              onClick={() => setHistoryAllTime(true)}
            >
              {t("payments.allTime")}
            </Button>
            <Button
              size="sm"
              variant={historyAllTime ? "outline" : "default"}
              onClick={() => setHistoryAllTime(false)}
            >
              {month}
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              {/* TODO: localise this later */}
              {`Total ${formatCurrency(historyTotal, cur)}`}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {paymentsLoading && householdPayments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("common.loading")}
            </p>
          ) : (
            <PaymentHistoryTable
              payments={historyPayments}
              allPayments={householdPayments}
              householdId={householdId}
              householdName={household.name}
              family={null}
              familiesById={familiesById}
              showFamily
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>{t("householdDetail.householdExpensesHeading")}</CardTitle>
          {canFinancial ? (
            <AddExpenseDialog fixedHouseholdId={householdId} />
          ) : null}
        </CardHeader>
        <CardContent>
          {householdExpenses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("householdDetail.noPendingHouseholdExpenses")}
            </p>
          ) : (
            <ExpenseTable
              expenses={householdExpenses.slice().sort((a, b) => {
                const ad = a.date?.toDate ? a.date.toDate().getTime() : 0;
                const bd = b.date?.toDate ? b.date.toDate().getTime() : 0;
                return bd - ad;
              })}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
