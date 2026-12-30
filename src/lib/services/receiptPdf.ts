import { jsPDF } from "jspdf";
import { format } from "date-fns";
import { fromMonthKey } from "@/lib/utils/dates";
import {
  RECEIPT_ADDRESS,
  RECEIPT_CURRENCY,
  RECEIPT_LABEL_CONTRIBUTION,
  RECEIPT_LABEL_EXPENSE,
  RECEIPT_LABEL_PAYMENT,
  RECEIPT_TITLE_AR,
  RECEIPT_TITLE_ML,
} from "@/lib/brand";
import type { Contribution, Expense, Payment } from "@/lib/types";
import {
  describeTimestamp,
  isReceiptPdfVerbose,
  logReceiptPdf,
  summarizeReceiptContext,
} from "@/lib/services/receiptPdfDebug";
import {
  formatReceiptSerial,
  type ReceiptSerialKind,
} from "@/lib/services/receiptSerial";

export type ReceiptKind = "payment" | "contribution" | "expense";

export interface PaymentReceiptContext {
  kind: "payment";
  payment: Payment;
  householdName: string;
  familyName: string;
  relatedPayments?: Payment[];
  currency: string;
  orgName?: string;
}

export interface ContributionReceiptContext {
  kind: "contribution";
  contribution: Contribution;
  currency: string;
  orgName?: string;
}

export interface ExpenseReceiptContext {
  kind: "expense";
  expense: Expense;
  currency: string;
  householdName?: string;
  orgName?: string;
}

export type ReceiptContext =
  | PaymentReceiptContext
  | ContributionReceiptContext
  | ExpenseReceiptContext;

export interface ReceiptParticular {
  text: string;
  amount: string | null;
}

export interface ReceiptTitles {
  titleAr: string;
  titleMl: string;
}

export interface ReceiptModel {
  titleAr: string;
  titleMl: string;
  address: string;
  kindLabel: string;
  serial: string;
  date: string;
  particulars: ReceiptParticular[];
  total: string;
  totalInWords: string;
  note: string | null;
}

export function receiptKindLabel(kind: ReceiptKind): string {
  switch (kind) {
    case "payment":
      return RECEIPT_LABEL_PAYMENT;
    case "contribution":
      return RECEIPT_LABEL_CONTRIBUTION;
    case "expense":
      return RECEIPT_LABEL_EXPENSE;
  }
}

export function resolveReceiptTitles(input?: {
  titleAr?: string | null;
  titleMl?: string | null;
}): ReceiptTitles {
  const titleAr = input?.titleAr?.trim();
  const titleMl = input?.titleMl?.trim();
  return {
    titleAr: titleAr ? titleAr : RECEIPT_TITLE_AR,
    titleMl: titleMl ? titleMl : RECEIPT_TITLE_ML,
  };
}

export function resolveReceiptAddress(address?: string | null): string {
  const trimmed = address?.trim();
  return trimmed ? trimmed : RECEIPT_ADDRESS;
}

export interface OrgNameImage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

export interface ReceiptStampImage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

export interface ReceiptStamps {
  seal?: ReceiptStampImage;
  qr?: ReceiptStampImage;
}

const SUMMARY_MONTH_THRESHOLD = 3;

