"use client";
/**
 * Marriage registry. Same pattern as RegistryScreen (death / birth):
 * live list, search, add/edit dialog, optional link to a member house,
 * full-list Excel export.
 */
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/lib/hooks/useAuth";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { subscribeHouseholds } from "@/lib/services/households";
import {
  createMarriageRecord,
  deleteMarriageRecord,
  subscribeMarriageRecords,
  updateMarriageRecord,
} from "@/lib/services/registries";
import { exportRegistryXlsx } from "@/lib/services/registryExport";
import { RegistryTabs } from "@/components/registries/RegistryTabs";
import type { Household, MarriageRecord } from "@/lib/types";

type MarriageForm = {
  householdId: string | null;
  houseQuery: string;
  groomName: string;
  groomParentName: string;
  brideName: string;
  brideParentName: string;
  brideHouseName: string;
  dateOfMarriage: string;
  placeOfMarriage: string;
  mahr: string;
  note: string;
};

const emptyForm = (): MarriageForm => ({
  householdId: null,
  houseQuery: "",
  groomName: "",
  groomParentName: "",
  brideName: "",
  brideParentName: "",
  brideHouseName: "",
  dateOfMarriage: "",
  placeOfMarriage: "",
  mahr: "",
  note: "",
});

type TextField = Exclude<keyof MarriageForm, "householdId" | "houseQuery">;

