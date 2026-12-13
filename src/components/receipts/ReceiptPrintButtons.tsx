"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  downloadReceiptPdf,
  prefersNewTabPrint,
  printReceiptPdf,
} from "@/lib/services/receiptPdfClient";
import type { ReceiptContext } from "@/lib/services/receiptPdf";
import { logReceiptPdf, summarizeReceiptContext } from "@/lib/services/receiptPdfDebug";

export function ReceiptPrintButtons({
  ctx,
  size = "sm",
  variant = "outline",
  showDownload = true,
}: {
  ctx: ReceiptContext;
  size?: "sm" | "default" | "lg" | "icon" | "icon-sm";
  variant?: "outline" | "ghost" | "default" | "secondary" | "link";
  showDownload?: boolean;
}) {
  const [busy, setBusy] = useState<null | "print" | "pdf">(null);
  const [error, setError] = useState<string | null>(null);

  async function onPrint() {
    logReceiptPdf("click", "info", {
      context: summarizeReceiptContext(ctx),
      format: "a5",
    });
    setError(null);
    // Must open the tab synchronously inside the click, before any await,
    // or popup blockers (Safari / mobile) will block it.
    let target: Window | null = null;
    if (prefersNewTabPrint()) {
      target = window.open("", "_blank");
      try {
        target?.document.write(
          "<p style='font-family:sans-serif;padding:16px'>Preparing receipt…</p>",
        );
      } catch {
        // ignore
      }
    }
    setBusy("print");
    try {
      await printReceiptPdf(ctx, { targetWindow: target });
    } catch (e) {
      try {
        target?.close();
      } catch {
        // ignore
      }
      // TODO: localise this later
      setError((e as Error)?.message || "Could not print the receipt");
    } finally {
      setBusy(null);
    }
  }

  async function onDownload() {
    setError(null);
    setBusy("pdf");
    try {
      await downloadReceiptPdf(ctx);
    } catch (e) {
      // TODO: localise this later
      setError((e as Error)?.message || "Could not create the PDF");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size={size}
          variant={variant}
          disabled={busy !== null}
          onClick={() => void onPrint()}
        >
          {/* TODO: localise this later */}
          {busy === "print" ? "Preparing…" : "Print"}
        </Button>
        {showDownload ? (
          <Button
            type="button"
            size={size}
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void onDownload()}
            title="Download receipt PDF"
          >
            {/* TODO: localise this later */}
            {busy === "pdf" ? "…" : "PDF"}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="max-w-56 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
