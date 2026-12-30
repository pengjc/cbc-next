import { rosterFormatting } from './registration-sheet-format.mjs';

export function adultRosterRows(entries, date) {
  const byLocality = (a, b) => a.locality.localeCompare(b.locality) || a.contact.localeCompare(b.contact);
  const conference = entries.filter(entry => entry.conferenceCounts.some(count => count > 0)).sort(byLocality);
  const trips = entries.filter(entry => entry.tripCity && entry.tripCounts.some(count => count > 0))
    .sort((a, b) => a.tripCity.localeCompare(b.tripCity) || byLocality(a, b));
  const scope = `Last refreshed ${date}. Includes complete and incomplete registrations.`;
  return [
    {
      title: 'Conference adult roster', sheetId: 169122192, widths: [205, 235, 80, 150, 75, 130, 220, 150, 240, 150, 200, 150], numericStart: 2, childEnd: 6,
      rows: [
        ['2027 conference adult roster'],
        ['Each row shows the registration contact, attendee counts, and number of distinct hotel confirmations reported.'],
        [scope],
        ['Locality', 'Registration contact', 'Adults', 'Youth (middle/high)', 'K–6', 'Younger than K', 'Hotel confirmation count', 'Hotel arrangement', 'Email', 'Mobile', 'Second guardian', 'Second guardian phone'],
        ...conference.map(entry => {
          const confirmationNumbers = entry.rooms.map(room => String(room.number ?? '').trim().toUpperCase());
          const confirmationCount = new Set(confirmationNumbers.filter(Boolean)).size;
          return [entry.locality, entry.contact, ...entry.conferenceCounts, confirmationCount, entry.offsite ? "Offsite" : "Hotel required", entry.email || "", entry.mobile || "", entry.guardian || "", entry.guardianPhone || ""];
        }),
      ],
    },
    {
      title: 'Gospel trip adult roster', sheetId: 169122193, widths: [145, 205, 235, 80, 160], numericStart: 3, childEnd: 5,
      rows: [
        ['2027 gospel trip adult roster'],
        ['The form records the registration contact and trip headcounts. Children include youth.'],
        [scope],
        ['Trip', 'Locality', 'Registration contact', 'Adults', 'Children (incl. youth)'],
        ...trips.map(entry => [entry.tripCity, entry.locality, entry.contact, ...entry.tripCounts]),
      ],
    },
  ];
}

export function getOrAddSheet(sheets, requests, title, preferredId) {
  let sheet = sheets.find(properties => properties.title === title);
  if (sheet) return sheet;

  let sheetId = preferredId;
  while (sheets.some(properties => properties.sheetId === sheetId)) sheetId++;
  sheet = {sheetId, title, gridProperties:{rowCount:1000, columnCount:26}};
  requests.push({addSheet:{properties:sheet}});
  sheets.push(sheet);
  return sheet;
}

export function replaceValues(sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex, rows) {
  const cell = value => ({userEnteredValue: typeof value === 'number' ? {numberValue:value} : {stringValue:value}});
  return {updateCells:{
    range:{sheetId,startRowIndex,endRowIndex,startColumnIndex,endColumnIndex},
    rows:rows.map(row => ({values:row.map(cell)})),
    fields:'userEnteredValue',
  }};
}

export function addRosterRequests(sheets, requests, roster) {
  const sheet = getOrAddSheet(sheets, requests, roster.title, roster.sheetId);
  const {sheetId, gridProperties} = sheet;
  const rowCount = Math.max(gridProperties.rowCount, roster.rows.length);
  if (rowCount > gridProperties.rowCount) {
    requests.push({appendDimension:{sheetId,dimension:'ROWS',length:rowCount-gridProperties.rowCount}});
  }
  requests.push(
    replaceValues(sheetId, 0, rowCount, 0, roster.widths.length, roster.rows),
    ...rosterFormatting(sheetId, rowCount, roster.rows.length, roster.widths, roster.numericStart),
  );
}

export function childrenAgeRoster(records, date) {
  const counts = new Map();
  let missing = 0;
  for (const record of records) {
    for (const child of Object.values(record.children || {})) {
      if (!Object.values(child).some(value => Array.isArray(value) ? value.length : value !== '' && value != null)) continue;
      if (child.age === undefined || child.age === null || child.age === '') { missing++; continue; }
      const age = Number(child.age);
      if (!Number.isSafeInteger(age) || age < 0) { missing++; continue; }
      counts.set(age, (counts.get(age) || 0) + 1);
    }
  }
  const ageRows = [...counts].sort((a,b) => a[0]-b[0]);
  return {title: 'Children ages', sheetId: 169122194, widths: [200, 150], numericStart: 1, rows: [
    ['2027 children’s age distribution'],
    ['Ages are only collected on K–6 childcare cards; other children are not represented.'],
    [`Last refreshed ${date}. Includes complete and incomplete registrations; excludes cancellations.`],
    ['Age', 'Children'], ...ageRows, ['Age missing or invalid', missing],
    ['Total childcare cards', ageRows.reduce((sum, [, count]) => sum + count, missing)],
  ]};
}
