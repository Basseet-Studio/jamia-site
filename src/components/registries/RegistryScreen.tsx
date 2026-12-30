"use client";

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
import { RegistryTabs } from "@/components/registries/RegistryTabs";
import { exportRegistryXlsx } from "@/lib/services/registryExport";
import { useT } from "@/lib/i18n";
import { subscribeHouseholds, createHousehold } from "@/lib/services/households";
import { listFamilies } from "@/lib/services/families";
import {
  createBirthRecord,
  createDeathRecord,
  deleteBirthRecord,
  deleteDeathRecord,
  subscribeBirthRecords,
  subscribeDeathRecords,
  updateBirthRecord,
  updateDeathRecord,
} from "@/lib/services/registries";
import type { BirthRecord, DeathRecord, Household } from "@/lib/types";

type RegistryKind = "death" | "birth";

type DeathForm = {
  name: string;
  householdId: string | null;
  houseQuery: string;
  parentName: string;
  age: string;
  dateOfDeath: string;
  placeOfDeath: string;
};

type BirthForm = {
  name: string;
  householdId: string | null;
  houseQuery: string;
  parentName: string;
  dateOfBirth: string;
  placeOfBirth: string;
};

const emptyDeath = (): DeathForm => ({
  name: "",
  householdId: null,
  houseQuery: "",
  parentName: "",
  age: "",
  dateOfDeath: "",
  placeOfDeath: "",
});

const emptyBirth = (): BirthForm => ({
  name: "",
  householdId: null,
  houseQuery: "",
  parentName: "",
  dateOfBirth: "",
  placeOfBirth: "",
});

