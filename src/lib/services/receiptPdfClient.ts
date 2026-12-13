"use client";

import {
  buildReceiptPdfDoc,
  receiptKindLabel,
  resolveReceiptAddress,
  resolveReceiptTitles,
  type OrgNameImage,
  type ReceiptContext,
} from "@/lib/services/receiptPdf";
import { getSettings } from "@/lib/services/settings";
import {
  logReceiptPdf,
  summarizeReceiptContext,
} from "@/lib/services/receiptPdfDebug";

const ML_FONT_URL = "/fonts/NotoSansMalayalam-Regular.ttf";
const AR_FONT_URL = "/fonts/NotoNaskhArabic-Regular.ttf";
const ML_FAMILY = "Noto Sans Malayalam";
const AR_FAMILY = "Noto Naskh Arabic";

/** A5 landscape content width: 210 mm page minus 8 mm margins on each side. */
const RECEIPT_CONTENT_WIDTH_MM = 210 - 16;
const PX_PER_MM = 96 / 25.4;
const IFRAME_LOAD_TIMEOUT_MS = 15_000;

let fontReady: Promise<void> | null = null;

function ensureHeaderFonts(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (!fontReady) {
    fontReady = (async () => {
      try {
        const faces = await Promise.all([
          new FontFace(ML_FAMILY, `url(${ML_FONT_URL})`).load(),
          new FontFace(AR_FAMILY, `url(${AR_FONT_URL})`).load(),
        ]);
        for (const face of faces) document.fonts.add(face);
      } catch {
        // Print still places the header image when the fonts load.
      }
    })();
  }
  return fontReady;
}

function wrapLine(
  measure: (line: string) => number,
  text: string,
  maxWidth: number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (measure(trimmed) <= maxWidth) return [trimmed];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && measure(next) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function rasterizeOrgName(
  titleAr: string,
  titleMl: string,
  address: string,
  kindLabel: string,
): Promise<OrgNameImage | undefined> {
  if (typeof document === "undefined") return undefined;
  await ensureHeaderFonts();
  const arSize = 22;
  const mlSize = 20;
  const addressSize = 13;
  const kindSize = 16;
  const canvas = document.createElement("canvas");
  const probe = canvas.getContext("2d");
  if (!probe) return undefined;
  const padX = 8;
  const canvasWidth = Math.max(
    8,
    Math.round(RECEIPT_CONTENT_WIDTH_MM * PX_PER_MM),
  );
  const maxText = canvasWidth - padX * 2;
  probe.font = `${arSize}px "${AR_FAMILY}"`;
  const arLines = wrapLine((s) => probe.measureText(s).width, titleAr, maxText);
  probe.font = `${mlSize}px "${ML_FAMILY}"`;
  const mlLines = wrapLine((s) => probe.measureText(s).width, titleMl, maxText);
  probe.font = `${addressSize}px "${ML_FAMILY}"`;
  const addressLines = wrapLine(
    (s) => probe.measureText(s).width,
    address,
    maxText,
  );
  probe.font = `${kindSize}px "${ML_FAMILY}"`;
  const kindLines = wrapLine(
    (s) => probe.measureText(s).width,
    kindLabel,
    maxText,
  );
  const arHeight = Math.ceil(arSize * 1.5);
  const mlHeight = Math.ceil(mlSize * 1.5);
  const addressHeight = Math.ceil(addressSize * 1.5);
  const kindHeight = Math.ceil(kindSize * 1.5);
  const gap = 6;
  const padY = 4;
  const height =
    padY +
    Math.max(arLines.length, 1) * arHeight +
    gap +
    Math.max(mlLines.length, 1) * mlHeight +
    (addressLines.length ? gap + addressLines.length * addressHeight : 0) +
    (kindLines.length ? gap + kindLines.length * kindHeight : 0) +
    padY;
  canvas.width = canvasWidth;
  canvas.height = Math.max(height, 8);
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let y = padY;
  ctx.font = `${arSize}px "${AR_FAMILY}"`;
  ctx.direction = "rtl";
  for (const line of arLines.length ? arLines : [titleAr]) {
    ctx.fillText(line, canvas.width / 2, y);
    y += arHeight;
  }
  y += gap;
  ctx.font = `${mlSize}px "${ML_FAMILY}"`;
  ctx.direction = "ltr";
  for (const line of mlLines.length ? mlLines : [titleMl]) {
    ctx.fillText(line, canvas.width / 2, y);
    y += mlHeight;
  }
  if (addressLines.length) {
    y += gap;
    ctx.font = `${addressSize}px "${ML_FAMILY}"`;
    ctx.direction = "ltr";
    for (const line of addressLines) {
      ctx.fillText(line, canvas.width / 2, y);
      y += addressHeight;
    }
  }
  if (kindLines.length) {
    y += gap;
    ctx.font = `${kindSize}px "${ML_FAMILY}"`;
    ctx.direction = "ltr";
    for (const line of kindLines) {
      ctx.fillText(line, canvas.width / 2, y);
      y += kindHeight;
    }
  }
  const pxToMm = 25.4 / 96;
  return {
    dataUrl: canvas.toDataURL("image/png"),
    widthMm: RECEIPT_CONTENT_WIDTH_MM,
    heightMm: canvas.height * pxToMm,
  };
}

/**
 * Browsers where printing a PDF from a hidden iframe is unreliable
 * (iOS / Android / desktop Safari / Firefox). For these we open the PDF in a
 * new tab and the user prints from the built-in viewer.
 */
export function prefersNewTabPrint(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const isSafari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(ua);
  const isFirefox = /firefox|fxios/i.test(ua);
  return isIOS || isAndroid || isSafari || isFirefox;
}

async function buildReceipt(ctx: ReceiptContext) {
  const settings = await getSettings().catch(() => null);
  const titles = resolveReceiptTitles(
    settings
      ? { titleAr: settings.receiptTitleAr, titleMl: settings.receiptTitleMl }
      : undefined,
  );
  const address = resolveReceiptAddress(settings?.receiptAddress);
  const kindLabel = receiptKindLabel(ctx.kind);
  const orgNameImage = await rasterizeOrgName(
    titles.titleAr,
    titles.titleMl,
    address,
    kindLabel,
  );
  return buildReceiptPdfDoc(ctx, orgNameImage, { ...titles, address });
}

function printViaIframe(url: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    let done = false;
    const cleanup = () => {
      try {
        iframe.remove();
      } catch {
        // ignore
      }
      URL.revokeObjectURL(url);
    };
    const timer = window.setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error("Print preview did not load"));
    }, IFRAME_LOAD_TIMEOUT_MS);
    iframe.onload = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      try {
        const win = iframe.contentWindow;
        if (!win) throw new Error("Print frame unavailable");
        win.focus();
        win.print();
        try {
          win.addEventListener("afterprint", cleanup, { once: true });
        } catch {
          // PDF viewer may not expose events — timed cleanup below.
        }
        window.setTimeout(cleanup, 60_000);
        resolve();
      } catch (e) {
        cleanup();
        reject(e);
      }
    };
    iframe.src = url;
    document.body.appendChild(iframe);
  });
}