function formatNumber(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatMoney(amount: number): string {
  return formatNumber(amount) + " " + RECEIPT_CURRENCY;
}

const ONES = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function intToWords(n: number): string {
  if (n < 20) return ONES[n] ?? "Zero";
  if (n < 100) {
    const rest = n % 10;
    const ten = TENS[Math.floor(n / 10)] ?? "";
    return rest === 0 ? ten : `${ten}-${ONES[rest]}`;
  }
  if (n < 1000) {
    const rest = n % 100;
    const head = `${ONES[Math.floor(n / 100)]} Hundred`;
    return rest === 0 ? head : `${head} ${intToWords(rest)}`;
  }
  if (n < 1_000_000) {
    const rest = n % 1000;
    const head = `${intToWords(Math.floor(n / 1000))} Thousand`;
    return rest === 0 ? head : `${head} ${intToWords(rest)}`;
  }
  const rest = n % 1_000_000;
  const head = `${intToWords(Math.floor(n / 1_000_000))} Million`;
  return rest === 0 ? head : `${head} ${intToWords(rest)}`;
}

/** English receipt total. AED uses Dirham/Fil, INR uses Rupee/Paisa; other codes are appended as-is. */
export function amountInWords(amount: number, currency: string): string {
  const code = currency.trim().toUpperCase() || "AED";
  const cents = Math.round(Math.abs(amount) * 100);
  const major = Math.floor(cents / 100);
  const minor = cents % 100;
  const units = namedCurrencyUnits(code, major, minor);
  const majorUnit = units.major ?? code;
  const minorUnit = units.minor;

  if (major === 0 && minor === 0) {
    return `Zero ${units.zero ?? code} Only`;
  }
  if (minor === 0) {
    return `${intToWords(major)} ${majorUnit} Only`;
  }
  if (major === 0) {
    return minorUnit
      ? `${intToWords(minor)} ${minorUnit} Only`
      : `${intToWords(minor)} ${code} Only`;
  }
  return minorUnit
    ? `${intToWords(major)} ${majorUnit} and ${intToWords(minor)} ${minorUnit} Only`
    : `${intToWords(major)} and ${intToWords(minor)} ${code} Only`;
}

function namedCurrencyUnits(
  code: string,
  major: number,
  minor: number,
): { major: string | null; minor: string | null; zero: string | null } {
  if (code === "AED") {
    return {
      major: major === 1 ? "Dirham" : "Dirhams",
      minor: minor === 1 ? "Fil" : "Fils",
      zero: "Dirhams",
    };
  }
  if (code === "INR") {
    return {
      major: major === 1 ? "Rupee" : "Rupees",
      minor: minor === 1 ? "Paisa" : "Paise",
      zero: "Rupees",
    };
  }
  return { major: null, minor: null, zero: null };
}

function formatDate(value: { toDate?: () => Date } | Date | null | undefined): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : value.toDate?.();
  if (!d) return "—";
  return format(d, "yyyy-MM-dd");
}

function recordedDate(
  recorded: { toDate?: () => Date } | Date | null | undefined,
  fallback: { toDate?: () => Date } | Date | null | undefined,
): string {
  const recordedText = formatDate(recorded);
  return recordedText !== "—" ? recordedText : formatDate(fallback);
}

function formatMonth(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  return format(fromMonthKey(monthKey), "MMM yyyy");
}

function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function serialKind(ctx: ReceiptContext): ReceiptSerialKind {
  return ctx.kind;
}

function receiptNoOf(ctx: ReceiptContext): number | null | undefined {
  switch (ctx.kind) {
    case "payment": {
      const numbers = [ctx.payment, ...(ctx.relatedPayments ?? [])]
        .map((p) => p.receiptNo)
        .filter((n): n is number => typeof n === "number" && n > 0);
      return numbers.length > 0 ? Math.min(...numbers) : null;
    }
    case "contribution":
      return ctx.contribution.receiptNo;
    case "expense":
      return ctx.expense.receiptNo;
  }
}

function receiptFileName(model: ReceiptModel): string {
  const date = new Date().toISOString().slice(0, 10);
  const slug = model.serial.replace(/[^A-Za-z0-9-]/g, "") || "receipt";
  return `jamia-receipt-${slug}-${date}.pdf`;
}

