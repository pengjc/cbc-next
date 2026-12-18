#!/usr/bin/env python3
"""Extract HotelKey's group rooming table while preserving source row order."""
import csv, datetime, re, subprocess, sys
from pathlib import Path

if len(sys.argv) != 3:
    sys.exit('Usage: python3 parse.py HOTEL.pdf OUTPUT.csv')
text = subprocess.run(['pdftotext', '-layout', sys.argv[1], '-'], check=True, capture_output=True, text=True).stdout
rows = []
for page, content in enumerate(text.split('\f'), 1):
    for line in content.splitlines():
        if not re.match(r'^\s*\d', line):
            continue
        columns = re.split(r'\s{2,}', line.strip())
        if len(columns) != 5 or not re.fullmatch(r'\d+', columns[0]):
            raise SystemExit(f'Unrecognized table row on page {page}: {line}')
        number, first, last, arrival, departure = columns
        try:
            if datetime.date.fromisoformat(arrival) >= datetime.date.fromisoformat(departure):
                raise ValueError('checkout must follow check-in')
        except ValueError as error:
            raise SystemExit(f'Invalid dates on page {page}: {error}') from error
        rows.append([len(rows) + 1, page, number, first, last, arrival, departure])
if not rows:
    sys.exit('No rooming rows found; check the PDF format and text extraction.')
with Path(sys.argv[2]).open('w', newline='', encoding='utf-8') as output:
    writer = csv.writer(output)
    writer.writerow(['row', 'page', 'confirmation_number', 'first_name', 'last_name', 'check_in', 'check_out'])
    writer.writerows(rows)
print(f'Parsed {len(rows)} rows across {max(row[1] for row in rows)} pages.')
