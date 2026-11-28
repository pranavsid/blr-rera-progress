"""Build the app data: SQLite database + docs/data.js (loaded by the static app).

Input:  data/projects_all.json (from fetch_builders.py)
Output: data/rera.sqlite (rebuilt), docs/data.js (window.RERA_DATA)
"""
import datetime as dt, json, os, sqlite3

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "data/projects_all.json")
DB = os.path.join(BASE, "data/rera.sqlite")
OUT = os.path.join(BASE, "docs/data.js")
BUILDERS = ["Prestige", "Brigade", "Sobha", "Godrej", "Sumadhura", "Mahindra", "Total Environment"]


def qkey(label):
    # "Q2 2026-27" -> (2026, 2); Q1 of FY 2026-27 comes before Q2
    return (int(label.split()[1][:4]), int(label[1]))


def pdate(s):
    if not s:
        return None
    for fmt in ("%d-%m-%Y", "%d/%m/%Y"):
        try:
            return dt.datetime.strptime(s.strip(), fmt).date()
        except ValueError:
            pass
    return None


def write_db(records):
    if os.path.exists(DB):
        os.remove(DB)
    con = sqlite3.connect(DB)
    con.executescript("""
    CREATE TABLE projects(internal_id TEXT PRIMARY KEY, builder TEXT, builder_match TEXT, reg_no TEXT, ack_no TEXT,
      name TEXT, promoter TEXT, district TEXT, taluk TEXT, status TEXT, start_date TEXT, completion_date TEXT,
      total_units INT, total_land_sqm REAL, total_project_cost_inr REAL, lat REAL, lon REAL, towers INT,
      data_level TEXT, quarters_filed INT);
    CREATE TABLE quarterly_updates(internal_id TEXT, quarter TEXT, submitted TEXT, project_pct REAL,
      advance_inr INT, withdrawn_inr INT, PRIMARY KEY(internal_id, quarter));
    CREATE TABLE tower_progress(internal_id TEXT, quarter TEXT, tower TEXT, pct REAL, PRIMARY KEY(internal_id, quarter, tower));
    CREATE TABLE floor_progress(internal_id TEXT, quarter TEXT, tower TEXT, floor INT, pct REAL, PRIMARY KEY(internal_id, quarter, tower, floor));
    CREATE TABLE unit_sales(internal_id TEXT, quarter TEXT, tower TEXT, unit_type TEXT, total INT, booked INT, available INT,
      PRIMARY KEY(internal_id, quarter, tower, unit_type));
    """)
    for rec in records:
        p = rec["project"]
        con.execute("INSERT INTO projects VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
            p["internal_id"], p["builder"], p["builder_match"], p.get("reg_no"), p.get("ack_no"), p.get("name"),
            p.get("promoter"), p.get("district"), p.get("taluk"), p.get("status") or p.get("list_status"),
            p.get("start_date"), p.get("completion_date"), p.get("total_units"), p.get("total_land_sqm"),
            p.get("total_project_cost_inr"), p.get("lat"), p.get("lon"), p.get("towers"), p["data_level"],
            p["quarters_filed"]))
        for q in rec["quarters"]:
            con.execute("INSERT INTO quarterly_updates VALUES (?,?,?,?,?,?)", (
                p["internal_id"], q["quarter"], q["submitted"], q["project_pct"], q["advance_inr"], q["withdrawn_inr"]))
            for t in q["towers"]:
                con.execute("INSERT INTO tower_progress VALUES (?,?,?,?)", (p["internal_id"], q["quarter"], t["name"], t["pct"]))
                for f, v in t["floors"].items():
                    con.execute("INSERT INTO floor_progress VALUES (?,?,?,?,?)", (p["internal_id"], q["quarter"], t["name"], int(f), v))
                for u in t["units"]:
                    con.execute("INSERT INTO unit_sales VALUES (?,?,?,?,?,?,?)", (
                        p["internal_id"], q["quarter"], t["name"], u["type"], u["total"], u["booked"], u["available"]))
    con.commit()
    return con


