"use client";
/**
 * Registry Excel export — the full list (search filter ignored), one sheet.
 * Uses the same writer as the main Excel export (write-excel-file/browser).
 */
import writeXlsxFile from "write-excel-file/browser";

export type RegistryExportKind = "death" | "birth" | "marriage";

type CellValue = string | number | null;

function fileNameFor(kind: RegistryExportKind, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `jamia-${kind}-registry-${stamp}.xlsx`;
}

function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportRegistryXlsx(
  kind: RegistryExportKind,
  headers: string[],
  rows: CellValue[][],
): Promise<void> {
  if (typeof window === "undefined") return;
  const headerRow = headers.map((h) => ({
    value: h,
    type: String,
    fontWeight: "bold" as const,
  }));
  const dataRows = rows.map((row) =>
    row.map((v) =>
      typeof v === "number"
        ? { value: v, type: Number }
        : { value: v ?? "", type: String },
    ),
  );
  const sheets = [
    {
      data: [headerRow, ...dataRows],
      sheet: kind,
      columns: headers.map(() => ({ width: 24 })),
      stickyRowsCount: 1,
      showGridLines: true,
    },
  ];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await writeXlsxFile(sheets as any);
  const blob = await result.toBlob();
  download(blob, fileNameFor(kind, new Date()));
}
