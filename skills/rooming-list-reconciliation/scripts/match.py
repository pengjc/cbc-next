#!/usr/bin/env python3
"""Suggest registration links from a private database-read scan; never change records."""
import csv, json, re, sys, unicodedata
from pathlib import Path

if len(sys.argv) != 4:
    sys.exit('Usage: python3 match.py ROOMING.csv REGISTRATIONS.jsonl REVIEW.csv')

def norm(value):
    value = unicodedata.normalize('NFKD', str(value or '')).casefold()
    return ' '.join(re.findall(r'[^\W_]+', ''.join(c for c in value if not unicodedata.combining(c))))

def confirmation(value):
    return re.sub(r'[^a-z0-9]', '', str(value or '').lower())

records = []
with open(sys.argv[2], encoding='utf-8') as source:
    for line in source:
        if not line.strip():
            continue
        record = json.loads(line)
        if str(record.get('pk', '')).startswith('FAMILY#') and record.get('sk') == 'YEAR#2027' and record.get('status') != 'cancelled':
            records.append(record)

if not records:
    sys.exit('No active 2027 registrations in scan; refusing to match empty or invalid data.')

with open(sys.argv[1], newline='', encoding='utf-8-sig') as source:
    rows = list(csv.DictReader(source))
required = {'row', 'page', 'confirmation_number', 'first_name', 'last_name', 'check_in', 'check_out'}
if not rows or not required.issubset(rows[0]):
    sys.exit('Rooming list is empty or missing required columns.')
results = []
for row in rows:
    number = confirmation(row['confirmation_number'])
    name = norm(row['first_name'] + ' ' + row['last_name'])
    candidates = []
    for record in records:
        rooms = record.get('rooms') or {}
        rooms = rooms.values() if isinstance(rooms, dict) else rooms
        rooms = [r for r in rooms if isinstance(r, dict)]
        number_rooms = [r for r in rooms if number and confirmation(r.get('number')) == number]
        matching_names = [r for r in rooms if name and norm(r.get('guest')) == name]
        contact_match = bool(name and norm((record.get('household') or {}).get('name')) == name)
        if not (number_rooms or matching_names or contact_match):
            continue
        basis = 'confirmation' if number_rooms else ('booking name' if matching_names else 'contact name')
        evidence_rooms = number_rooms or matching_names
        dates = ['match' if r.get('arrival') == row['check_in'] and r.get('departure') == row['check_out'] else 'different or missing' for r in evidence_rooms]
        household = record.get('household') or {}
        candidates.append({'registration_id': record['pk'], 'email': record.get('email', ''), 'contact': household.get('name', ''), 'locality': household.get('other') if household.get('locality') == 'Other' else household.get('locality', ''), 'status': record.get('status', ''), 'basis': basis, 'dates': dates})
    candidates.sort(key=lambda c: (c['basis'] != 'confirmation', c['basis'] != 'booking name', c['registration_id']))
    exact = [c for c in candidates if c['basis'] == 'confirmation']
    suggestion = exact[0]['registration_id'] if len(exact) == 1 else ''
    status = 'unique confirmation' if suggestion else ('ambiguous confirmation' if exact else ('name candidates' if candidates else 'unmatched'))
    results.append({**row, 'match_status': status, 'suggested_registration_id': suggestion, 'candidates_json': json.dumps(candidates, ensure_ascii=False), 'reviewed_registration_id': '', 'review_notes': ''})
with Path(sys.argv[3]).open('x', newline='', encoding='utf-8') as output:
    writer = csv.DictWriter(output, fieldnames=list(results[0]))
    writer.writeheader()
    writer.writerows(results)
from collections import Counter
print(f'Compared {len(rows)} hotel rows with {len(records)} active registrations: {dict(Counter(r["match_status"] for r in results))}')
