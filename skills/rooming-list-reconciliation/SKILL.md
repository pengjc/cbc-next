---
name: rooming-list-reconciliation
description: Parse the conference hotel rooming list, count room nights, and reconcile hotel rows and registration confirmation numbers for manual review.
---

# Rooming list reconciliation

Work from the cbc-next repository root. Preserve a new hotel PDF and dated CSV under `rooming-lists/` when requested. These contain personal information; check repository access before sharing. The HotelKey parser needs Python 3 and Poppler `pdftotext`:

```sh
python3 skills/rooming-list-reconciliation/scripts/parse.py HOTEL.pdf rooming-lists/DATE/rooming-list.csv
```

Check extraction against the PDF, including page boundaries, row count, names, and duplicates. Investigate errors or format changes; never silently drop rows. Retain repeated rows: they may represent multiple rooms or duplicates.

For current reconciliation, read a fresh database scan using the repository's read-only credentials. The scan is paginated, not a transactional snapshot. The scan and reports contain sensitive family data: use ignored `exports/`, restrictive permissions, and do not commit them without specific authorization. Use a fresh output name for each run and preserve prior manual review notes. For example:

```sh
umask 077
mkdir -p exports
node scripts/database-read.mjs scan > exports/registrations-DATE.jsonl
python3 skills/rooming-list-reconciliation/scripts/match.py rooming-lists/DATE/rooming-list.csv exports/registrations-DATE.jsonl exports/hotel-review-DATE.csv
python3 skills/rooming-list-reconciliation/scripts/report.py rooming-lists/DATE/rooming-list.csv exports/registrations-DATE.jsonl exports/registration-missing-DATE.csv
```

Stop if the scan fails; do not interpret a partial or empty scan as a complete comparison. Record the scan time and list date in any results. The matcher writes a hotel-row review: unique confirmation matches are suggestions, not verified links. Multiple registrations may report one number; name-only matches are weaker, and the person who booked can differ from the registration contact. Check names, dates, and relevant evidence. Fill `reviewed_registration_id` and `review_notes` only when supported, leaving unresolved entries blank. Do not silently resolve ambiguity.

The report lists every saved registration room with a nonblank normalized confirmation absent from the hotel list, and provides exact full-name hotel rows as leads, not verified matches. Check similar names, numbers, dates, and other available evidence manually. A missing number does not prove an invalid reservation. Draft and complete 2027 registrations are included; cancelled registrations are excluded. Offsite registrations may legitimately have no hotel booking, and blank confirmation entries are not counted as missing numbers.

The report's row-based room-night count sums each check-in through the night before checkout and includes repeated rows. It also reports an alternative that counts each distinct confirmation plus date range once. This is an illustration, not a verified room count: a repeated confirmation may cover multiple rooms, and one confirmation can have different date ranges. State the counting method and avoid assuming duplicates are errors. This workflow generates local reports and does not modify registrations.
