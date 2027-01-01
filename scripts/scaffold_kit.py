#!/usr/bin/env python3
"""scaffold_kit.py — dựng phần TĨNH của bộ kit bàn giao cho AI agent từ assets/templates.

Dùng:
  python scaffold_kit.py <repo> --name "Tên dự án" [--owner "Tên chủ SP"] [--tier S|M|L]
         [--tools claude,copilot,cursor] [--lang vi] [--incoming] [--dry-run] [--var KEY=VALUE ...]

- KHÔNG BAO GIỜ ghi đè file đã có (bỏ qua và báo).
- --incoming: ghi toàn bộ vào <repo>/_incoming/ (để hợp nhất 3 chiều với repo đang chạy).
- Placeholder dạng {{TÊN}} được điền (PROJECT_NAME, PROJECT_SLUG, OWNER, DATE, TIER, LANG, MAIN_BRANCH, DEV_BRANCH, KIT_VERSION);
  placeholder dạng {{FILL: …}} là chỗ NỘI DUNG RIÊNG DỰ ÁN, người/agent phải viết (audit_project.py sẽ báo).
"""
import argparse, datetime, hashlib, json, re, shutil, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
TPL = SKILL / "assets" / "templates"
CATALOG = SKILL / "references" / "catalog.json"
RANK = {"S": 0, "M": 1, "L": 2}
KIT_VERSION = "1.0"

