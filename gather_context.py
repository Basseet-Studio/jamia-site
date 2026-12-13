#!/usr/bin/env python3
"""
gather_context.py — collect jamia-site repo context into upload-sized markdown parts.

Run from the repo root:
    cd /Volumes/abdelhag/baseet/jamia/jamia-site
    python3 ~/Downloads/gather_context.py            # default 90 KB per part
    python3 ~/Downloads/gather_context.py --max-kb 60 --no-tsc

Output: ~/Downloads/jamia-context-YYYYMMDD-HHMM/part_01.md, part_02.md, ... + INDEX.txt
Read-only: nothing in the repo is modified. .env files / lockfiles / binaries are skipped.
"""
import argparse
import datetime
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path.cwd()

EXCLUDE_DIRS = {
    "node_modules", ".next", ".git", ".specify", ".vscode", ".github", "coverage",
    "playwright-report", "test-results", ".firebase", "out", "dist", ".turbo", "public",
}
SKIP_FILE = re.compile(
    r"(^\.env|\.env\.|env copy|\.log$|package-lock\.json$|pnpm-lock\.yaml$|\.lock$|"
    r"\.tsbuildinfo$|\.(png|jpe?g|gif|ico|svg|webp|woff2?|ttf|otf|pdf|zip|mp4|xlsx|xls)$)",
    re.I,
)
TEXT_EXT = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".md", ".css", ".rules", ".yml", ".yaml", ".txt"}
LANG = {".ts": "ts", ".tsx": "tsx", ".js": "js", ".jsx": "jsx", ".mjs": "js", ".cjs": "js",
        ".json": "json", ".css": "css", ".md": "md", ".rules": "js", ".yml": "yaml", ".yaml": "yaml"}

ROOT_FILES = ["package.json", "tsconfig.json", "next.config.ts", "firebase.json", "firestore.rules",
              "firestore.indexes.json", "AGENTS.md", "test-fail.md", "vitest.config.ts", "playwright.config.ts"]

KEY = re.compile(r"payment|member|histor|print|receipt|famil|household|export|excel|coverage|statement|ledger", re.I)
CONTENT_BOOST = re.compile(r"window\.print|@media\s+print|\bprint:|useReactToPrint|['\"]payments['\"]|memberHistory")

GREP = [
    ("print-related", r"window\.print|@media\s+print|\bprint:|useReactToPrint|[Pp]rintable|[Pp]rint[A-Z]\w*|['\"]print['\"]"),
    ("payments queries / subscriptions", r"['\"]payments['\"]|collectionGroup|orderBy\(|where\(|limit\(|onSnapshot"),
    ("history", r"[Hh]istory"),
    ("routing / params", r"\bparams\b|useParams|searchParams|useSearchParams|router\.(push|replace)|<Link|href="),
    ("dialogs / sheets", r"<(Dialog|Sheet|Drawer|Popover)\b"),
    ("swallowed errors", r"\.catch\(|catch\s*\(|console\.(error|warn)|onError"),
    ("TODO / FIXME", r"TODO|FIXME|HACK|XXX"),
]
SPEC_GREP = r"payment history|[Pp]rint|receipt|member detail|history"


def run(cmd, timeout=60):
    try:
        r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        return (r.stdout + r.stderr).strip() or "(no output)"
    except FileNotFoundError:
        return f"(command not found: {cmd[0]})"
    except subprocess.TimeoutExpired:
        return f"(timed out after {timeout}s)"


def walk(base):
    base = ROOT / base
    if not base.exists():
        return []
    out = []
    for p in sorted(base.rglob("*")):
        rel = p.relative_to(ROOT)
        if any(part in EXCLUDE_DIRS for part in rel.parts):
            continue
        if p.is_file() and not SKIP_FILE.search(p.name):
            out.append(rel)
    return out


def read(rel):
    try:
        return (ROOT / rel).read_text(encoding="utf-8", errors="replace")
    except Exception as e:
        return f"(could not read: {e})"


def priority(rel, text):
    s = rel.as_posix()
    if s.startswith("src/messages/"):
        return 3 if s.endswith("en.json") else 99
    if s.startswith("src/components/ui/"):
        p = 4
    elif s.startswith("src/") and KEY.search(s):
        return 1
    elif s.startswith(("src/lib/types", "src/lib/schemas", "src/lib/hooks", "src/lib/firebase",
                       "src/lib/utils", "src/lib/services/index", "src/app/")):
        p = 2
    elif s.startswith("tests/") and KEY.search(s):
        return 2
    elif s.startswith("src/"):
        p = 3
    elif s.startswith(("tests/", "scripts/")):
        return 5
    else:
        return 99
    if CONTENT_BOOST.search(text):
        return 1
    return p


def grep(files, pattern, cap=250):
    rx = re.compile(pattern)
    hits = []
    for rel in files:
        for i, line in enumerate(read(rel).splitlines(), 1):
            if rx.search(line):
                hits.append(f"{rel.as_posix()}:{i}: {line.strip()[:200]}")
                if len(hits) >= cap:
                    hits.append(f"... capped at {cap} hits")
                    return "\n".join(hits)
    return "\n".join(hits) or "(no matches)"


