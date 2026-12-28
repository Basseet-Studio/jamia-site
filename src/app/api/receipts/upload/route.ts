import { put } from "@vercel/blob";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb, getReceiptBlobToken } from "@/lib/firebase/admin";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
} from "@/lib/schemas/attachment";
import {
  buildReceiptBrandingPath,
  buildReceiptStoragePath,
  parseReceiptBrandingAsset,
  parseReceiptEntityType,
} from "@/lib/server/receiptPaths";
import {
  AuthError,
  jsonError,
  verifyFullAdminRequest,
} from "@/lib/server/verifyAdmin";

const MAX_BRANDING_BYTES = 1024 * 1024;

export const runtime = "nodejs";

export async function POST(request: Request) {
  let uid: string;
  try {
    ({ uid } = await verifyFullAdminRequest(request));
  } catch (err) {
    if (err instanceof AuthError) {
      return jsonError(err.status, err.message);
    }
    const message =
      err instanceof Error ? err.message : "Authorization failed";
    return jsonError(500, message);
  }

  const blobToken = getReceiptBlobToken();
  if (!blobToken) {
    return jsonError(
      500,
      "Blob storage not configured (missing BLOB_READ_WRITE_TOKEN)",
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError(400, "Invalid form data");
  }

  const file = formData.get("file");
  const branding = parseReceiptBrandingAsset(formData.get("branding"));
  const entityType = parseReceiptEntityType(formData.get("entityType"));
  const docId = formData.get("docId");

  if (!(file instanceof File)) {
    return jsonError(400, "Missing file");
  }

  let path: string;
  if (branding) {
    if (file.size > MAX_BRANDING_BYTES) {
      return jsonError(400, "PNG must be 1 MB or smaller");
    }
    const pngByName = file.name.toLowerCase().endsWith(".png");
    if (file.type !== "image/png" && !(file.type === "" && pngByName)) {
      return jsonError(400, "Seal and QR must be PNG files");
    }
    path = buildReceiptBrandingPath(branding);
  } else {
    if (!entityType) {
      return jsonError(400, "Invalid entity type");
    }
    if (typeof docId !== "string" || !docId.trim()) {
      return jsonError(400, "Missing document id");
    }

    if (file.size > MAX_ATTACHMENT_BYTES) {
      return jsonError(400, "Attachment must be 5 MB or smaller");
    }
    if (
      !ALLOWED_ATTACHMENT_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number],
      )
    ) {
      return jsonError(400, "Attachment must be a PDF or image (JPEG, PNG, WebP)");
    }

    path = buildReceiptStoragePath(entityType, docId.trim(), file.name);
  }

  try {
    await put(path, file, {
      access: "private",
      contentType: file.type || "image/png",
      addRandomSuffix: false,
      allowOverwrite: Boolean(branding),
      token: blobToken,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Upload failed";
    return jsonError(500, message);
  }

  if (branding) {
    try {
      await getAdminDb()
        .doc("settings/global")
        .update({
          [branding === "seal" ? "receiptSealPath" : "receiptQrPath"]: path,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: uid,
        });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not save branding path";
      return jsonError(500, message);
    }
  }

  return Response.json({
    path,
    fileName: file.name,
    mimeType: file.type || "image/png",
  });
}