def project_view(rec, today):
    p = rec["project"]
    qs = sorted(rec["quarters"], key=lambda q: qkey(q["quarter"]))
    out = {
        "id": p["internal_id"], "builder": p["builder"], "name": p.get("name"), "promoter": p.get("promoter"),
        "district": p.get("district"), "taluk": p.get("taluk"), "reg_no": p.get("reg_no"), "status": p.get("status") or p.get("list_status"),
        "start": p.get("start_date"), "completion": p.get("completion_date"), "units": p.get("total_units"),
        "towers": p.get("towers"), "cost_inr": p.get("total_project_cost_inr"), "land_sqm": p.get("total_land_sqm"),
        "lat": p.get("lat"), "lon": p.get("lon"), "data_level": p["data_level"], "quarters": [], "insights": [],
        "flags": [], "latest": None,
    }
    if p.get("builder_match") == "project_name":
        out["flags"].append("Tagged by project name; promoter is a different entity.")
    if not qs:
        out["flags"].append("No quarterly progress filings found in the portal record.")
    for q in qs:
        booked = sum(u["booked"] for t in q["towers"] for u in t["units"] if u["type"] == "Total")
        total = sum(u["total"] for t in q["towers"] for u in t["units"] if u["type"] == "Total")
        avail = sum(u["available"] for t in q["towers"] for u in t["units"] if u["type"] == "Total")
        towers = [{"name": t["name"], "pct": (min(t["pct"], 100.0) if t["pct"] is not None else None), "floors": t["floors"],
                   "units_total": sum(u["total"] for u in t["units"] if u["type"] == "Total"),
                   "units_booked": sum(u["booked"] for u in t["units"] if u["type"] == "Total")} for t in q["towers"]]
        out["quarters"].append({
            "q": q["quarter"], "submitted": q["submitted"], "pct": q["project_pct"],
            "collected": q["advance_inr"], "withdrawn": q["withdrawn_inr"],
            "booked": booked, "total": total, "available": avail, "towers": towers,
        })
    if not out["quarters"]:
        return out
    # A filing with no units, or more bookings than units, cannot drive sold %. Fall back to the last usable one.
    usable = [q for q in out["quarters"] if q["total"] > 0 and 0 <= q["booked"] <= q["total"]]
    last = out["quarters"][-1]
    ul = usable[-1] if usable else last
    prev = usable[-2] if len(usable) > 1 else None
    if usable and ul is not last:
        out["flags"].append("The latest filing (%s) reported no usable unit data, so sold %% uses the filing of %s." % (last["submitted"], ul["submitted"]))
    if last["pct"] is not None and last["pct"] >= 100 and not usable:
        out["flags"].append("Filing reports 100% built but no unit data. Verify on the portal.")
    out["data_level"] = "full"
    latest = {"pct": min(last["pct"], 100.0) if last["pct"] is not None else None,
              "sold_pct": round(ul["booked"] / ul["total"] * 100, 1) if (ul["total"] and ul["booked"] <= ul["total"]) else None,
              "booked": ul["booked"], "total": ul["total"], "available": ul["available"], "as_of": last["submitted"]}
    # schedule check: share of the project window elapsed at the filing date vs reported progress
    s, e, asof = pdate(out["start"]), pdate(out["completion"]), pdate(last["submitted"])
    if s and e and asof and e > s and last["pct"] is not None:
        elapsed = round((asof - s).days / (e - s).days * 100, 1)
        latest["time_elapsed_pct"] = min(elapsed, 100.0)
        latest["schedule_gap_pts"] = round(min(elapsed, 100.0) - latest["pct"], 1)
        if elapsed > 100 and latest["pct"] < 100:
            latest["overdue"] = True
    if last["collected"]:
        latest["withdrawn_to_collected_pct"] = round(last["withdrawn"] / last["collected"] * 100, 1)
    if out["cost_inr"] and last["collected"]:
        latest["collected_to_cost_pct"] = round(last["collected"] / out["cost_inr"] * 100, 1)
    if out["units"] and ul["total"] and abs(out["units"] - ul["total"]) / out["units"] > 0.1:
        out["flags"].append("Filing covers %s of %s registered units; sold %% applies to the filed units only." % (format(ul["total"], ","), format(out["units"], ",")))
    out["latest"] = latest

    ins = []
    if latest["sold_pct"] is not None:
        ins.append({"tone": "good" if latest["sold_pct"] >= 80 else "info",
                    "text": f"{latest['sold_pct']}% sold; {latest['available']} of {latest['total']} units left."})
    if latest["pct"] is not None and latest["pct"] >= 100:
        pass
    elif latest.get("overdue"):
        ins.append({"tone": "warn", "text": f"Past the registered completion date ({out['completion']}) with {latest['pct']}% built."})
    elif "schedule_gap_pts" in latest:
        g = latest["schedule_gap_pts"]
        if g >= 5:
            ins.append({"tone": "warn", "text": f"Construction is about {g} points behind the time elapsed ({latest['time_elapsed_pct']}% of the window used, {last['pct']}% built)."})
        elif g <= -5:
            ins.append({"tone": "good", "text": f"Construction is about {abs(g)} points ahead of the time elapsed."})
        else:
            ins.append({"tone": "good", "text": f"Construction is in line with the time elapsed ({last['pct']}% built, {latest['time_elapsed_pct']}% of window used)."})
    if prev and prev["pct"] is not None and last["pct"] is not None and last["pct"] < prev["pct"]:
        ins.append({"tone": "warn", "text": f"Reported completion fell from {prev['pct']}% to {last['pct']}% last filing. Verify on the portal."})
    if prev and ul["booked"] == prev["booked"]:
        ins.append({"tone": "info", "text": "No new bookings since the previous filing."})
    elif prev:
        ins.append({"tone": "info", "text": f"{ul['booked'] - prev['booked']} units booked since the previous filing."})
    wc = latest.get("withdrawn_to_collected_pct")
    if wc is not None and 100 < wc <= 200:
        ins.append({"tone": "warn", "text": f"Withdrawals ({wc}% of collections) exceed collections. Check the RERA account split."})
    elif wc is not None and wc > 200:
        ins.append({"tone": "info", "text": "Filed collections and withdrawals do not reconcile (withdrawals are over twice collections). Treat the money figures with caution."})
    if last["towers"]:
        pcts = [t["pct"] for t in last["towers"] if t["pct"] is not None]
        if pcts and max(pcts) - min(pcts) >= 40:
            hi = max(last["towers"], key=lambda t: t["pct"] or 0)
            lo = min(last["towers"], key=lambda t: (t["pct"] if t["pct"] is not None else 999))
            ins.append({"tone": "info", "text": f"Towers vary widely: {hi['name']} at {hi['pct']}%, {lo['name']} at {lo['pct']}%."})
    out["insights"] = ins
    return out


