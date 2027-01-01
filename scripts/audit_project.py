#!/usr/bin/env python3
"""audit_project.py — kiểm tra bộ tài liệu bàn giao cho AI agent của một repo.

Dùng:
  python audit_project.py <repo> [--tier auto|S|M|L] [--json] [--out report.md] [--strict]
Cấu hình tùy chọn trong <repo>/.kit-audit.json:
  {"id_prefixes": ["FR","NFR","WA"], "generated_ok": ["^docs/foo/"], "ignore_paths": ["_incoming/"], "tier": "M"}
Mã thoát: 0 = không có BLOCKER (và không có MAJOR nếu --strict); 1 = có vấn đề chặn.
"""
import argparse, glob, json, os, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CATALOG = HERE.parent / "references" / "catalog.json"
TIER_RANK = {"S": 0, "M": 1, "L": 2}
PLACEHOLDER = re.compile(r"\{\{[^}\n]+\}\}")
DONE_MARK = re.compile(r"✔|✅|\bDONE\b|\bDone\b|\bxong\b", re.I)
DEFAULT_GENERATED_OK = [
    r"^docs/(acceptance|spikes|facts|adr|_unsorted)/", r"^docs/specs/M\{n\}", r"^docs/diagnostics\.md",
    r"^docs/semantics\.md", r"^docs/architecture\.md", r"^docs/parity-matrix\.md", r"^\.github/workflows/",
]
SECRET_PATTERNS = [
    (re.compile(r"AKIA[0-9A-Z]{16}"), "khóa AWS"),
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"), "khóa riêng"),
    (re.compile(r"(?i)\b(api[_-]?key|secret|passwd|password|token)\b\s*[:=]\s*['\"][^'\"\s]{10,}['\"]"), "bí mật dạng gán chuỗi"),
]


def read(p: Path) -> str:
    try:
        return p.read_text(encoding="utf-8-sig", errors="replace")
    except Exception:
        return ""


def words(t: str) -> int:
    t = re.sub(r"```.*?```", " ", t, flags=re.S)
    return len(re.findall(r"\w+", t, flags=re.U))


class Report:
    def __init__(self):
        self.f = []

    def add(self, sev, code, path, msg, fix=""):
        self.f.append({"sev": sev, "code": code, "path": path, "msg": msg, "fix": fix})

    def count(self, sev):
        return sum(1 for x in self.f if x["sev"] == sev)


