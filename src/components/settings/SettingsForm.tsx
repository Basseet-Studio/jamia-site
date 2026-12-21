"use client";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  updateSettingsSchema,
  type UpdateSettingsInput,
} from "@/lib/schemas/setting";
import { subscribeSettings, updateSettings } from "@/lib/services/settings";
import {
  deleteReceiptAttachment,
  fetchReceiptFileBlob,
  uploadReceiptBranding,
  validateBrandingPng,
} from "@/lib/services/attachments";
import { useAuth } from "@/lib/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { OpeningBalanceWarning } from "@/components/settings/OpeningBalanceWarning";
import { useT } from "@/lib/i18n";
import { RECEIPT_ADDRESS, RECEIPT_TITLE_AR, RECEIPT_TITLE_ML } from "@/lib/brand";
import type { ReceiptBrandingAsset } from "@/lib/attachments/receiptPaths";
import type { Setting } from "@/lib/types";

export function SettingsForm() {
  const { user } = useAuth();
  const t = useT();
  const [current, setCurrent] = useState<Setting | null>(null);
  const [loading, setLoading] = useState(true);
  const [warning, setWarning] = useState<{
    open: boolean;
    values: UpdateSettingsInput | null;
  }>({
    open: false,
    values: null,
  });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const off = subscribeSettings((s) => {
      setCurrent(s);
      setLoading(false);
      if (s) {
        form.reset({
          defaultContributionTarget: s.defaultContributionTarget,
          openingBalance: s.openingBalance,
          currency: s.currency,
          receiptTitleAr: s.receiptTitleAr,
          receiptTitleMl: s.receiptTitleMl,
          receiptAddress: s.receiptAddress,
        });
      }
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const form = useForm<UpdateSettingsInput>({
    resolver: zodResolver(updateSettingsSchema),
    defaultValues: {
      defaultContributionTarget: 0,
      openingBalance: 0,
      currency: "",
      receiptTitleAr: RECEIPT_TITLE_AR,
      receiptTitleMl: RECEIPT_TITLE_ML,
      receiptAddress: RECEIPT_ADDRESS,
    },
  });

  async function commit(values: UpdateSettingsInput) {
    if (!user) return;
    setError(null);
    setSaved(false);
    try {
      await updateSettings(user.uid, values);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onSubmit(values: UpdateSettingsInput) {
    if (!current) return;
    if (
      values.openingBalance !== undefined &&
      values.openingBalance !== current.openingBalance
    ) {
      setWarning({ open: true, values });
      return;
    }
    commit(values);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.globalSettings")}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">
              {t("common.loading")}
            </p>
          ) : (
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="set-target">
                  {t("settings.defaultTarget")}
                </Label>
                <Input
                  id="set-target"
                  type="number"
                  min={0}
                  {...form.register("defaultContributionTarget", {
                    valueAsNumber: true,
                  })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-opening">
                  {t("settings.openingBalance")}
                </Label>
                <Input
                  id="set-opening"
                  type="number"
                  step="0.01"
                  {...form.register("openingBalance", { valueAsNumber: true })}
                />
                <p className="text-xs text-muted-foreground">
                  {t("settings.openingBalanceHelper")}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-title-ar">{t("settings.receiptTitleAr")}</Label>
                <Input
                  id="set-title-ar"
                  dir="rtl"
                  maxLength={200}
                  {...form.register("receiptTitleAr")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-title-ml">{t("settings.receiptTitleMl")}</Label>
                <Input
                  id="set-title-ml"
                  maxLength={200}
                  {...form.register("receiptTitleMl")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-address">{t("settings.receiptAddress")}</Label>
                <Input
                  id="set-address"
                  maxLength={200}
                  {...form.register("receiptAddress")}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="set-currency">{t("settings.currency")}</Label>
                <Input
                  id="set-currency"
                  maxLength={8}
                  {...form.register("currency")}
                  placeholder={current?.currency ?? "AED"}
                />
              </div>
              <ReceiptBrandingField
                asset="seal"
                label={t("settings.receiptSeal")}
                path={current?.receiptSealPath ?? null}
                uid={user?.uid ?? null}
              />
              <ReceiptBrandingField
                asset="qr"
                label={t("settings.receiptQr")}
                path={current?.receiptQrPath ?? null}
                uid={user?.uid ?? null}
              />
              {error ? (
                <p className="text-sm text-destructive">{error}</p>
              ) : null}
              {saved ? (
                <p className="text-sm text-emerald-700">
                  {t("settings.saved")}
                </p>
              ) : null}
              <Button type="submit">{t("settings.saveSettings")}</Button>
            </form>
          )}
        </CardContent>
      </Card>
      <OpeningBalanceWarning
        open={warning.open}
        onOpenChange={(o) => setWarning((s) => ({ ...s, open: o }))}
        previousValue={current?.openingBalance ?? 0}
        nextValue={
          warning.values?.openingBalance ?? current?.openingBalance ?? 0
        }
        currency={current?.currency ?? ""}
        onConfirm={async () => {
          if (warning.values) await commit(warning.values);
          setWarning({ open: false, values: null });
        }}
      />
    </div>
  );
}

function ReceiptBrandingField({
  asset,
  label,
  path,
  uid,
}: {
  asset: ReceiptBrandingAsset;
  label: string;
  path: string | null;
  uid: string | null;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let revoked: string | null = null;
    let cancelled = false;
    if (!path) {
      setPreviewUrl(null);
      return;
    }
    void fetchReceiptFileBlob(path)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        revoked = url;
        setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });
    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [path]);

  async function onPick(file: File | null) {
    if (!file || !uid) return;
    setError(null);
    try {
      validateBrandingPng(file);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    setBusy(true);
    try {
      const nextPath = await uploadReceiptBranding(asset, file);
      await updateSettings(uid, {
        [asset === "seal" ? "receiptSealPath" : "receiptQrPath"]: nextPath,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onRemove() {
    if (!uid || !path) return;
    setError(null);
    setBusy(true);
    try {
      await updateSettings(uid, {
        [asset === "seal" ? "receiptSealPath" : "receiptQrPath"]: null,
      });
      await deleteReceiptAttachment(path).catch(() => undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={`set-${asset}`}>{label}</Label>
      <p className="text-xs text-muted-foreground">
        {t("settings.receiptBrandingHelper")}
      </p>
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={previewUrl}
          alt={label}
          className="h-20 w-20 rounded border object-contain"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          id={`set-${asset}`}
          type="file"
          accept="image/png"
          className="hidden"
          onChange={(e) => {
            void onPick(e.target.files?.[0] ?? null);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !uid}
          onClick={() => inputRef.current?.click()}
        >
          {path ? t("settings.replacePng") : t("settings.uploadPng")}
        </Button>
        {path ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || !uid}
            onClick={() => {
              void onRemove();
            }}
          >
            {t("settings.removePng")}
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