export function buildReceiptModel(
  ctx: ReceiptContext,
  titles?: {
    titleAr?: string | null;
    titleMl?: string | null;
    address?: string | null;
  },
): ReceiptModel {
  const serial = formatReceiptSerial(serialKind(ctx), receiptNoOf(ctx));
  const header = resolveReceiptTitles(titles);
  const address = resolveReceiptAddress(titles?.address);
  const kindLabel = receiptKindLabel(ctx.kind);
  switch (ctx.kind) {
    case "payment": {
      const payments = (
        ctx.relatedPayments && ctx.relatedPayments.length > 0
          ? [...ctx.relatedPayments]
          : [ctx.payment]
      ).sort((a, b) => a.month.localeCompare(b.month));
      const total = roundMoney(payments.reduce((s, p) => s + p.amount, 0));
      const particulars: ReceiptParticular[] = [
        { text: ctx.householdName, amount: null },
        { text: ctx.familyName, amount: null },
      ];
      if (payments.length > SUMMARY_MONTH_THRESHOLD) {
        const amounts = payments.map((p) => p.amount);
        const min = roundMoney(Math.min(...amounts));
        const max = roundMoney(Math.max(...amounts));
        const first = formatMonth(payments[0]!.month);
        const last = formatMonth(payments[payments.length - 1]!.month);
        const perMonthAmount =
          min === max
            ? formatMoney(min)
            : `${formatNumber(min)} - ${formatMoney(max)}`;
        particulars.push(
          { text: "Amount paid", amount: formatMoney(total) },
          {
            text: `Months covered: ${payments.length} (${first} - ${last})`,
            amount: null,
          },
          {
            text: `Per month (${perMonthAmount})`,
            amount: null,
          },
        );
      } else {
        for (const p of payments) {
          particulars.push({
            text: formatMonth(p.month),
            amount: formatMoney(p.amount),
          });
        }
      }
      return {
        titleAr: header.titleAr,
        titleMl: header.titleMl,
        address,
        kindLabel,
        serial,
        date: recordedDate(ctx.payment.recordedAt, ctx.payment.date),
        particulars,
        total: formatMoney(total),
        totalInWords: amountInWords(total, RECEIPT_CURRENCY),
        note: ctx.payment.note,
      };
    }
    case "contribution":
      return {
        titleAr: header.titleAr,
        titleMl: header.titleMl,
        address,
        kindLabel,
        serial,
        date: recordedDate(ctx.contribution.addedAt, ctx.contribution.date),
        particulars: [
          {
            text: ctx.contribution.contributorName,
            amount: formatMoney(ctx.contribution.amount),
          },
        ],
        total: formatMoney(ctx.contribution.amount),
        totalInWords: amountInWords(ctx.contribution.amount, RECEIPT_CURRENCY),
        note: ctx.contribution.note,
      };
    case "expense": {
      const status = ctx.expense.withdrawn ? "Paid / withdrawn" : "Pending";
      const who = ctx.householdName ? ` · ${ctx.householdName}` : "";
      return {
        titleAr: header.titleAr,
        titleMl: header.titleMl,
        address,
        kindLabel,
        serial,
        date: recordedDate(ctx.expense.addedAt, ctx.expense.date),
        particulars: [
          {
            text: `${ctx.expense.name} (${ctx.expense.type}${who}) · ${formatMonth(ctx.expense.month)} · ${status}`,
            amount: formatMoney(ctx.expense.amount),
          },
        ],
        total: formatMoney(ctx.expense.amount),
        totalInWords: amountInWords(ctx.expense.amount, RECEIPT_CURRENCY),
        note: ctx.expense.note,
      };
    }
  }
}

const QR_MAX_MM = 18;
const SEAL_MAX_MM = QR_MAX_MM * 1.25;

function fitStamp(
  stamp: ReceiptStampImage,
  maxMm: number,
): { w: number; h: number } {
  const scale =
    stamp.widthMm > maxMm || stamp.heightMm > maxMm
      ? Math.min(maxMm / stamp.widthMm, maxMm / stamp.heightMm)
      : 1;
  return { w: stamp.widthMm * scale, h: stamp.heightMm * scale };
}