export function MarriageRegistryScreen() {
  const t = useT();
  const { user } = useAuth();
  const { canExport } = usePermissions();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [rows, setRows] = useState<MarriageRecord[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MarriageForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => subscribeHouseholds(setHouseholds), []);
  useEffect(
    () => subscribeMarriageRecords(setRows, (e) => setLoadError(e.message)),
    [],
  );

  const houseMatches = useMemo(() => {
    const q = form.houseQuery.trim().toLowerCase();
    if (!q) return households;
    return households.filter((h) => h.name.toLowerCase().includes(q));
  }, [households, form.houseQuery]);

  const sorted = useMemo(
    () =>
      rows
        .slice()
        .sort(
          (a, b) =>
            b.dateOfMarriage.localeCompare(a.dateOfMarriage) ||
            a.groomName.localeCompare(b.groomName),
        ),
    [rows],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((r) =>
      [r.groomName, r.brideName, r.houseName, r.brideHouseName].some((v) =>
        v.toLowerCase().includes(q),
      ),
    );
  }, [sorted, search]);

  function setField(field: TextField, value: string) {
    setForm((s) => ({ ...s, [field]: value }));
  }

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setError(null);
    setOpen(true);
  }

  function openEdit(row: MarriageRecord) {
    setEditingId(row.id);
    setForm({
      householdId: row.householdId,
      houseQuery: row.houseName,
      groomName: row.groomName,
      groomParentName: row.groomParentName,
      brideName: row.brideName,
      brideParentName: row.brideParentName,
      brideHouseName: row.brideHouseName,
      dateOfMarriage: row.dateOfMarriage,
      placeOfMarriage: row.placeOfMarriage,
      mahr: row.mahr,
      note: row.note,
    });
    setError(null);
    setOpen(true);
  }

  function resolveHouse(): { householdId: string | null; houseName: string } {
    const typed = form.houseQuery.trim();
    if (!typed) return { householdId: null, houseName: "" };
    if (form.householdId) {
      const linked = households.find((h) => h.id === form.householdId);
      if (linked) return { householdId: linked.id, houseName: linked.name };
    }
    const exact = households.find(
      (h) => h.name.toLowerCase() === typed.toLowerCase(),
    );
    if (exact) return { householdId: exact.id, houseName: exact.name };
    // Unknown house: keep the typed text, no link.
    return { householdId: null, houseName: typed };
  }

  async function onSave() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const house = resolveHouse();
      const input = {
        householdId: house.householdId,
        houseName: house.houseName,
        groomName: form.groomName,
        groomParentName: form.groomParentName,
        brideName: form.brideName,
        brideParentName: form.brideParentName,
        brideHouseName: form.brideHouseName,
        dateOfMarriage: form.dateOfMarriage,
        placeOfMarriage: form.placeOfMarriage,
        mahr: form.mahr,
        note: form.note,
      };
      if (editingId) await updateMarriageRecord(user.uid, editingId, input);
      else await createMarriageRecord(user.uid, input);
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setBusy(true);
    try {
      await deleteMarriageRecord(id);
    } finally {
      setBusy(false);
    }
  }

  async function onExport() {
    setExporting(true);
    setExportError(null);
    try {
      await exportRegistryXlsx(
        "marriage",
        [
          t("registry.groomName"),
          t("registry.groomParentName"),
          t("registry.houseName"),
          t("registry.brideName"),
          t("registry.brideParentName"),
          t("registry.brideHouseName"),
          t("registry.dateOfMarriage"),
          t("registry.placeOfMarriage"),
          t("registry.mahr"),
          t("registry.note"),
        ],
        sorted.map((r) => [
          r.groomName,
          r.groomParentName,
          r.houseName,
          r.brideName,
          r.brideParentName,
          r.brideHouseName,
          r.dateOfMarriage,
          r.placeOfMarriage,
          r.mahr,
          r.note,
        ]),
      );
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const dash = t("common.dash");

  const textInput = (id: string, field: TextField, labelKey: string, type = "text") => (
    <div className="space-y-1">
      <Label htmlFor={id}>{t(labelKey)}</Label>
      <Input
        id={id}
        type={type}
        value={form[field]}
        onChange={(e) => setField(field, e.target.value)}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <RegistryTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("registry.marriageHeading")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("registry.search")}
            className="w-[200px]"
          />
          {canExport ? (
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={() => void onExport()}
            >
              {exporting ? t("registry.exporting") : t("registry.exportAll")}
            </Button>
          ) : null}
          <Button type="button" onClick={openCreate}>
            {t("registry.addRow")}
          </Button>
        </div>
      </div>

      {exportError ? <p className="text-sm text-destructive">{exportError}</p> : null}
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("registry.dateOfMarriage")}</TableHead>
              <TableHead>{t("registry.groomName")}</TableHead>
              <TableHead>{t("registry.houseName")}</TableHead>
              <TableHead>{t("registry.brideName")}</TableHead>
              <TableHead>{t("registry.brideHouseName")}</TableHead>
              <TableHead>{t("registry.placeOfMarriage")}</TableHead>
              <TableHead>{t("registry.mahr")}</TableHead>
              <TableHead>{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8}>{t("registry.empty")}</TableCell>
              </TableRow>
            ) : (
              visible.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="tabular-nums">{row.dateOfMarriage}</TableCell>
                  <TableCell>
                    {row.groomName}
                    {row.groomParentName ? (
                      <span className="block text-xs text-muted-foreground">
                        {row.groomParentName}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{row.houseName || dash}</TableCell>
                  <TableCell>
                    {row.brideName}
                    {row.brideParentName ? (
                      <span className="block text-xs text-muted-foreground">
                        {row.brideParentName}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{row.brideHouseName || dash}</TableCell>
                  <TableCell>{row.placeOfMarriage || dash}</TableCell>
                  <TableCell>{row.mahr || dash}</TableCell>
                  <TableCell className="space-x-2 whitespace-nowrap">
                    <Button size="sm" variant="outline" onClick={() => openEdit(row)}>
                      {t("common.edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void onDelete(row.id)}
                    >
                      {t("common.delete")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" scrollable>
          <DialogHeader>
            <DialogTitle>
              {editingId ? t("registry.editRow") : t("registry.addRow")}
            </DialogTitle>
            <DialogDescription>{t("registry.marriageDialogHelp")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 overflow-y-auto">
            {textInput("mar-date", "dateOfMarriage", "registry.dateOfMarriage", "date")}
            {textInput("mar-groom", "groomName", "registry.groomName")}
            {textInput("mar-groom-parent", "groomParentName", "registry.groomParentName")}
            <div className="space-y-1">
              <Label htmlFor="mar-house">{t("registry.houseName")}</Label>
              <Input
                id="mar-house"
                value={form.houseQuery}
                onChange={(e) =>
                  setForm((s) => ({ ...s, houseQuery: e.target.value, householdId: null }))
                }
                placeholder={t("registry.houseSearch")}
              />
              <div className="max-h-28 overflow-y-auto rounded border">
                {houseMatches.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="block w-full px-2 py-1 text-left text-sm hover:bg-muted"
                    onClick={() =>
                      setForm((s) => ({ ...s, householdId: h.id, houseQuery: h.name }))
                    }
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>
            {textInput("mar-bride", "brideName", "registry.brideName")}
            {textInput("mar-bride-parent", "brideParentName", "registry.brideParentName")}
            {textInput("mar-bride-house", "brideHouseName", "registry.brideHouseName")}
            {textInput("mar-place", "placeOfMarriage", "registry.placeOfMarriage")}
            {textInput("mar-mahr", "mahr", "registry.mahr")}
            {textInput("mar-note", "note", "registry.note")}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void onSave()}>
              {busy ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
