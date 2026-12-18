#!/usr/bin/env python3
"""Summarize hotel room nights and identify registration numbers absent from the list."""
import collections
import csv
import datetime
import json
import re
import sys
import unicodedata

if len(sys.argv) != 4:
    sys.exit('Usage: python3 report.py ROOMING.csv REGISTRATIONS.jsonl MISSING.csv')

def confirmation(value):
    return re.sub(r'[^a-z0-9]', '', str(value or '').lower())

def name(value):
    value = unicodedata.normalize('NFKD', str(value or '')).casefold()
    return ' '.join(re.findall(r'[^\W_]+', ''.join(c for c in value if not unicodedata.combining(c))))

with open(sys.argv[1], newline='', encoding='utf-8-sig') as source:
    rows = list(csv.DictReader(source))
required = {'row', 'page', 'confirmation_number', 'first_name', 'last_name', 'check_in', 'check_out'}
if not rows or not required.issubset(rows[0]):
    sys.exit('Rooming list is empty or missing required columns.')
night_counts = collections.Counter()
unique_stays = {}
hotel_numbers = set()
by_name = collections.defaultdict(list)
for row in rows:
    number = confirmation(row['confirmation_number'])
    try:
        arrival = datetime.date.fromisoformat(row['check_in'])
        departure = datetime.date.fromisoformat(row['check_out'])
    except ValueError as error:
        raise SystemExit(f'Invalid dates on hotel row {row["row"]}: {error}') from error
    if not number or arrival >= departure:
        sys.exit(f'Invalid confirmation or date range on hotel row {row["row"]}.')
    hotel_numbers.add(number)
    unique_stays.setdefault((number, arrival, departure), (departure - arrival).days)
    day = arrival
    while day < departure:
        night_counts[day.isoformat()] += 1
        day += datetime.timedelta(days=1)
    by_name[name(row['first_name'] + ' ' + row['last_name'])].append(row)

records = []
with open(sys.argv[2], encoding='utf-8') as source:
    for line in source:
        if line.strip():
            record = json.loads(line)
            if str(record.get('pk', '')).startswith('FAMILY#') and record.get('sk') == 'YEAR#2027' and record.get('status') != 'cancelled':
                records.append(record)
if not records:
    sys.exit('No active 2027 registrations in scan; refusing to report from empty or invalid data.')

missing = []
for record in records:
    household = record.get('household') or {}
    rooms = record.get('rooms') or {}
    rooms = rooms.values() if isinstance(rooms, dict) else rooms
    for room in rooms:
        if not isinstance(room, dict):
            continue
        number = confirmation(room.get('number'))
        if not number or number in hotel_numbers:
            continue
        similar = {}
        for candidate_name in (name(room.get('guest')), name(household.get('name'))):
            for hotel in by_name.get(candidate_name, []) if candidate_name else []:
                similar[hotel['row']] = {'row': hotel['row'], 'confirmation_number': hotel['confirmation_number'], 'guest': hotel['first_name'] + ' ' + hotel['last_name'], 'check_in': hotel['check_in'], 'check_out': hotel['check_out']}
        missing.append({'registration_id': record['pk'], 'contact': household.get('name', ''), 'email': record.get('email', ''), 'status': record.get('status', ''), 'hotel_source': record.get('hotelSource', ''), 'guest': room.get('guest', ''), 'confirmation_number': room.get('number', ''), 'arrival': room.get('arrival', ''), 'departure': room.get('departure', ''), 'same_name_hotel_rows_json': json.dumps(list(similar.values()), ensure_ascii=False), 'review_notes': ''})
fields = ['registration_id', 'contact', 'email', 'status', 'hotel_source', 'guest', 'confirmation_number', 'arrival', 'departure', 'same_name_hotel_rows_json', 'review_notes']
# Exclusive creation protects prior manual review notes.
with open(sys.argv[3], 'x', newline='', encoding='utf-8') as output:
    writer = csv.DictWriter(output, fieldnames=fields)
    writer.writeheader()
    writer.writerows(missing)
summary = {'hotel_rows': len(rows), 'unique_confirmation_numbers': len(hotel_numbers), 'row_room_nights': sum(night_counts.values()), 'row_nights_by_date': dict(sorted(night_counts.items())), 'unique_confirmation_and_date_stays': len(unique_stays), 'unique_confirmation_and_date_room_nights': sum(unique_stays.values()), 'active_registrations': len(records), 'registration_room_entries_missing_from_hotel': len(missing), 'registrations_with_missing_numbers': len({row['registration_id'] for row in missing})}
print(json.dumps(summary, indent=2))