export function buildReceiptPdfDoc(
  ctx: ReceiptContext,
  orgNameImage?: OrgNameImage,
  titles?: {
    titleAr?: string | null;
    titleMl?: string | null;
    address?: string | null;
  },
  stamps?: ReceiptStamps,
) {
  const verbose = isReceiptPdfVerbose();
  const model = buildReceiptModel(ctx, titles);
  logReceiptPdf("build_start", "info", {
    context: summarizeReceiptContext(ctx),
    format: "a5-landscape",
    serial: model.serial,
  });

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a5" });
  logReceiptPdf("jspdf_init_ok", "ok");

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 8;
  const innerW = pageW - margin * 2;
  const amountColW = 38;
  const particularsW = innerW - amountColW;
  const left = margin;
  const right = pageW - margin;
  const top = margin;
  const bottom = pageH - margin;

  doc.setDrawColor(0);
  doc.setTextColor(0);
  doc.setLineWidth(0.35);
  doc.rect(left, top, innerW, bottom - top);

  // Seal is centred in the left (Particulars) column, QR in the right
  // (Amount) column, both vertically centred in the space under the table.
  const colXForStamps = left + particularsW;
  const drawStamps = (regionTop: number) => {
    if (!stamps?.seal && !stamps?.qr) return;
    const regionBottom = bottom - 2;
    const place = (
      stamp: ReceiptStampImage,
      maxMm: number,
      colLeft: number,
      colRight: number,
    ) => {
      const { w, h } = fitStamp(stamp, maxMm);
      const x = colLeft + (colRight - colLeft - w) / 2;
      const avail = regionBottom - regionTop;
      const yTop = avail > h ? regionTop + (avail - h) / 2 : regionBottom - h;
      doc.addImage(stamp.dataUrl, "PNG", x, yTop, w, h);
    };
    if (stamps.seal) place(stamps.seal, SEAL_MAX_MM, left, colXForStamps);
    if (stamps.qr) place(stamps.qr, QR_MAX_MM, colXForStamps, right);
  };

  let y = top + 4;
  if (orgNameImage) {
    const maxW = innerW - 8;
    const scale = orgNameImage.widthMm > maxW ? maxW / orgNameImage.widthMm : 1;
    const w = orgNameImage.widthMm * scale;
    const h = orgNameImage.heightMm * scale;
    doc.addImage(
      orgNameImage.dataUrl,
      "PNG",
      left + (innerW - w) / 2,
      y,
      w,
      h,
    );
    y += h + 3;
  } else {
    y += 12;
  }

  doc.setLineWidth(0.2);
  doc.line(left, y, right, y);
  y += 5;

  const colX = left + particularsW;
  const rowStep = 5;
  const lineStep = 4;
  doc.setFontSize(10);
  const totalLabel = "Total";
  const totalLabelW = doc.getTextWidth(totalLabel);
  const wordsGap = 4;
  const wordsX = left + 4 + totalLabelW + wordsGap;
  const wordsMaxW = Math.max(8, particularsW - 8 - totalLabelW - wordsGap);
  const words = doc.splitTextToSize(model.totalInWords, wordsMaxW) as string[];
  // Total row (with amount in words) and signature must fit below the last row.
  const stampMaxMm = Math.max(
    stamps?.seal ? SEAL_MAX_MM : 0,
    stamps?.qr ? QR_MAX_MM : 0,
  );
  const stampFooter = stampMaxMm > 0 ? stampMaxMm + 4 : 0;
  const footerH = 26 + stampFooter + (words.length - 1) * lineStep;

  const drawTableHeader = (continued: boolean) => {
    doc.setFontSize(10);
    doc.text(
      `No. ${model.serial}${continued ? " (continued)" : ""}`,
      left + 4,
      y,
    );
    doc.text(`Date ${model.date}`, right - 4, y, { align: "right" });
    y += 5;
    doc.line(left, y, right, y);
    const headerY = y;
    y += 6;
    doc.setFontSize(9);
    doc.text("Particulars", left + 4, y);
    doc.text("Amount", right - 4, y, { align: "right" });
    y += 3;
    doc.line(left, y, right, y);
    doc.line(colX, headerY, colX, y);
  };

  drawTableHeader(false);
  let bodyTop = y;

  const rows: ReceiptParticular[] = model.note
    ? [...model.particulars, { text: `Note: ${model.note}`, amount: null }]
    : model.particulars;
  for (const row of rows) {
    if (verbose) {
      logReceiptPdf("build_line", "info", {
        label: row.text,
        value: row.amount ?? "",
      });
    }
    doc.setFontSize(9);
    const wrapped = doc.splitTextToSize(row.text, particularsW - 8) as string[];
    const rowH = rowStep + (wrapped.length - 1) * lineStep;
    if (y + rowH + 4 > bottom - footerH) {
      doc.line(colX, bodyTop, colX, bottom);
      drawStamps(y + 2);
      doc.addPage("a5", "landscape");
      doc.setLineWidth(0.35);
      doc.rect(left, top, innerW, bottom - top);
      doc.setLineWidth(0.2);
      y = top + 6;
      drawTableHeader(true);
      bodyTop = y;
    }
    y += rowStep;
    doc.setFontSize(9);
    doc.text(wrapped, left + 4, y);
    if (row.amount) {
      doc.text(row.amount, right - 4, y, { align: "right" });
    }
    y += (wrapped.length - 1) * lineStep;
  }

  y += 4;
  doc.line(left, y, right, y);
  y += 5;
  doc.setFontSize(10);
  doc.text(totalLabel, left + 4, y);
  doc.text(words, wordsX, y);
  doc.text(model.total, right - 4, y, { align: "right" });
  y += 4 + Math.max(0, (words.length - 1) * lineStep);
  const tableBottom = y;
  doc.line(left, tableBottom, right, tableBottom);
  doc.line(colX, bodyTop, colX, tableBottom);

  y += 4;
  doc.setFontSize(9);
  doc.text("Signature", left + 4, y);
  y += 8;
  // Shorter line so it clears the centred seal.
  doc.line(left + 4, y, left + 56, y);
  drawStamps(tableBottom + 2);

  const fileName = receiptFileName(model);
  logReceiptPdf("build_done", "ok", { fileName, finalY: y, serial: model.serial });

  return {
    doc,
    fileName,
    org: `${model.titleAr}\n${model.titleMl}\n${model.address}\n${model.kindLabel}`,
    model,
  };
}
