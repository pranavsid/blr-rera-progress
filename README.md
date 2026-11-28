# Bengaluru RERA progress

Mobile-first view of Bengaluru Urban projects by Prestige, Brigade, Sobha, Godrej, Sumadhura, Mahindra and Total Environment, built from Karnataka RERA public filings (https://rera.karnataka.gov.in).

Live app: GitHub Pages (see repo settings). Source: `docs/`.

## Weekly refresh

`.github/workflows/refresh.yml` runs every Monday at 08:00 IST and can be started by hand from the Actions tab. It:
1. Lists Bengaluru Urban projects (`scripts/discover.py`).
2. Fetches each project's detail page (`scripts/fetch_builders.py --force`).
3. Rebuilds `docs/data.js` (`scripts/build_data.py`).
4. Commits and pushes only if the data changed, and only if at least 250 projects came back.

## Run locally

```
python3 scripts/discover.py
python3 scripts/fetch_builders.py --force
python3 scripts/build_data.py
open docs/index.html
```

Scripts use the Python standard library only. Figures are as filed by promoters on the RERA portal and are not independently verified.