def builder_summary(projects):
    res = []
    for b in BUILDERS:
        ps = [p for p in projects if p["builder"] == b]
        full = [p for p in ps if p["latest"]]
        units = sum(p["latest"]["total"] for p in full)
        booked = sum(p["latest"]["booked"] for p in full)
        wcomp = sum(p["latest"]["pct"] * p["latest"]["total"] for p in full if p["latest"]["pct"] is not None)
        wunits = sum(p["latest"]["total"] for p in full if p["latest"]["pct"] is not None)
        res.append({
            "builder": b, "projects": len(ps), "with_quarterly": len(full),
            "units": units, "booked": booked,
            "sold_pct": round(booked / units * 100, 1) if units else None,
            "built_pct": round(wcomp / wunits, 1) if wunits else None,
            "behind": sum(1 for p in full if p["latest"].get("schedule_gap_pts", 0) >= 5),
            "limited": len(ps) - len(full),
        })
    return res


def main():
    records = json.load(open(SRC))
    records = [r for r in records if "project" in r]
    today = dt.date.today()
    con = write_db(records)
    projects = [project_view(r, today) for r in records]
    projects.sort(key=lambda p: (BUILDERS.index(p["builder"]), -(p["latest"]["total"] if p["latest"] else 0), p["name"] or ""))
    data = {"generated": dt.datetime.now().isoformat(timespec="minutes"), "source": "https://rera.karnataka.gov.in/viewAllProjects",
            "builders": builder_summary(projects), "projects": projects}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("window.RERA_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n")
    print("projects", len(projects), "db rows projects", con.execute("select count(*) from projects").fetchone()[0],
          "quarters", con.execute("select count(*) from quarterly_updates").fetchone()[0])
    for b in data["builders"]:
        print(b)


if __name__ == "__main__":
    main()