def detect_tier(root: Path, specs: list) -> str:
    if (root / "docs/AMENDMENTS.md").exists() or (root / "docs/SPIKES.md").exists() or (root / "docs/facts").exists():
        return "L"
    if specs or (root / "docs/AUTONOMY.md").exists() or (root / "docs/PROMPTS.md").exists():
        return "M"
    if (root / "AGENTS.md").exists() or (root / "docs/PRD.md").exists():
        return "S"
    return "M"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("repo")
    ap.add_argument("--tier", default="auto", choices=["auto", "S", "M", "L"])
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--out")
    ap.add_argument("--strict", action="store_true", help="MAJOR cũng làm thất bại")
    ap.add_argument("--catalog", default=str(CATALOG))
    a = ap.parse_args()

    root = Path(a.repo).resolve()
    if not root.is_dir():
        print(f"Không tìm thấy thư mục: {root}", file=sys.stderr)
        return 3
    cat = json.loads(Path(a.catalog).read_text(encoding="utf-8"))
    cfg = {}
    if (root / ".kit-audit.json").exists():
        try:
            cfg = json.loads(read(root / ".kit-audit.json"))
        except Exception:
            pass
    prefixes = cfg.get("id_prefixes", ["FR", "NFR", "REQ", "US"])
    generated_ok = [re.compile(x) for x in DEFAULT_GENERATED_OK + cfg.get("generated_ok", [])]
    ignore_paths = ["_incoming/", "node_modules/", ".git/", "dist/", "build/"] + cfg.get("ignore_paths", [])

    def ignored(rel):
        return any(rel.startswith(i) or f"/{i}" in f"/{rel}" for i in ignore_paths)

    specs = sorted(p for p in glob.glob(str(root / "docs/specs/M*.md")))
    tier = a.tier if a.tier != "auto" else cfg.get("tier") or detect_tier(root, specs)
    rep = Report()
    total_w = 0.0
    earned = 0.0

    # ---------- tài liệu theo danh mục ----------
    for d in cat["docs"]:
        if TIER_RANK[d["tier"]] > TIER_RANK[tier]:
            continue
        w = d.get("weight", 1)
        total_w += w
        p = root / d["path"]
        if d.get("is_dir"):
            if not p.is_dir():
                sev = "BLOCKER" if w >= 5 else "MAJOR"
                rep.add(sev, "DOC-MISSING", d["path"], f"Thiếu thư mục ({d['purpose']})", f"tạo thư mục (scaffold_kit.py sẽ tạo kèm README mẫu)")
            else:
                earned += w
            continue
        if not p.exists():
            sev = "BLOCKER" if (d["tier"] == "S" or w >= 5) else "MAJOR"
            rep.add(sev, "DOC-MISSING", d["path"], f"Thiếu tài liệu: {d['purpose']}", f"scaffold_kit.py --tier {tier} hoặc viết theo references/document-catalog.md")
            continue
        text = read(p)
        issues = 0
        n_ph = len(PLACEHOLDER.findall(text))
        if n_ph:
            issues += 1
            rep.add("MAJOR", "DOC-PLACEHOLDER", d["path"], f"Còn {n_ph} placeholder chưa điền (ví dụ {PLACEHOLDER.search(text).group(0)})", "điền nội dung riêng của dự án; không để {{...}}")
        if d.get("min_words") and words(text) < d["min_words"]:
            issues += 1
            rep.add("MAJOR" if d["tier"] == "S" else "MINOR", "DOC-THIN", d["path"], f"Quá mỏng ({words(text)} từ < {d['min_words']})", "bổ sung nội dung tối thiểu theo document-catalog.md")
        for s in d.get("sections", []):
            if not any(re.search(x, text) for x in s["any"]):
                issues += 1
                sev = "MAJOR" if d["id"] in ("prd",) and s["name"] in ("Vấn đề/tầm nhìn", "Yêu cầu chức năng", "Tiêu chí thành công/nghiệm thu", "Phạm vi") else "MINOR"
                rep.add(sev, "DOC-SECTION", d["path"], f"Thiếu phần: {s['name']}", "thêm mục tương ứng")
        if text.count("\r\n") > 0 and d["path"].endswith(".md"):
            rep.add("MINOR", "DOC-CRLF", d["path"], "Dùng CRLF (nên LF)", "chuyển EOL sang LF")
        earned += w * (1.0 if issues == 0 else 0.5)

    # ---------- AGENTS.md độ dài ----------
    ag = root / "AGENTS.md"
    if ag.exists():
        n = len(read(ag).splitlines())
        if n > 250:
            rep.add("MINOR", "AGENTS-LONG", "AGENTS.md", f"Dài {n} dòng (> 250): agent dễ bỏ sót", "chuyển phần sâu sang docs/ hoặc skill, giữ AGENTS.md như bộ định tuyến")

    # ---------- mẫu (pattern) ----------
    for pt in cat.get("patterns", []):
        if TIER_RANK[pt["tier"]] > TIER_RANK[tier]:
            continue
        w = pt.get("weight", 1)
        total_w += w
        files = []
        for g in pt["glob"].split("|"):
            files += glob.glob(str(root / g))
        files = sorted(set(files))
        need = pt.get("min_count_L", pt["min_count"]) if tier == "L" else pt["min_count"]
        if len(files) < need:
            sev = "BLOCKER" if pt["id"] == "specs" else "MAJOR"
            rep.add(sev, "PATTERN-MISSING", pt["glob"], f"Cần ≥ {need} ({pt['purpose']}), hiện có {len(files)}", "viết theo references/milestone-spec-guide.md / skills-authoring.md / thêm CI")
            earned += w * (len(files) / need if need else 0) * 0.5
            continue
        ok = 1.0
        for fpath in files:
            rel = os.path.relpath(fpath, root).replace("\\", "/")
            if pt["id"] in ("specs",):
                text = read(Path(fpath))
                n_ph = len(PLACEHOLDER.findall(text))
                if n_ph:
                    ok = 0.5
                    rep.add("MAJOR", "DOC-PLACEHOLDER", rel, f"Còn {n_ph} placeholder", "điền nội dung")
                for s in pt.get("each_sections", []):
                    if not any(re.search(x, text) for x in s["any"]):
                        ok = 0.5
                        rep.add("MAJOR" if s["name"] in ("Nghiệm thu", "Kế hoạch/prompt") else "MINOR", "SPEC-SECTION", rel, f"Spec thiếu phần: {s['name']}", "thêm theo milestone-spec-guide.md §2")
        earned += w * ok

    if len(specs) >= 2 and tier != "L" and not (root / "docs/AMENDMENTS.md").exists():
        rep.add("MAJOR", "DOC-MISSING", "docs/AMENDMENTS.md", "Có ≥ 2 spec nhưng thiếu sổ đối chiếu chéo", "tạo AMENDMENTS.md (template)")

    # ---------- PRD: ID, NFR, truy vết ----------
    prd = root / "docs/PRD.md"
    prd_ids = []
    if prd.exists():
        t = read(prd)
        pre = "|".join(prefixes)
        id_pat = re.compile(rf"\b(?:{pre})-[A-Za-z0-9]+(?:\.\d+)?\b")
        defs = re.findall(rf"^\|\s*((?:{pre})-[A-Za-z0-9]+(?:\.\d+)?)\s*\|", t, flags=re.M)
        prd_ids = sorted(set(defs) or set(id_pat.findall(t)))
        dups = sorted({x for x in defs if defs.count(x) > 1})
        if dups:
            rep.add("MAJOR", "PRD-DUP-ID", "docs/PRD.md", f"ID định nghĩa trùng: {', '.join(dups[:10])}", "đánh lại ID duy nhất")
        if not prd_ids:
            rep.add("MAJOR", "PRD-NO-ID", "docs/PRD.md", "Chưa thấy yêu cầu có ID (FR-…)", "gắn ID cho từng yêu cầu để truy vết")
        nfr_lines = [l for l in t.splitlines() if re.search(r"\bNFR-", l) and l.strip().startswith("|")]
        weak = [l for l in nfr_lines if not re.search(r"\d", l.split("|", 2)[-1] if "|" in l else l)]
        if nfr_lines and len(weak) > 0:
            rep.add("MINOR", "PRD-NFR-UNMEASURED", "docs/PRD.md", f"{len(weak)}/{len(nfr_lines)} NFR không có con số", "viết NFR đo được (ngưỡng/ đơn vị)")
        if re.search(r"\b(TBD|TODO|FIXME)\b", t):
            rep.add("MINOR", "PRD-TBD", "docs/PRD.md", "Còn TBD/TODO trong PRD", "chuyển thành câu hỏi mở có mặc định")

    trace = None
    if prd_ids and specs:
        corpus = "\n".join(read(Path(s)) for s in specs)
        covered = set()
        # mở rộng khoảng ID: "FR-201 … FR-206", "FR-201…206", "FR-201–206", "FR-201 .. 206"
        for m in re.finditer(rf"\b({pre})-(\d+)\s*(?:…|\.\.\.?|–|—|-|đến|to)\s*(?:(?:{pre})-)?(\d+)\b", corpus):
            lo, hi = int(m.group(2)), int(m.group(3))
            if lo <= hi <= lo + 200:
                covered.update(f"{m.group(1)}-{n}" for n in range(lo, hi + 1))
        orphan = [i for i in prd_ids if i not in covered and not re.search(rf"(?<![A-Za-z0-9-]){re.escape(i)}(?![A-Za-z0-9])", corpus)]
        cov = 100.0 * (len(prd_ids) - len(orphan)) / len(prd_ids)
        trace = {"prd_ids": len(prd_ids), "orphans": orphan, "coverage_pct": round(cov, 1)}
        if orphan:
            rep.add("MAJOR" if cov < 70 else "MINOR", "TRACE-ORPHAN-FR", "docs/PRD.md", f"{len(orphan)}/{len(prd_ids)} yêu cầu chưa được spec nào nhắc ({', '.join(orphan[:12])}{'…' if len(orphan) > 12 else ''})", "gắn yêu cầu vào milestone spec hoặc đưa vào 'ngoài phạm vi'")
    # prompt trong spec vs PROMPTS.md
    prompts = root / "docs/PROMPTS.md"
    if specs and prompts.exists():
        spec_p = set(re.findall(r"\bP\d+(?:\.\d+)+\b", "\n".join(read(Path(s)) for s in specs)))
        pr_text = read(prompts)
        missing_p = sorted(x for x in spec_p if not re.search(rf"\b{re.escape(x)}\b", pr_text))
        if missing_p:
            rep.add("MINOR", "TRACE-PROMPT", "docs/PROMPTS.md", f"{len(missing_p)} prompt có trong spec nhưng không có trong PROMPTS.md ({', '.join(missing_p[:10])})", "đồng bộ bảng prompt")

    # ---------- tham chiếu hỏng ----------
    ref_pat = re.compile(r"`((?:docs|scripts|\.github)/[A-Za-z0-9_\-./]+\.[A-Za-z0-9]+)`")
    broken = {}
    for mdp in root.rglob("*.md"):
        rel = mdp.relative_to(root).as_posix()
        if ignored(rel):
            continue
        for m in ref_pat.finditer(read(mdp)):
            r = m.group(1)
            if (root / r).exists() or any(g.search(r) for g in generated_ok):
                continue
            broken.setdefault(r, set()).add(rel)
    if broken:
        items = sorted(broken.items())
        for r, srcs in items[:30]:
            rep.add("MAJOR", "REF-BROKEN", sorted(srcs)[0], f"Tham chiếu tới file không tồn tại: {r} (từ {len(srcs)} file)", "tạo file hoặc sửa tham chiếu")
        if len(items) > 30:
            rep.add("MINOR", "REF-BROKEN-MORE", "-", f"… và {len(items) - 30} tham chiếu hỏng khác", "")
    # skills README ↔ file thật
    sk_readme = root / "docs/skills/README.md"
    if sk_readme.exists():
        listed = set(re.findall(r"SKILL-[A-Za-z0-9_\-]+\.md", read(sk_readme)))
        real = {Path(x).name for x in glob.glob(str(root / "docs/skills/SKILL-*.md"))}
        for x in sorted(listed - real - {"SKILL-TEMPLATE.md"}):
            rep.add("MAJOR", "SKILL-MISSING", "docs/skills/README.md", f"Mục lục nhắc {x} nhưng file không tồn tại", "viết skill hoặc bỏ khỏi mục lục")
        for x in sorted(real - listed - {"SKILL-TEMPLATE.md"}):
            rep.add("MINOR", "SKILL-UNLISTED", f"docs/skills/{x}", "Skill chưa có trong mục lục/ bảng prompt→skill", "thêm vào docs/skills/README.md")

    # ---------- phantom completion ----------
    for rel in ("docs/ROADMAP.md", "docs/STATE.md"):
        p = root / rel
        if not p.exists():
            continue
        for line in read(p).splitlines():
            if not line.lstrip().startswith("|"):
                continue
            m = re.search(r"\b(M\d+(?:\.\d+)?)\b", line)
            if m and DONE_MARK.search(line) and not re.search(r"chưa|not|☐", line, re.I):
                ms = m.group(1)
                cands = [root / f"docs/acceptance/{ms}.md", root / f"docs/acceptance/{ms.split('.')[0]}.md"]
                cands += list((root / "docs/acceptance").glob(f"{ms}/*")) if (root / "docs/acceptance").is_dir() else []
                if not any(c.exists() for c in cands):
                    rep.add("MAJOR", "PHANTOM-DONE", rel, f"{ms} đánh dấu xong nhưng thiếu docs/acceptance/{ms}.md", "nộp gói bằng chứng nghiệm thu (prompt G) hoặc bỏ dấu xong")

    # ---------- trạng thái sống ----------
    st = root / "docs/STATE.md"
    if st.exists() and re.search(r"YYYY-MM-DD", read(st)):
        rep.add("MINOR", "STATE-STALE", "docs/STATE.md", "Ngày cập nhật còn là YYYY-MM-DD", "cập nhật cuối mỗi phiên")

    # ---------- vệ sinh repo ----------
    gi, ga = root / ".gitignore", root / ".gitattributes"
    if gi.exists() and not re.search(r"(^|\n)\.env", read(gi)):
        rep.add("MAJOR", "HYGIENE", ".gitignore", "Chưa chặn .env*", "thêm .env* vào .gitignore")
    if ga.exists() and "eol=lf" not in read(ga):
        rep.add("MINOR", "HYGIENE", ".gitattributes", "Chưa ép eol=lf", "thêm: * text=auto eol=lf")
    for ptr in ("CLAUDE.md", ".github/copilot-instructions.md", ".cursor/rules/agents.mdc"):
        p = root / ptr
        if p.exists() and len(read(p).splitlines()) > 30 and "AGENTS.md" not in read(p):
            rep.add("MINOR", "POINTER-DUP", ptr, "File công cụ dài và không trỏ AGENTS.md (nhân đôi nội dung)", "để file chỉ trỏ tới AGENTS.md")
    # bí mật
    hits = 0
    for p in list(root.glob("*.md")) + list((root / "docs").rglob("*.md")) + list(root.glob("*.json")) + list(root.glob("*.env*")):
        rel = p.relative_to(root).as_posix()
        if ignored(rel) or not p.is_file():
            continue
        t = read(p)
        for rx, label in SECRET_PATTERNS:
            if rx.search(t):
                hits += 1
                rep.add("BLOCKER", "SECRET", rel, f"Nghi có {label}", "xóa khỏi repo, đổi bí mật, dùng biến môi trường")
                break
    # ---------- tổng hợp ----------
    score = round(100.0 * earned / total_w) if total_w else 0
    blockers, majors, minors = rep.count("BLOCKER"), rep.count("MAJOR"), rep.count("MINOR")
    passed = blockers == 0 and (majors == 0 or not a.strict) and score >= 85
    order = {"BLOCKER": 0, "MAJOR": 1, "MINOR": 2, "INFO": 3}
    rep.f.sort(key=lambda x: (order[x["sev"]], x["code"], x["path"]))
    result = {"repo": str(root), "tier": tier, "score": score, "blockers": blockers, "majors": majors, "minors": minors,
              "passed": passed, "traceability": trace, "findings": rep.f}
    if a.json:
        out = json.dumps(result, ensure_ascii=False, indent=1)
    else:
        L = [f"# Báo cáo audit kit — {root.name}", "",
             f"- Tier: **{tier}** · Điểm: **{score}/100** · BLOCKER {blockers} · MAJOR {majors} · MINOR {minors}",
             f"- Kết luận: **{'ĐẠT' if passed else 'CHƯA ĐẠT'}** (cần 0 BLOCKER và ≥ 85 điểm{', 0 MAJOR (strict)' if a.strict else ''})"]
        if trace:
            L.append(f"- Truy vết PRD→spec: {trace['coverage_pct']}% ({trace['prd_ids'] - len(trace['orphans'])}/{trace['prd_ids']} yêu cầu được spec nhắc)")
        L += ["", "## Phát hiện", "", "| Mức | Mã | Vị trí | Vấn đề | Cách sửa |", "|---|---|---|---|---|"]
        for x in rep.f[:200]:
            L.append(f"| {x['sev']} | {x['code']} | `{x['path']}` | {x['msg']} | {x['fix']} |")
        todo = [x for x in rep.f if x["sev"] in ("BLOCKER", "MAJOR")][:10]
        if todo:
            L += ["", "## Việc cần làm trước (theo thứ tự)", ""]
            for i, x in enumerate(todo, 1):
                L.append(f"{i}. [{x['sev']}] `{x['path']}` — {x['msg']}. {x['fix']}")
        out = "\n".join(L) + "\n"
    if a.out:
        Path(a.out).write_text(out, encoding="utf-8")
    sys.stdout.write(out if not a.out else f"Đã ghi {a.out}: tier {tier}, {score}/100, BLOCKER {blockers}, MAJOR {majors}, MINOR {minors}\n")
    return 0 if (blockers == 0 and (not a.strict or majors == 0)) else 1


if __name__ == "__main__":
    sys.exit(main())
