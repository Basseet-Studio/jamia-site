"use client";

import {
  buildReceiptPdfDoc,
  receiptKindLabel,
  resolveReceiptAddress,
  resolveReceiptTitles,
  type OrgNameImage,
  type ReceiptContext,
  type ReceiptStampImage,
  type ReceiptStamps,
} from "@/lib/services/receiptPdf";
import { fetchReceiptFileBlob } from "@/lib/services/attachments";
import { buildReceiptBrandingPath } from "@/lib/attachments/receiptPaths";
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

const PX_TO_MM = 25.4 / 96;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image"));
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(blob);
  });
}

function loadImageSize(
  dataUrl: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = dataUrl;
  });
}

/**
 * Redraw the uploaded PNG on a canvas and export it again. jsPDF's PNG
 * decoder does not handle every PNG variant (16-bit, interlaced, palette
 * with alpha); the canvas always produces a plain 8-bit RGBA PNG.
 */
function normalizePng(
  dataUrl: string,
  width: number,
  height: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = dataUrl;
  });
}

async function loadStampImage(
  path: string | null | undefined,
  label: string,
): Promise<ReceiptStampImage | undefined> {
  if (!path || typeof document === "undefined") return undefined;
  try {
    const blob = await fetchReceiptFileBlob(path);
    const rawUrl = await blobToDataUrl(blob);
    const size = await loadImageSize(rawUrl);
    const dataUrl = await normalizePng(rawUrl, size.width, size.height);
    return {
      dataUrl,
      widthMm: Math.max(1, size.width * PX_TO_MM),
      heightMm: Math.max(1, size.height * PX_TO_MM),
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Could not load image";
    throw new Error(`Could not load receipt ${label}: ${message}`);
  }
}

async function resolveStampPath(
  stored: string | null | undefined,
  asset: "seal" | "qr",
): Promise<string | null> {
  if (stored) return stored;
  const fallback = buildReceiptBrandingPath(asset);
  try {
    await fetchReceiptFileBlob(fallback);
    return fallback;
  } catch {
    return null;
  }
}

async function loadReceiptStamps(
  sealPath: string | null | undefined,
  qrPath: string | null | undefined,
): Promise<ReceiptStamps | undefined> {
  const [resolvedSeal, resolvedQr] = await Promise.all([
    resolveStampPath(sealPath, "seal"),
    resolveStampPath(qrPath, "qr"),
  ]);
  const [seal, qr] = await Promise.all([
    loadStampImage(resolvedSeal, "seal"),
    loadStampImage(resolvedQr, "QR"),
  ]);
  if (!seal && !qr) return undefined;
  return { seal, qr };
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
  const stamps = await loadReceiptStamps(
    settings?.receiptSealPath,
    settings?.receiptQrPath,
  );
  return buildReceiptPdfDoc(ctx, orgNameImage, { ...titles, address }, stamps);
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
