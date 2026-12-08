"""Fetch the daily US Treasury par yield curve (free, official, public domain) and write data/rates.json.
Source: https://home.treasury.gov/resource-center/data-chart-center/interest-rates (daily_treasury_yield_curve XML feed).
On any failure the previous data/rates.json is kept (the site keeps showing the last valid snapshot)."""
import json, re, sys, urllib.request, datetime
from pathlib import Path

BASE = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=%s'
FIELDS = {'y2': 'BC_2YEAR', 'y5': 'BC_5YEAR', 'y10': 'BC_10YEAR', 'y30': 'BC_30YEAR'}

def month_rows(ym):
    req = urllib.request.Request(BASE % ym, headers={'User-Agent': 'business-deal-analyzer-data-refresh'})
    with urllib.request.urlopen(req, timeout=40) as r:
        xml = r.read().decode('utf-8', 'replace')
    rows = []
    for entry in re.findall(r'<m:properties>(.*?)</m:properties>', xml, re.S):
        d = re.search(r'<d:NEW_DATE[^>]*>(\d{4}-\d{2}-\d{2})', entry)
        if not d: continue
        row = {'date': d.group(1)}
        for k, f in FIELDS.items():
            m = re.search(r'<d:%s[^>]*>([0-9.]+)<' % f, entry)
            if m: row[k] = float(m.group(1))
        if 'y10' in row: rows.append(row)
    return rows

def main():
    today = datetime.date.today()
    rows = []
    for back in (0, 1):
        y, m = today.year, today.month - back
        if m < 1: y, m = y - 1, 12 + m
        try: rows += month_rows('%04d%02d' % (y, m))
        except Exception as e: print('warn: month %04d%02d failed: %s' % (y, m, e), file=sys.stderr)
    rows = sorted({r['date']: r for r in rows}.values(), key=lambda r: r['date'])
    if not rows:
        print('No Treasury rows fetched; keeping previous snapshot.', file=sys.stderr); sys.exit(0)
    latest = rows[-1]; prev = rows[-2] if len(rows) > 1 else None
    out = {
        'date': latest['date'], 'rate': latest['y10'], 'y2': latest.get('y2'), 'y5': latest.get('y5'), 'y30': latest.get('y30'),
        'prev_date': prev['date'] if prev else None, 'prev_rate': prev['y10'] if prev else None,
        'change_bps': round((latest['y10'] - prev['y10']) * 100) if prev else None,
        'history': [{'date': r['date'], 'y10': r['y10']} for r in rows[-30:]],
        'source': 'US Department of the Treasury, Daily Treasury Par Yield Curve Rates',
        'source_url': 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve'
    }
    Path('data').mkdir(exist_ok=True)
    Path('data/rates.json').write_text(json.dumps(out, indent=1) + '\n')
    print('ok', out['date'], out['rate'], 'change_bps', out['change_bps'])

main()
