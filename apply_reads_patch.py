#!/usr/bin/env python3
"""
apply_reads_patch.py — apply jamia-reads-fix-patch.zip to jamia-site.

    cd ~/Downloads
    python3 apply_reads_patch.py --dry-run
    python3 apply_reads_patch.py
    python3 apply_reads_patch.py --force     # overwrite files with uncommitted edits

Backups -> ~/Downloads/jamia-patch-backup-<timestamp>/
"""
import argparse, datetime, shutil, subprocess, sys, zipfile
from pathlib import Path

DEFAULT_REPO = "/Volumes/abdelhag/baseet/jamia/jamia-site"
HERE = Path(__file__).resolve().parent
ZIP_NAME = "jamia-reads-fix-patch.zip"


def dirty(repo, rel):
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
    repo, zp = Path(a.repo).expanduser(), Path(a.zip).expanduser()
    if not (repo / "package.json").exists() or not (repo / "src").is_dir():
        sys.exit(f"Not the jamia-site repo: {repo}")
    if not zp.exists():
        sys.exit(f"Zip not found: {zp}")
    with zipfile.ZipFile(zp) as z:
        names = [n for n in z.namelist() if n.startswith("files/") and not n.endswith("/")]
        bad = [n[6:] for n in names if (repo / n[6:]).exists() and dirty(repo, n[6:])]
        if bad and not a.force:
            print("Uncommitted changes in (commit first, or use --force):")
            for b in bad:
                print("  ", b)
            sys.exit(1)
        backup = Path.home() / "Downloads" / f"jamia-patch-backup-{datetime.datetime.now():%Y%m%d-%H%M%S}"
        for n in names:
            rel = n[6:]
            t = repo / rel
            print(("UPDATE " if t.exists() else "NEW    ") + rel)
            if a.dry_run:
                continue
            if t.exists():
                (backup / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(t, backup / rel)
            t.parent.mkdir(parents=True, exist_ok=True)
            t.write_bytes(z.read(n))
    if a.dry_run:
        print("\nDry run — nothing written.")
        return
    print(f"\nDone. Backups: {backup}")
    print(f"Next:\n  cd {repo}\n  npx tsc --noEmit && npm test")


if __name__ == "__main__":
    main()
