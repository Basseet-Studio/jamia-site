#!/usr/bin/env python3
"""
apply_patch.py — apply jamia-payment-history-patch.zip to jamia-site.

Run from Downloads (zip must be next to this script):
    cd ~/Downloads
    python3 apply_patch.py                # apply
    python3 apply_patch.py --dry-run      # show what would change
    python3 apply_patch.py --force        # overwrite even if target files have uncommitted edits
    python3 apply_patch.py --repo /other/path/jamia-site

Backups of overwritten files go to ~/Downloads/jamia-patch-backup-<timestamp>/
Undo: git checkout -- <files> && rm src/lib/hooks/useHouseholdPayments.ts
"""
import argparse
import datetime
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

DEFAULT_REPO = "/Volumes/abdelhag/baseet/jamia/jamia-site"
HERE = Path(__file__).resolve().parent
ZIP_NAME = "jamia-payment-history-patch.zip"


def git_dirty(repo: Path, rel: str) -> bool:
    r = subprocess.run(["git", "status", "--porcelain", "--", rel],
                       cwd=repo, capture_output=True, text=True)
    return bool(r.stdout.strip())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=DEFAULT_REPO)
    ap.add_argument("--zip", default=str(HERE / ZIP_NAME))
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    repo = Path(a.repo).expanduser()
    zpath = Path(a.zip).expanduser()
    if not (repo / "package.json").exists() or not (repo / "src").is_dir():
        sys.exit(f"Not the jamia-site repo: {repo}")
    if not zpath.exists():
        sys.exit(f"Zip not found: {zpath}")

    with zipfile.ZipFile(zpath) as z:
        entries = [n for n in z.namelist() if n.startswith("files/") and not n.endswith("/")]
        if not entries:
            sys.exit("Zip has no files/ entries.")

        dirty = []
        for n in entries:
            rel = n[len("files/"):]
            if (repo / rel).exists() and git_dirty(repo, rel):
                dirty.append(rel)
        if dirty and not a.force:
            print("These files have uncommitted changes — commit/stash them or use --force:")
            for d in dirty:
                print("  ", d)
            sys.exit(1)

        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        backup = Path.home() / "Downloads" / f"jamia-patch-backup-{stamp}"

        for n in entries:
            rel = n[len("files/"):]
            target = repo / rel
            action = "UPDATE" if target.exists() else "NEW   "
            print(f"{action} {rel}")
            if a.dry_run:
                continue
            if target.exists():
                b = backup / rel
                b.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(target, b)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(z.read(n))

    if a.dry_run:
        print("\nDry run — nothing written.")
        return
    print(f"\nDone. Backups: {backup}")
    print("Next (in the repo):")
    print(f"  cd {repo}")
    print("  npx tsc --noEmit && npm test")
    print("  npm run dev   # open a member -> 'Varisankya history' card, try Print / PDF")


if __name__ == "__main__":
    main()
