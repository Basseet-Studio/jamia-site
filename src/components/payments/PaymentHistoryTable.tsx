"use client";

import { useEffect, useMemo, useState } from "react";
import { subscribeStaffNames } from "@/lib/services/admins";
import type { Payment, Family } from "@/lib/types";
import { formatCurrency } from "@/lib/utils/currency";
import { useMoneyOnHand } from "@/lib/hooks/useMoneyOnHand";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeletePaymentDialog } from "@/components/payments/DeletePaymentDialog";
import { ReceiptPrintButtons } from "@/components/receipts/ReceiptPrintButtons";
import {
  buildPaymentReceiptContext,
  paymentReceiptGroup,
} from "@/lib/services/receiptPdfContext";
import { formatReceiptSerial } from "@/lib/services/receiptSerial";
import { AttachmentLink } from "@/components/receipts/AttachmentLink";
import { useT } from "@/lib/i18n";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { format } from "date-fns";

function millis(p: Payment): number {
  const d = p.date as unknown as { toMillis?: () => number; toDate?: () => Date } | null;
  if (d?.toMillis) return d.toMillis();
  if (d?.toDate) return d.toDate().getTime();
  return 0;
}

export function PaymentHistoryTable({
  payments,
  allPayments,
  householdId,
  family,
  familiesById,
  householdName = "",
  showFamily = false,
}: {
  payments: Payment[];
  /** Unfiltered payments, so a receipt can include every month paid together. */
  allPayments?: Payment[];
  householdId: string;
  /** Single-family screens pass the family here. */
  family: Family | null;
  /** Household-wide screens pass every family so each row gets the right name. */
  familiesById?: Record<string, Family>;
  householdName?: string;
  showFamily?: boolean;
}) {
  const { moh } = useMoneyOnHand();
  const t = useT();
  const { canDelete } = usePermissions();
  const cur = moh.currency || t("common.dash");
  const dash = t("common.dash");
  const pool = allPayments ?? payments;
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});

  useEffect(() => subscribeStaffNames(setStaffNames), []);

  const sorted = useMemo(
    () =>
      [...payments].sort(
        (a, b) => millis(b) - millis(a) || b.month.localeCompare(a.month),
      ),
    [payments],
  );

  if (sorted.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
        {t("payments.noPayments")}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("payments.tableDate")}</TableHead>
            {/* TODO: localise this later */}
            <TableHead>Month</TableHead>
            {showFamily ? (
              <TableHead>{t("payments.tableFamily")}</TableHead>
            ) : null}
            <TableHead className="text-right">
              {t("payments.tableAmount")}
            </TableHead>
            <TableHead>{t("payments.tableNote")}</TableHead>
            <TableHead>{t("payments.tableRecordedBy")}</TableHead>
            <TableHead>{t("payments.tableRecordedAt")}</TableHead>
            <TableHead className="text-right">
              {t("payments.tableAction")}
            </TableHead>
            {/* TODO: localise this later */}
            {/* Sticky so the A5 Print button stays visible while scrolling. */}
            <TableHead className="sticky right-0 z-10 bg-background">
              Receipt
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((p) => {
            const rowFamily = familiesById?.[p.familyId] ?? family;
            const date = p.date?.toDate ? p.date.toDate() : null;
            const recordedAt = p.recordedAt?.toDate
              ? p.recordedAt.toDate()
              : null;
            const ctx = buildPaymentReceiptContext(p, {
              householdName,
              householdId,
              family: rowFamily ?? null,
              currency: cur,
              relatedPayments: paymentReceiptGroup(p, pool),
            });
            return (
              <TableRow key={`${p.familyId}-${p.id}`}>
                <TableCell className="text-sm tabular-nums">
                  {date ? format(date, "yyyy-MM-dd") : dash}
                </TableCell>
                <TableCell className="text-sm tabular-nums">
                  {p.month || dash}
                </TableCell>
                {showFamily ? (
                  <TableCell>{rowFamily?.name ?? p.familyId}</TableCell>
                ) : null}
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(p.amount, cur)}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {p.note || dash}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {p.recordedBy
                    ? (staffNames[p.recordedBy] ?? p.recordedBy)
                    : dash}
                </TableCell>
                <TableCell className="text-sm tabular-nums">
                  {recordedAt ? format(recordedAt, "yyyy-MM-dd HH:mm") : dash}
                </TableCell>
                <TableCell className="text-right">
                  {canDelete ? (
                    <DeletePaymentDialog
                      householdId={householdId}
                      familyId={p.familyId}
                      paymentId={p.id}
                      paymentAmount={p.amount}
                      familyName={rowFamily?.name ?? ""}
                      coverageGroupId={p.coverageGroupId}
                    />
                  ) : null}
                </TableCell>
                <TableCell className="sticky right-0 z-10 bg-background">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatReceiptSerial("payment", p.receiptNo)}
                    </span>
                    <ReceiptPrintButtons ctx={ctx} />
                    <AttachmentLink
                      path={p.attachmentPath}
                      fileName={p.attachmentFileName}
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
