"""Refresh the Bengaluru Urban project list from Karnataka RERA.

Output: data/discovery/bengaluru_urban_approved.json (list of {id, cells}).
One district search returns every row, so this is a single request pair.
"""
import html as htmllib
import json
import os
import re
import sys

import krera_fetch as k

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE_DIR, "data/discovery/bengaluru_urban_approved.json")
DISTRICT = "Bengaluru Urban"


def parse_rows(page):
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, flags=re.S):
        m = re.search(r'<a id="(\d+)"', tr)
        if not m:
            continue
        cells = [htmllib.unescape(re.sub(r"<[^>]+>", " ", td)) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.S)]
        cells = [re.sub(r"\s+", " ", c).strip() for c in cells]
        rows.append({"id": m.group(1), "cells": cells})
    return rows


def main(out=OUT):
    op = k._opener()
    op.open(k.urllib.request.Request(k.BASE + "/viewAllProjects", headers={"User-Agent": k.UA}), timeout=90).read()
    page = k._post(op, "/projectViewDetails",
                   {"project": "", "firm": "", "appNo": "", "regNo": "", "district": DISTRICT},
                   k.BASE + "/viewAllProjects")
    rows = parse_rows(page)
    if len(rows) < 1000:
        raise SystemExit(f"Only {len(rows)} rows returned; refusing to overwrite the list")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False)
    print(f"discovered {len(rows)} rows -> {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else OUT)
