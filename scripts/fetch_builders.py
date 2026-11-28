"""Fetch K-RERA detail records for the tracked Bengaluru builders.

Input: data/discovery/bengaluru_urban_approved.json (list rows from district search).
Output: data/raw/<internal_id>.html.gz (raw snapshot), data/projects_all.json (parsed).
Re-runnable; already-fetched ids are skipped unless --force.
"""
import gzip, json, os, re, sys, time, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(__file__))
import krera_fetch as k

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILDERS = {
    "Prestige": r"prestige",
    "Brigade": r"brigade",
    "Sobha": r"sobha",
    "Godrej": r"godrej",
    "Sumadhura": r"sumadhura|samudhra|samudra",
    "Mahindra": r"mahindra",
    "Total Environment": r"total\s*environment",
}

def match_builder(cells):
    promoter = cells[4] if len(cells) > 4 else ""
    name = cells[5] if len(cells) > 5 else ""
    for b, pat in BUILDERS.items():
        if re.search(pat, promoter, re.I):
            return b, "promoter"
    for b, pat in BUILDERS.items():
        if re.search(pat, name, re.I):
            return b, "project_name"
    return None, None

def fetch_one(op, row, force=False):
    iid = row["id"]
    raw_path = os.path.join(BASE_DIR, "data/raw", f"{iid}.html.gz")
    if os.path.exists(raw_path) and not force:
        body = gzip.open(raw_path, "rt", encoding="utf-8", errors="ignore").read()
    else:
        # The portal sometimes returns a thinner page (missing quarterly filings) without any error,
        # mostly under concurrent requests. Never replace a cached page with a poorer one.
        def score(b):
            p, ln = k.parse_project(b)
            return (len(k.parse_quarters(ln)), 1 if p.get("total_units") else 0, len(b))
        prior = None
        if os.path.exists(raw_path):
            prior = gzip.open(raw_path, "rt", encoding="utf-8", errors="ignore").read()
        best = prior
        best_s = score(prior) if prior else (-1, -1, -1)
        for attempt in range(5):
            try:
                b = k._post(op, "/projectDetails", {"action": iid}, k.BASE + "/viewAllProjects")
                if "<title>View Project Details" in b and "</html>" in b:
                    sc = score(b)
                    if sc > best_s:
                        best, best_s = b, sc
                    if prior is None or sc[:2] >= score(prior)[:2]:
                        break
            except Exception:
                pass
            time.sleep(2 * (attempt + 1))
        body = best
        if body is None or "<title>View Project Details" not in body:
            return {"internal_id": iid, "error": "detail page not returned"}
        if body is not prior:
            with gzip.open(raw_path, "wt", encoding="utf-8") as f:
                f.write(body)
    proj, lines = k.parse_project(body)
    quarters = list(k.parse_quarters(lines).values())
    builder, via = match_builder(row["cells"])
    proj["internal_id"] = iid
    proj["builder"] = builder
    proj["builder_match"] = via
    proj["list_status"] = row["cells"][6] if len(row["cells"]) > 6 else None
    proj["list_taluk"] = row["cells"][8] if len(row["cells"]) > 8 else None
    proj["list_type"] = row["cells"][9] if len(row["cells"]) > 9 else None
    # The list row is the same portal's table, so prefer it for identity fields.
    c = row["cells"]
    if len(c) > 8:
        proj["promoter"] = c[4] or proj.get("promoter")
        proj["name"] = c[5] or proj.get("name")
        proj["district"] = c[7] or proj.get("district")
        proj["taluk"] = c[8] or proj.get("taluk")
    proj["data_level"] = "full" if (proj.get("total_units") and quarters) else ("detail" if proj.get("total_units") else "partial")
    proj["quarters_filed"] = len(quarters)
    return {"project": proj, "quarters": quarters}

def main(force=False, limit=None):
    os.makedirs(os.path.join(BASE_DIR, "data/raw"), exist_ok=True)
    rows = json.load(open(os.path.join(BASE_DIR, "data/discovery/bengaluru_urban_approved.json")))
    targets = []
    for r in rows:
        b, _ = match_builder(r["cells"])
        if b:
            targets.append(r)
    if limit:
        targets = targets[:limit]
    print("targets", len(targets), flush=True)
    op = k._opener()
    op.open(k.urllib.request.Request(k.BASE + "/viewAllProjects", headers={"User-Agent": k.UA}), timeout=90).read()
    results = []
    done = 0
    with cf.ThreadPoolExecutor(max_workers=3) as ex:
        futs = {ex.submit(fetch_one, op, r, force): r for r in targets}
        for fu in cf.as_completed(futs):
            try:
                results.append(fu.result())
            except Exception as e:
                results.append({"internal_id": futs[fu]["id"], "error": repr(e)})
            done += 1
            if done % 25 == 0:
                print("done", done, "/", len(targets), flush=True)
    out = os.path.join(BASE_DIR, "data/projects_all.json")
    json.dump(results, open(out, "w"), ensure_ascii=False, indent=1)
    errs = [r for r in results if "error" in r]
    print("saved", len(results), "errors", len(errs), flush=True)
    for e in errs[:10]:
        print("ERR", e, flush=True)

if __name__ == "__main__":
    force = "--force" in sys.argv
    limit = None
    for a in sys.argv[1:]:
        if a.startswith("--limit="):
            limit = int(a.split("=")[1])
    main(force=force, limit=limit)