export function RegistryScreen({ kind }: { kind: RegistryKind }) {
  const t = useT();
  const { user } = useAuth();
  const [households, setHouseholds] = useState<Household[]>([]);
  const [deaths, setDeaths] = useState<DeathRecord[]>([]);
  const [births, setBirths] = useState<BirthRecord[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deathForm, setDeathForm] = useState<DeathForm>(emptyDeath);
  const [birthForm, setBirthForm] = useState<BirthForm>(emptyBirth);
  const [people, setPeople] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [housePrompt, setHousePrompt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { canExport } = usePermissions();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function onExport() {
    setExporting(true);
    setExportError(null);
    try {
      if (kind === "death") {
        const all = deaths.slice().sort((a, b) => a.name.localeCompare(b.name));
        await exportRegistryXlsx(
          "death",
          [
            t("registry.name"),
            t("registry.houseName"),
            t("registry.parentName"),
            t("registry.age"),
            t("registry.dateOfDeath"),
            t("registry.placeOfDeath"),
          ],
          all.map((r) => [
            r.name,
            r.houseName,
            r.parentName,
            r.age,
            r.dateOfDeath,
            r.placeOfDeath,
          ]),
        );
      } else {
        const all = births.slice().sort((a, b) => a.name.localeCompare(b.name));
        await exportRegistryXlsx(
          "birth",
          [
            t("registry.name"),
            t("registry.houseName"),
            t("registry.parentName"),
            t("registry.dateOfBirth"),
            t("registry.placeOfBirth"),
          ],
          all.map((r) => [
            r.name,
            r.houseName,
            r.parentName,
            r.dateOfBirth,
            r.placeOfBirth,
          ]),
        );
      }
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => subscribeHouseholds(setHouseholds), []);
  useEffect(() => {
    setLoadError(null);
    if (kind === "death") {
      return subscribeDeathRecords(setDeaths, (e) => setLoadError(e.message));
    }
    return subscribeBirthRecords(setBirths, (e) => setLoadError(e.message));
  }, [kind]);

  const houseQuery = kind === "death" ? deathForm.houseQuery : birthForm.houseQuery;
  const householdId =
    kind === "death" ? deathForm.householdId : birthForm.householdId;

  useEffect(() => {
    if (!householdId) {
      setPeople([]);
      return;
    }
    let cancelled = false;
    void listFamilies(householdId).then((families) => {
      if (cancelled) return;
      const names = families
        .filter((f) => f.active)
        .flatMap((f) => f.memberNames)
        .map((n) => n.trim())
        .filter(Boolean);
      setPeople([...new Set(names)]);
    });
    return () => {
      cancelled = true;
    };
  }, [householdId]);

  const houseMatches = useMemo(() => {
    const q = houseQuery.trim().toLowerCase();
    if (!q) return households;
    return households.filter((h) => h.name.toLowerCase().includes(q));
  }, [households, houseQuery]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const source = kind === "death" ? deaths : births;
    const filtered = q
      ? source.filter((r) =>
          [r.name, r.houseName, r.parentName].some((v) =>
            v.toLowerCase().includes(q),
          ),
        )
      : source;
    return filtered.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [kind, deaths, births, search]);

  function openCreate() {
    setEditingId(null);
    setDeathForm(emptyDeath());
    setBirthForm(emptyBirth());
    setError(null);
    setHousePrompt(null);
    setOpen(true);
  }

  function openEditDeath(row: DeathRecord) {
    setEditingId(row.id);
    setDeathForm({
      name: row.name,
      householdId: row.householdId,
      houseQuery: row.houseName,
      parentName: row.parentName,
      age: row.age == null ? "" : String(row.age),
      dateOfDeath: row.dateOfDeath,
      placeOfDeath: row.placeOfDeath,
    });
    setError(null);
    setHousePrompt(null);
    setOpen(true);
  }

  function openEditBirth(row: BirthRecord) {
    setEditingId(row.id);
    setBirthForm({
      name: row.name,
      householdId: row.householdId,
      houseQuery: row.houseName,
      parentName: row.parentName,
      dateOfBirth: row.dateOfBirth,
      placeOfBirth: row.placeOfBirth,
    });
    setError(null);
    setHousePrompt(null);
    setOpen(true);
  }

  function resolveHouse():
    | { householdId: string | null; houseName: string }
    | "prompt" {
    const typed = houseQuery.trim();
    if (!typed) return { householdId: null, houseName: "" };
    if (householdId) {
      const linked = households.find((h) => h.id === householdId);
      if (linked) return { householdId: linked.id, houseName: linked.name };
    }
    const exact = households.find(
      (h) => h.name.toLowerCase() === typed.toLowerCase(),
    );
    if (exact) return { householdId: exact.id, houseName: exact.name };
    return "prompt";
  }

  async function onSave() {
    if (!user) return;
    const house = resolveHouse();
    if (house === "prompt") {
      setHousePrompt(houseQuery.trim());
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (kind === "death") {
        const age =
          deathForm.age.trim() === "" ? null : Number(deathForm.age);
        const input = {
          name: deathForm.name,
          householdId: house.householdId,
          houseName: house.houseName,
          parentName: deathForm.parentName,
          age: age != null && Number.isFinite(age) ? age : null,
          dateOfDeath: deathForm.dateOfDeath,
          placeOfDeath: deathForm.placeOfDeath,
        };
        if (editingId) await updateDeathRecord(user.uid, editingId, input);
        else await createDeathRecord(user.uid, input);
      } else {
        const input = {
          name: birthForm.name,
          householdId: house.householdId,
          houseName: house.houseName,
          parentName: birthForm.parentName,
          dateOfBirth: birthForm.dateOfBirth,
          placeOfBirth: birthForm.placeOfBirth,
        };
        if (editingId) await updateBirthRecord(user.uid, editingId, input);
        else await createBirthRecord(user.uid, input);
      }
      setOpen(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onCreateHouse() {
    if (!user || !housePrompt) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createHousehold(user.uid, { name: housePrompt });
      if (kind === "death") {
        setDeathForm((s) => ({
          ...s,
          householdId: id,
          houseQuery: housePrompt,
        }));
      } else {
        setBirthForm((s) => ({
          ...s,
          householdId: id,
          houseQuery: housePrompt,
        }));
      }
      setHousePrompt(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setBusy(true);
    try {
      if (kind === "death") await deleteDeathRecord(id);
      else await deleteBirthRecord(id);
    } finally {
      setBusy(false);
    }
  }

  function setHouseQuery(value: string) {
    if (kind === "death") {
      setDeathForm((s) => ({ ...s, houseQuery: value, householdId: null }));
    } else {
      setBirthForm((s) => ({ ...s, houseQuery: value, householdId: null }));
    }
  }

  function pickHouse(h: Household) {
    if (kind === "death") {
      setDeathForm((s) => ({
        ...s,
        householdId: h.id,
        houseQuery: h.name,
      }));
    } else {
      setBirthForm((s) => ({
        ...s,
        householdId: h.id,
        houseQuery: h.name,
      }));
    }
    setHousePrompt(null);
  }

  const nameValue = kind === "death" ? deathForm.name : birthForm.name;

  return (
    <div className="space-y-6">
      <RegistryTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">
            {kind === "death" ? t("registry.deathHeading") : t("registry.birthHeading")}
          </h1>
        </div>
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

      {exportError ? (
        <p className="text-sm text-destructive">{exportError}</p>
      ) : null}
      {loadError ? (
        <p className="text-sm text-destructive">{loadError}</p>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("registry.name")}</TableHead>
            <TableHead>{t("registry.houseName")}</TableHead>
            <TableHead>{t("registry.parentName")}</TableHead>
            {kind === "death" ? <TableHead>{t("registry.age")}</TableHead> : null}
            <TableHead>
              {kind === "death" ? t("registry.dateOfDeath") : t("registry.dateOfBirth")}
            </TableHead>
            <TableHead>
              {kind === "death"
                ? t("registry.placeOfDeath")
                : t("registry.placeOfBirth")}
            </TableHead>
            <TableHead>{t("common.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={kind === "death" ? 7 : 6}>
                {t("registry.empty")}
              </TableCell>
            </TableRow>
          ) : kind === "death" ? (
            (rows as DeathRecord[]).map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.name}</TableCell>
                <TableCell>{row.houseName || t("common.dash")}</TableCell>
                <TableCell>{row.parentName || t("common.dash")}</TableCell>
                <TableCell>{row.age ?? t("common.dash")}</TableCell>
                <TableCell>{row.dateOfDeath}</TableCell>
                <TableCell>{row.placeOfDeath || t("common.dash")}</TableCell>
                <TableCell className="space-x-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditDeath(row)}
                  >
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
          ) : (
            (rows as BirthRecord[]).map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.name}</TableCell>
                <TableCell>{row.houseName || t("common.dash")}</TableCell>
                <TableCell>{row.parentName || t("common.dash")}</TableCell>
                <TableCell>{row.dateOfBirth}</TableCell>
                <TableCell>{row.placeOfBirth || t("common.dash")}</TableCell>
                <TableCell className="space-x-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openEditBirth(row)}
                  >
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg" scrollable>
          <DialogHeader>
            <DialogTitle>
              {editingId ? t("registry.editRow") : t("registry.addRow")}
            </DialogTitle>
            <DialogDescription>{t("registry.dialogHelp")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 overflow-y-auto">
            <div className="space-y-1">
              <Label htmlFor="reg-house">{t("registry.houseName")}</Label>
              <Input
                id="reg-house"
                value={houseQuery}
                onChange={(e) => setHouseQuery(e.target.value)}
                placeholder={t("registry.houseSearch")}
              />
              <div className="max-h-28 overflow-y-auto rounded border">
                <button
                  type="button"
                  className="block w-full px-2 py-1 text-left text-xs hover:bg-muted"
                  onClick={() => {
                    if (kind === "death") {
                      setDeathForm((s) => ({
                        ...s,
                        householdId: null,
                        houseQuery: "",
                      }));
                    } else {
                      setBirthForm((s) => ({
                        ...s,
                        householdId: null,
                        houseQuery: "",
                      }));
                    }
                  }}
                >
                  {t("registry.leaveHouseBlank")}
                </button>
                {houseMatches.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="block w-full px-2 py-1 text-left text-sm hover:bg-muted"
                    onClick={() => pickHouse(h)}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="reg-name">{t("registry.name")}</Label>
              <Input
                id="reg-name"
                value={nameValue}
                onChange={(e) => {
                  const value = e.target.value;
                  if (kind === "death") {
                    setDeathForm((s) => ({ ...s, name: value }));
                  } else {
                    setBirthForm((s) => ({ ...s, name: value }));
                  }
                }}
              />
              {people.length > 0 ? (
                <div className="max-h-24 overflow-y-auto rounded border">
                  {people
                    .filter((p) =>
                      p.toLowerCase().includes(nameValue.trim().toLowerCase()),
                    )
                    .map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="block w-full px-2 py-1 text-left text-sm hover:bg-muted"
                        onClick={() => {
                          if (kind === "death") {
                            setDeathForm((s) => ({ ...s, name: p }));
                          } else {
                            setBirthForm((s) => ({ ...s, name: p }));
                          }
                        }}
                      >
                        {p}
                      </button>
                    ))}
                </div>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label htmlFor="reg-parent">{t("registry.parentName")}</Label>
              <Input
                id="reg-parent"
                value={kind === "death" ? deathForm.parentName : birthForm.parentName}
                onChange={(e) => {
                  const value = e.target.value;
                  if (kind === "death") {
                    setDeathForm((s) => ({ ...s, parentName: value }));
                  } else {
                    setBirthForm((s) => ({ ...s, parentName: value }));
                  }
                }}
              />
            </div>
            {kind === "death" ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="reg-age">{t("registry.age")}</Label>
                  <Input
                    id="reg-age"
                    type="number"
                    min={0}
                    value={deathForm.age}
                    onChange={(e) =>
                      setDeathForm((s) => ({ ...s, age: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-dod">{t("registry.dateOfDeath")}</Label>
                  <Input
                    id="reg-dod"
                    type="date"
                    value={deathForm.dateOfDeath}
                    onChange={(e) =>
                      setDeathForm((s) => ({ ...s, dateOfDeath: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-pod">{t("registry.placeOfDeath")}</Label>
                  <Input
                    id="reg-pod"
                    value={deathForm.placeOfDeath}
                    onChange={(e) =>
                      setDeathForm((s) => ({
                        ...s,
                        placeOfDeath: e.target.value,
                      }))
                    }
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <Label htmlFor="reg-dob">{t("registry.dateOfBirth")}</Label>
                  <Input
                    id="reg-dob"
                    type="date"
                    value={birthForm.dateOfBirth}
                    onChange={(e) =>
                      setBirthForm((s) => ({ ...s, dateOfBirth: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="reg-pob">{t("registry.placeOfBirth")}</Label>
                  <Input
                    id="reg-pob"
                    value={birthForm.placeOfBirth}
                    onChange={(e) =>
                      setBirthForm((s) => ({
                        ...s,
                        placeOfBirth: e.target.value,
                      }))
                    }
                  />
                </div>
              </>
            )}
            {housePrompt ? (
              <div className="space-y-2 rounded border border-destructive/40 p-3">
                <p className="text-sm">
                  {t("registry.unknownHouse", { name: housePrompt })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setHousePrompt(null)}
                  >
                    {t("registry.fixSpelling")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void onCreateHouse()}
                  >
                    {t("registry.createMember")}
                  </Button>
                </div>
              </div>
            ) : null}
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