/**
 * Print a receipt.
 * - targetWindow given (pre-opened in the click handler): load the PDF there.
 * - otherwise: hidden iframe + print(); if that fails, download the PDF instead.
 * Throws only if the PDF itself could not be built.
 */
export async function printReceiptPdf(
  ctx: ReceiptContext,
  opts: { targetWindow?: Window | null } = {},
): Promise<void> {
  logReceiptPdf("print_start", "info", {
    context: summarizeReceiptContext(ctx),
    format: "a5-landscape",
    mode: opts.targetWindow ? "new-tab" : "iframe",
  });
  let built: Awaited<ReturnType<typeof buildReceipt>>;
  try {
    built = await buildReceipt(ctx);
    logReceiptPdf("build_ok", "ok", { format: "a5-landscape" });
  } catch (e) {
    const err = e as Error;
    logReceiptPdf("error", "err", {
      message: err.message,
      stack: err.stack,
      context: summarizeReceiptContext(ctx),
      format: "a5-landscape",
    });
    throw new Error(`Could not build receipt: ${err.message}`);
  }
  const { doc, fileName } = built;
  const blob = doc.output("blob") as Blob;
  const url = URL.createObjectURL(blob);

  if (opts.targetWindow && !opts.targetWindow.closed) {
    opts.targetWindow.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    logReceiptPdf("print_dialog", "ok", { mode: "new-tab" });
    return;
  }

  try {
    await printViaIframe(url);
    logReceiptPdf("print_dialog", "ok", { mode: "iframe" });
  } catch (e) {
    logReceiptPdf("print_fallback_download", "err", {
      message: (e as Error)?.message,
    });
    doc.save(fileName);
  }
}

/** Build the receipt and save it as a PDF file. */
export async function downloadReceiptPdf(ctx: ReceiptContext): Promise<void> {
  try {
    const { doc, fileName } = await buildReceipt(ctx);
    doc.save(fileName);
    logReceiptPdf("download_ok", "ok", { fileName });
  } catch (e) {
    const err = e as Error;
    logReceiptPdf("error", "err", {
      message: err.message,
      stack: err.stack,
      context: summarizeReceiptContext(ctx),
    });
    throw new Error(`Could not build receipt: ${err.message}`);
  }
}
