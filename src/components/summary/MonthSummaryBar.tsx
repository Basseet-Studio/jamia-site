"use client";
import { useEffect, useState } from "react";
import { subscribeExpenses } from "@/lib/services/expenses";
import { formatCurrency } from "@/lib/utils/currency";
import { useMoneyOnHand } from "@/lib/hooks/useMoneyOnHand";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useT } from "@/lib/i18n";
import type { Expense } from "@/lib/types";

function summarize(rows: Expense[]): {
  totalAdded: number;
  totalWithdrawn: number;
  totalPending: number;
} {
  const totalAdded = rows.reduce((s, e) => s + e.amount, 0);
  const totalWithdrawn = rows
    .filter((e) => e.withdrawn)
    .reduce((s, e) => s + e.amount, 0);
  return {
    totalAdded,
    totalWithdrawn,
    totalPending: totalAdded - totalWithdrawn,
  };
}

export function MonthSummaryBar({ month }: { month: string }) {
  const { moh } = useMoneyOnHand();
  const t = useT();
  const [monthRows, setMonthRows] = useState<Expense[] | null>(null);
  const [allTimeRows, setAllTimeRows] = useState<Expense[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMonthRows(null);
    setAllTimeRows(null);
    setError(null);
    const off1 = subscribeExpenses(
      month,
      (rows) => {
        setMonthRows(rows);
        setError(null);
      },
      undefined,
      (e) => setError(e.message),
    );
    const off2 = subscribeExpenses(
      "all",
      (rows) => {
        setAllTimeRows(rows);
        setError(null);
      },
      undefined,
      (e) => setError(e.message),
    );
    return () => {
      off1();
      off2();
    };
  }, [month]);

  const cur = moh.currency || t("common.dash");
  const loading = monthRows === null || allTimeRows === null;
  const m = summarize(monthRows ?? []);
  const allTime = summarize(allTimeRows ?? []);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm text-muted-foreground">
          {t("summary.thisMonthChelavakal")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : (
          <>
            <dl className="space-y-2 text-sm">
              <Stat
                label={t("summary.added")}
                value={formatCurrency(m.totalAdded, cur)}
              />
              <Stat
                label={t("summary.withdrawn")}
                value={formatCurrency(m.totalWithdrawn, cur)}
              />
              <Stat
                label={t("summary.pending")}
                value={formatCurrency(m.totalPending, cur)}
              />
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              {t("summary.thisMonthHelper", {
                added: formatCurrency(allTime.totalAdded, cur),
                withdrawn: formatCurrency(allTime.totalWithdrawn, cur),
              })}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right text-base font-semibold tabular-nums">
        {value}
      </dd>
    </div>
  );
}
