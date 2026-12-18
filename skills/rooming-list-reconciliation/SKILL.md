---
name: rooming-list-reconciliation
description: Parse the conference hotel's HotelKey rooming list and reconcile its rows with 2027 conference registrations for manual review.
---

# Rooming list reconciliation

Work from the cbc-next repository root. Preserve the supplied PDF and a dated CSV under `rooming-lists/`; the source contains personal information and belongs in this private repository only. The PDF parser requires Poppler `pdftotext` and Python 3:

```sh
python3 skills/rooming-list-reconciliation/scripts/parse.py HOTEL.pdf rooming-lists/DATE/rooming-list.csv
```

Check the extraction against the PDF, including page boundaries, row count, names, and duplicates. A repeated confirmation is a separate source row, not proof of an extra reservation. Investigate any extraction failure rather than dropping a row. If the hotel's format changes, adapt and validate the parser before relying on it.

To reconcile, use the repository's read-only database credentials. The full scan and review contain sensitive family information: keep them in ignored `exports/`, limit access, and do not commit them without specific authorization. A scan is paginated, not a transactional snapshot.

```sh
umask 077
node scripts/database-read.mjs scan > exports/registrations.jsonl
python3 skills/rooming-list-reconciliation/scripts/match.py rooming-lists/DATE/rooming-list.csv exports/registrations.jsonl exports/rooming-review.csv
```

The review includes all source rows, registration candidates, match basis, and date comparisons. A unique confirmation is a suggestion, not a verified link; check the names and dates. Multiple registrations can report the same number, and the hotel contact may have booked on another family's behalf. Name-only matches are weaker; inspect candidate records and other available evidence. Fill `reviewed_registration_id` and `review_notes` only when evidence supports the decision; leave unresolved entries blank. Do not infer a match solely from a shared surname or silently resolve ambiguity. Retain duplicate rows independently. Cancelled registrations are excluded, and offsite registrations may legitimately have no hotel booking. This workflow creates a local review artifact and makes no database changes.
