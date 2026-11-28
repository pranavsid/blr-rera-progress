"""Fetch one project's public record from Karnataka RERA (rera.karnataka.gov.in).

Flow (all public, no login):
  1. GET /viewAllProjects to start a session cookie.
  2. POST /projectViewDetails with regNo=<PRM number>; the result table holds an
     <a id="NNNN"> per project. That numeric id is the internal project id.
  3. POST /projectDetails with action=<id>; returns the full project record,
     including the Quarterly Updates tabs (one per filed quarter).
Uses urllib because curl hits a chunked-encoding error on this server.
"""
import html as htmllib
import http.cookiejar
import json
import re
import sys
import urllib.parse
import urllib.request

BASE = "https://rera.karnataka.gov.in"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36"


def _opener():
    jar = http.cookiejar.CookieJar()
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


def _post(op, path, fields, referer):
    data = urllib.parse.urlencode(fields).encode()
    req = urllib.request.Request(
        BASE + path, data=data,
        headers={"Referer": referer, "User-Agent": UA,
                 "Content-Type": "application/x-www-form-urlencoded"})
    with op.open(req, timeout=90) as r:
        return r.read().decode("utf-8", "ignore")


def find_internal_id(op, reg_no):
    page = _post(op, "/projectViewDetails",
                 {"project": "", "firm": "", "appNo": "", "regNo": reg_no, "district": "0"},
                 BASE + "/viewAllProjects")
    for row in re.findall(r"<tr>(.*?)</tr>", page, flags=re.S):
        if reg_no in row:
            m = re.search(r'<a id="(\d+)"', row)
            if m:
                return m.group(1)
    raise RuntimeError(f"No row with registration {reg_no} in search results")


def fetch_detail_html(reg_no):
    op = _opener()
    op.open(urllib.request.Request(BASE + "/viewAllProjects", headers={"User-Agent": UA}), timeout=90).read()
    internal = find_internal_id(op, reg_no)
    body = _post(op, "/projectDetails", {"action": internal}, BASE + "/viewAllProjects")
    if "<title>View Project Details" not in body:
        raise RuntimeError("Detail page not returned")
    return internal, body


def to_lines(raw_html):
    t = re.sub(r"<script.*?</script>|<style.*?</style>", "", raw_html, flags=re.S)
    t = re.sub(r"<br\s*/?>|</(tr|p|div|li|h\d|th|td)>", "\n", t, flags=re.I)
    t = re.sub(r"<[^>]+>", " ", t)
    t = htmllib.unescape(t)
    return [re.sub(r"\s+", " ", l).strip() for l in t.split("\n") if l.strip()]


def _num(s):
    s = s.replace(",", "").strip().rstrip("%")
    return float(s) if re.fullmatch(r"-?\d+(\.\d+)?", s) else None


def _field(lines, label, start=0):
    # Match "Label :" (with colon) so table headers such as "Proposed Completion Date" are skipped.
    for i in range(start, len(lines) - 1):
        if lines[i].strip() == label + " :":
            return lines[i + 1].strip()
    return None


def parse_project(body):
    s = body[body.find("<title>View Project Details"):]
    lines = to_lines(s)
    proj = {
        "reg_no": None, "ack_no": None, "name": None, "promoter": None,
        "district": _field(lines, "District"), "taluk": _field(lines, "Taluk"),
        "start_date": _field(lines, "Project Start Date"),
        "completion_date": _field(lines, "Proposed Completion Date"),
        "status": _field(lines, "Project Status"),
        "total_units": None, "total_land_sqm": None, "total_project_cost_inr": None,
        "lat": None, "lon": None, "towers": None,
    }
    for l in lines:
        for key, pat in [("reg_no", r"Registration Number : (\S+)"), ("ack_no", r"Acknowledgement Number : (\S+)")]:
            m = re.match(pat, l)
            if m and proj[key] is None:
                proj[key] = m.group(1)
        if l.startswith("Project Name :") and proj["name"] is None:
            proj["name"] = l.split(":", 1)[1].strip()
    i = next((k for k, l in enumerate(lines) if l.startswith("Promoter Name")), None)
    if i is not None:
        proj["promoter"] = lines[i + 1] if lines[i].endswith(":") else lines[i].split(":", 1)[1].strip()
    pick = lambda label: next((_num(lines[k + 1]) for k, l in enumerate(lines) if l.rstrip(" :") == label and k + 1 < len(lines)), None)
    proj["total_units"] = int(pick("Total Number of Inventories/Flats/Villas") or 0) or None
    proj["total_land_sqm"] = pick("Total Area Of Land (Sq Mtr) (A1+A2)")
    proj["total_project_cost_inr"] = pick("Total Project Cost (INR) (C1+C2)")
    proj["lat"] = pick("Latitude")
    proj["lon"] = pick("Longitude")
    proj["towers"] = int(pick("Number of Towers") or 0) or None
    return proj, lines