class Packer:
    def __init__(self, limit):
        self.limit = limit
        self.parts = [[]]
        self.sizes = [0]
        self.index = [[]]

    def _add(self, title, body, lang):
        block = f"\n\n===== {title} =====\n```{lang}\n{body.rstrip()}\n```\n"
        size = len(block.encode())
        if self.sizes[-1] and self.sizes[-1] + size > self.limit:
            self.parts.append([]); self.sizes.append(0); self.index.append([])
        self.parts[-1].append(block)
        self.sizes[-1] += size
        self.index[-1].append(title)

    def add(self, title, body, lang=""):
        if len(body.encode()) + 300 <= self.limit:
            return self._add(title, body, lang)
        chunk, cur, n = [], 0, 1
        for ln in body.splitlines(keepends=True):
            ln_size = len(ln.encode())
            if chunk and cur + ln_size > self.limit - 2000:
                self._add(f"{title} [chunk {n}]", "".join(chunk), lang)
                chunk, cur, n = [], 0, n + 1
            chunk.append(ln); cur += ln_size
        if chunk:
            self._add(f"{title} [chunk {n}]", "".join(chunk), lang)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-kb", type=int, default=90)
    ap.add_argument("--no-tsc", action="store_true")
    args = ap.parse_args()

    if not (ROOT / "package.json").exists() or not (ROOT / "src").exists():
        sys.exit(f"Run this from the jamia-site repo root (no package.json/src in {ROOT}).")

    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M")
    out_dir = Path.home() / "Downloads" / f"jamia-context-{stamp}"
    out_dir.mkdir(parents=True, exist_ok=True)

    src_files = walk("src")
    test_files = walk("tests")
    script_files = walk("scripts")
    spec_files = [f for f in walk("specs") if f.suffix == ".md"]
    code_files = src_files + test_files + script_files

    pk = Packer(args.max_kb * 1024)

    # ---- overview ----
    next_ver = "(node_modules/next not found)"
    nv = ROOT / "node_modules/next/package.json"
    if nv.exists():
        next_ver = json.loads(nv.read_text()).get("version", "?")
    docs = ROOT / "node_modules/next/dist/docs"
    docs_list = "\n".join(p.relative_to(docs).as_posix() for p in sorted(docs.rglob("*.md"))[:400]) if docs.exists() else "(no docs folder)"

    pk.add("META", f"generated: {stamp}\nroot: {ROOT}\nnext installed: {next_ver}\nmax part size: {args.max_kb} KB")
    pk.add("GIT STATUS", run(["git", "status", "--short", "--branch"]))
    pk.add("GIT LOG (last 25)", run(["git", "log", "--oneline", "--decorate", "-25"]))
    pk.add("GIT DIFF STAT (uncommitted)", run(["git", "diff", "--stat"]))

    routes = [f.as_posix() for f in src_files if f.as_posix().startswith("src/app/") and
              f.name in ("page.tsx", "layout.tsx", "loading.tsx", "error.tsx", "not-found.tsx", "route.ts")]
    pk.add("ROUTE FILES (src/app)", "\n".join(routes))
    tree = "\n".join(f"{f.as_posix()}  ({(ROOT / f).stat().st_size} B)" for f in code_files)
    pk.add("FILE TREE (src, tests, scripts)", tree)
    pk.add("SPEC FILES", "\n".join(f.as_posix() for f in spec_files))

    for name in ROOT_FILES:
        if (ROOT / name).exists():
            p = Path(name)
            pk.add(f"FILE: {name}", read(p), LANG.get(p.suffix, ""))

    if not args.no_tsc:
        if (ROOT / "node_modules").exists() and shutil.which("npx"):
            print("Running tsc --noEmit (up to 4 min)...")
            pk.add("TYPECHECK: npx tsc --noEmit", run(["npx", "tsc", "--noEmit", "--pretty", "false"], timeout=240))
        else:
            pk.add("TYPECHECK", "(skipped: node_modules or npx missing)")

    for label, pat in GREP:
        pk.add(f"GREP src/: {label}", grep(src_files, pat))
    pk.add("GREP specs/: payment history / print / receipt", grep(spec_files, SPEC_GREP, cap=150))
    pk.add("NEXT DOCS INDEX (node_modules/next/dist/docs)", docs_list)

    # ---- source files by priority ----
    ranked = []
    for rel in code_files:
        if rel.suffix not in TEXT_EXT:
            continue
        text = read(rel)
        pr = priority(rel, text)
        if pr < 99:
            ranked.append((pr, rel.as_posix(), rel, text))
    ranked.sort()

    for pr, s, rel, text in ranked:
        pk.add(f"FILE [p{pr}]: {s} ({len(text.splitlines())} lines)", text, LANG.get(rel.suffix, ""))

    # ---- write ----
    total = len(pk.parts)
    idx_lines = []
    for i, (blocks, titles) in enumerate(zip(pk.parts, pk.index), 1):
        name = f"part_{i:02d}.md"
        header = f"# jamia-site context — part {i} of {total}\n"
        (out_dir / name).write_text(header + "".join(blocks), encoding="utf-8")
        idx_lines.append(f"{name}  ({pk.sizes[i-1] // 1024} KB)")
        idx_lines += [f"    {t}" for t in titles]
    (out_dir / "INDEX.txt").write_text("\n".join(idx_lines) + "\n", encoding="utf-8")

    print(f"\nDone: {total} part(s) in {out_dir}")
    print(f"Files collected: {len(ranked)}  (p1 = payment/member/print related, uploaded first)")
    print("Upload part_01.md first, then the rest in order.")


if __name__ == "__main__":
    main()