EXTRAS = {  # template phụ theo tier (không nằm trong catalog)
    "S": [],
    "M": ["docs/specs/_MILESTONE-SPEC-TEMPLATE.md", "docs/skills/SKILL-TEMPLATE.md", "docs/acceptance/ACCEPTANCE-TEMPLATE.md", "scripts/check-cheats.allow.json", ".github/workflows/ci.yml"],
    "L": ["docs/facts/TEMPLATE.md"],
}
POINTERS = {
    "claude": ("CLAUDE.md", "pointers/CLAUDE.md"),
    "copilot": (".github/copilot-instructions.md", "pointers/copilot-instructions.md"),
    "cursor": (".cursor/rules/agents.mdc", "pointers/agents.mdc"),
}
GITIGNORE = """# Bí mật và cấu hình cục bộ
.env
.env.*
*.pem
*.key
# Build / phụ thuộc
node_modules/
dist/
build/
coverage/
__pycache__/
*.pyc
.venv/
# Công cụ / hệ điều hành
.DS_Store
Thumbs.db
*.log
# Dữ liệu thật chưa ẩn danh (đặt ở kho riêng)
fixtures-real/
# Thư mục tạm của kit
_incoming/
"""
GITATTR = "* text=auto eol=lf\n"
LIVING_DIRS = ["docs/spikes", "docs/acceptance", "docs/facts", "docs/adr"]


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def render(text: str, vars_: dict) -> str:
    # Khối theo tier: <!--M+--> ... <!--/M+--> giữ lại nếu tier >= M (tương tự S+, L+, và <!--S-->…<!--/S--> chỉ cho tier S)
    tier = vars_.get("TIER", "M")

    def tier_block(m):
        mark, body = m.group(1), m.group(2)
        plus = mark.endswith("+")
        t = mark.rstrip("+")
        keep = RANK[tier] >= RANK[t] if plus else tier == t
        return body if keep else ""
    pat = re.compile(r"<!--([SML]\+?)-->(.*?)<!--/\1-->\n?", re.S)
    for _ in range(5):  # khối lồng nhau: xử lý lặp tới khi ổn định
        nxt = pat.sub(tier_block, text)
        if nxt == text:
            break
        text = nxt

    def rep(m):
        k = m.group(1)
        return vars_.get(k, m.group(0))
    return re.sub(r"\{\{([A-Z][A-Z0-9_]*)\}\}", rep, text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("repo")
    ap.add_argument("--name", required=True)
    ap.add_argument("--owner", default="Chủ sản phẩm")
    ap.add_argument("--tier", default="M", choices=["S", "M", "L"])
    ap.add_argument("--tools", default="claude")
    ap.add_argument("--lang", default="vi")
    ap.add_argument("--main-branch", default="main")
    ap.add_argument("--dev-branch", default="develop")
    ap.add_argument("--incoming", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--var", action="append", default=[])
    a = ap.parse_args()

    repo = Path(a.repo).resolve()
    base = repo / "_incoming" if a.incoming else repo
    cat = json.loads(CATALOG.read_text(encoding="utf-8"))
    slug = re.sub(r"[^a-z0-9]+", "-", a.name.lower()).strip("-") or "project"
    vars_ = {"PROJECT_NAME": a.name, "PROJECT_SLUG": slug, "OWNER": a.owner, "DATE": datetime.date.today().isoformat(),
             "TIER": a.tier, "LANG": a.lang, "MAIN_BRANCH": a.main_branch, "DEV_BRANCH": a.dev_branch, "KIT_VERSION": KIT_VERSION}
    for kv in a.var:
        if "=" in kv:
            k, v = kv.split("=", 1)
            vars_[k.strip()] = v

    plan = []  # (dest_rel, src_path or None, inline_text or None)
    for d in cat["docs"]:
        if RANK[d["tier"]] > RANK[a.tier] or not d.get("template"):
            continue
        plan.append((d["path"] if not d.get("is_dir") else d["template"], TPL / d["template"], None))
    for rel in sum((EXTRAS[t] for t in ("S", "M", "L") if RANK[t] <= RANK[a.tier]), []):
        plan.append((rel, TPL / rel, None))
    for t in [x.strip() for x in a.tools.split(",") if x.strip()]:
        if t in POINTERS:
            dest, src = POINTERS[t]
            plan.append((dest, TPL / src, None))
    plan.append((".gitignore", None, GITIGNORE))
    plan.append((".gitattributes", None, GITATTR))

    created, skipped, missing_tpl = [], [], []
    for dest, src, inline in plan:
        out = base / dest
        if out.exists():
            skipped.append(dest)
            continue
        if src is not None and not src.exists():
            missing_tpl.append(dest)
            continue
        data = inline if inline is not None else src.read_text(encoding="utf-8")
        data = render(data, vars_)
        if not a.dry_run:
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(data, encoding="utf-8", newline="\n")
        created.append({"path": dest, "sha256": sha(data.encode("utf-8"))})
    if not a.dry_run:
        for d in LIVING_DIRS:
            if RANK[a.tier] >= RANK["M"] or d.endswith("adr") is False and RANK[a.tier] >= RANK["L"]:
                p = base / d
                if not p.exists() and not any((base / d).glob("*")):
                    p.mkdir(parents=True, exist_ok=True)
                    (p / ".gitkeep").write_text("", encoding="utf-8")
        manifest = {"kit_version": KIT_VERSION, "created": vars_["DATE"], "tier": a.tier, "project": a.name,
                    "files": created, "skipped": skipped}
        mp = base / ".kit-manifest.json"
        if not mp.exists():
            mp.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"{'[dry-run] ' if a.dry_run else ''}Tier {a.tier} → {base}")
    print(f"  Tạo mới: {len(created)} · Bỏ qua (đã có): {len(skipped)} · Thiếu template: {len(missing_tpl)}")
    for c in created:
        print(f"   + {c['path']}")
    for s in skipped:
        print(f"   = {s} (đã có, không ghi đè)")
    for m in missing_tpl:
        print(f"   ! thiếu template cho {m}")
    print("\nBước tiếp: viết nội dung riêng (chỗ có {{FILL: …}}), rồi chạy:\n  python audit_project.py " + str(repo))
    if a.incoming:
        print("Chế độ --incoming: hợp nhất 3 chiều file tĩnh; KHÔNG ghi đè STATE/OWNER-INBOX/open-questions/adr/facts/spikes/acceptance.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