def parse_quarters(lines):
    """Return {quarter_label: {...}}; each quarter appears twice (heading + body), keep the one with data."""
    quarters = {}
    cur = None
    tower = None
    mode = None
    blocks = []
    for i, l in enumerate(lines):
        m = re.match(r"Quarter (Q\d) \( (\d{4}-\d{2}) \) Details \(Submitted on (\S+)\)", l)
        if m:
            key = f"{m.group(1)} {m.group(2)}"
            blocks.append((key, m.group(3), i))
    for n, (key, submitted, start) in enumerate(blocks):
        end = blocks[n + 1][2] if n + 1 < len(blocks) else len(lines)
        blk = lines[start:end]
        if key in quarters and quarters[key]["towers"]:
            continue
        q = {"quarter": key, "submitted": submitted, "project_pct": None,
             "advance_inr": None, "withdrawn_inr": None, "towers": []}
        tower = None
        mode = None
        j = 0
        while j < len(blk):
            l = blk[j]
            if l.startswith("Tower Details"):
                tower = {"name": l.replace("Tower Details - ", "").strip(), "pct": None,
                         "floors": {}, "units": [], "parkings": None}
                q["towers"].append(tower)
                mode = None
            elif "Percentage of completion of project" in l and q["project_pct"] is None:
                for x in blk[j + 1:j + 4]:
                    if x.endswith("%") and _num(x) is not None:
                        q["project_pct"] = _num(x)
                        break
            elif "Total advance amount collected" in l and j + 1 < len(blk) and re.fullmatch(r"[\d,]+", blk[j + 1]):
                q["advance_inr"] = int(blk[j + 1].replace(",", ""))
            elif "Amount withdrawn from the bank" in l and j + 1 < len(blk) and re.fullmatch(r"[\d,]+", blk[j + 1]):
                q["withdrawn_inr"] = int(blk[j + 1].replace(",", ""))
            elif tower is not None:
                fm = re.fullmatch(r"Floor (-?\d+)", l)
                if fm and j + 1 < len(blk) and blk[j + 1].endswith("%"):
                    tower["floors"][fm.group(1)] = _num(blk[j + 1])
                elif l == "Percentage of Completion :" and tower["pct"] is None:
                    for x in blk[j + 1:j + 4]:
                        if _num(x) is not None and x.endswith("%"):
                            tower["pct"] = _num(x)
                            break
                elif l == "Apartment type":
                    mode = "units"
                elif l.startswith("Total No of Parkings"):
                    mode = "parkings"
                elif mode == "units" and re.search(r"BHK|Total|STUDIO|Studio", l):
                    nums = []
                    k = j + 1
                    while k < len(blk) and len(nums) < 3 and re.fullmatch(r"\d+", blk[k]):
                        nums.append(int(blk[k]))
                        k += 1
                    if len(nums) == 3:
                        tower["units"].append({"type": l, "total": nums[0], "booked": nums[1], "available": nums[2]})
                        j = k
                        continue
                elif mode == "parkings" and tower["parkings"] is None and re.fullmatch(r"\d+", l):
                    nums = []
                    k = j
                    while k < len(blk) and len(nums) < 3 and re.fullmatch(r"\d+", blk[k]):
                        nums.append(int(blk[k]))
                        k += 1
                    if len(nums) == 3:
                        tower["parkings"] = {"total": nums[0], "booked": nums[1], "available": nums[2]}
                        mode = None
                        j = k
                        continue
            j += 1
        quarters[key] = q
    return quarters


def fetch(reg_no):
    internal, body = fetch_detail_html(reg_no)
    proj, lines = parse_project(body)
    proj["krera_internal_id"] = internal
    return {"project": proj, "quarters": list(parse_quarters(lines).values()), "raw_html": body}


if __name__ == "__main__":
    reg = sys.argv[1] if len(sys.argv) > 1 else "PRM/KA/RERA/1251/446/PR/270824/006981"
    res = fetch(reg)
    raw = res.pop("raw_html")
    print(json.dumps(res, indent=1, ensure_ascii=False)[:3000])
