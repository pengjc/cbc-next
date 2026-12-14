import { DynamoDBClient, ScanCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { settings } from './aws-access.mjs';
import { execFileSync } from 'node:child_process';
import { registrationFormatting, gospelTripsFormatting } from './registration-sheet-format.mjs';

const spreadsheetId = '1uFpm8F5oE-1Fmkjvbkihq_FQIUk6k76EPv3oZ3EIYKk';
const sheetId = 169122190;
const client = new DynamoDBClient(settings('database'));
const table = process.env.CBC_DATABASE_TABLE;
if (!table) throw Error('Missing CBC_DATABASE_TABLE in .env');
const records = [];
let cursor;
do {
  const page = await client.send(new ScanCommand({TableName: table, ConsistentRead: true, ExclusiveStartKey: cursor,
    FilterExpression: 'begins_with(pk, :prefix) AND sk = :year',
    ProjectionExpression: '#status, household, rooms, trip', ExpressionAttributeNames: {'#status': 'status'},
    ExpressionAttributeValues: {':prefix': {S:'FAMILY#'}, ':year': {S:'YEAR#2027'}}}));
  records.push(...(page.Items || []).map(unmarshall).filter(record => record.status !== 'cancelled'));
  cursor = page.LastEvaluatedKey;
} while (cursor);
const groups = new Map();
const trips = new Map(['Charleston', 'Wilmington'].map(city => [city, {adults: 0, children: 0}]));
let complete = 0, completeAttendees = 0, missingCounts = 0, missingRoomDates = 0;
const nights = [0, 0];
for (const record of records) {
  const trip = record.trip || {};
  if (trip.tripCity) {
    if (!trips.has(trip.tripCity)) throw Error(`Unexpected gospel trip city: ${trip.tripCity}`);
    const counts = [trip.tripAdults, trip.tripChildren].map(value => Number(value || 0));
    if (counts.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Invalid gospel trip attendee count in database');
    const group = trips.get(trip.tripCity);
    group.adults += counts[0];
    group.children += counts[1];
  }
  const h = record.household || {};
  let locality = (h.locality === 'Other' ? h.other : h.locality)?.trim() || 'Not specified';
  if (/^gainesville(?:,?\s*(?:fl|florida))?$/i.test(locality)) locality = 'Gainesville, Florida';
  const values = ['adults','youth','kids','underKindergarten'].map(k => Number(h[k] || 0));
  if (values.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Invalid attendee count in database');
  if (['adults','youth','kids','underKindergarten'].every(k => h[k] == null || h[k] === '')) missingCounts++;
  const key = locality.toLocaleLowerCase('en-US');
  const group = groups.get(key) || {locality, registrations:0, counts:[0,0,0,0]};
  group.registrations++;
  values.forEach((n,i) => group.counts[i] += n);
  groups.set(key,group);
  if (record.status === 'complete') { complete++; completeAttendees += values.reduce((a,b)=>a+b,0); }
  for (const room of Object.values(record.rooms || {})) {
    if (!Object.values(room).some(Boolean)) continue;
    const valid = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
    if (!valid(room.arrival) || !valid(room.departure) || room.arrival >= room.departure) { missingRoomDates++; continue; }
    ['2027-01-15','2027-01-16'].forEach((date,i) => { if (room.arrival <= date && room.departure > date) nights[i]++; });
  }
}
const sorted = [...groups.values()].sort((a,b) => b.registrations-a.registrations || a.locality.localeCompare(b.locality));
const sum = [0,0,0,0]; sorted.forEach(g=>g.counts.forEach((n,i)=>sum[i]+=n));
const date = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'long',day:'numeric'}).format(new Date());
const rows = [
 ['2027 conference registrations by locality'], ['Registration'], [],
 [`Locality breakdown last refreshed ${date}; includes complete and incomplete registrations.`], [],
 ['Locality','Registrations','Adults','YP','K–6','Younger than K','Total attendees'],
 ...sorted.map(g=>[g.locality,g.registrations,...g.counts,g.counts.reduce((a,b)=>a+b,0)]),
 ['Total',records.length,...sum,sum.reduce((a,b)=>a+b,0)],
 [`Current registration status as of ${date}: ${records.length} total registration records; ${completeAttendees} attendees on completed registrations.`],
 ['Registration status'],['Complete',complete],['Incomplete',records.length-complete],
 [`YP: middle and high school students. ${missingCounts} registrations have no saved attendee counts.`],
 ['Gainesville without a state was grouped with Gainesville, Florida.'],
 ['Hotel room nights'],['Night of January 15, 2027',nights[0]],['Night of January 16, 2027',nights[1]],
 ['Total saved room nights',nights[0]+nights[1]],
 [`${missingRoomDates} room entries have missing or invalid check-in or checkout dates.`]
];
const cell = value => ({userEnteredValue: typeof value === 'number' ? {numberValue:value} : {stringValue:value}});
const tripRows = [
 ['2027 gospel trip registrations'],
 [`Last refreshed ${date}; includes complete and incomplete registrations, excluding cancellations.`],
 ['Trip', 'Adults', 'Children', 'Total'],
 ...[...trips].map(([city, counts]) => [city, counts.adults, counts.children, counts.adults + counts.children]),
 ['Total', [...trips.values()].reduce((n, t) => n + t.adults, 0), [...trips.values()].reduce((n, t) => n + t.children, 0), [...trips.values()].reduce((n, t) => n + t.adults + t.children, 0)]
];
const requests = [
 {repeatCell:{range:{sheetId,startRowIndex:1,endRowIndex:100,startColumnIndex:1,endColumnIndex:8},cell:{},fields:'userEnteredValue'}},
 {updateCells:{start:{sheetId,rowIndex:1,columnIndex:1},rows:rows.map(row=>({values:row.map(cell)})),fields:'userEnteredValue'}},
 ...registrationFormatting(sheetId, sorted.length)
];
if (rows.length > 99) throw Error('Too many rows for the managed area');
if (process.argv.includes('--prepare')) { console.log(JSON.stringify({requests, gospelTrips: tripRows, gospelTripsFormatting: gospelTripsFormatting(169122191, tripRows.length), summary:{registrations:records.length,complete,completeAttendees,nights}})); }
else {
 const token = process.env.GOOGLE_OAUTH_ACCESS_TOKEN || execFileSync('gcloud',['auth','print-access-token','--scopes=https://www.googleapis.com/auth/drive'],{encoding:'utf8'}).trim();
 const metadataResponse = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`,{headers:{Authorization:`Bearer ${token}`}});
 if (!metadataResponse.ok) throw Error(`Sheets metadata request failed (${metadataResponse.status}): ${await metadataResponse.text()}`);
 const metadata = await metadataResponse.json();
 const sheets = metadata.sheets || [];
 let tripSheetId = sheets.find(sheet => sheet.properties.title === 'Gospel trips')?.properties.sheetId;
 if (tripSheetId == null) {
   tripSheetId = 169122191;
   while (sheets.some(sheet => sheet.properties.sheetId === tripSheetId)) tripSheetId++;
   requests.push({addSheet:{properties:{sheetId:tripSheetId,title:'Gospel trips'}}});
 }
 requests.push(
   {repeatCell:{range:{sheetId:tripSheetId,startRowIndex:0,endRowIndex:100,startColumnIndex:0,endColumnIndex:4},cell:{},fields:'userEnteredValue'}},
   {updateCells:{start:{sheetId:tripSheetId,rowIndex:0,columnIndex:0},rows:tripRows.map(row=>({values:row.map(cell)})),fields:'userEnteredValue'}},
   ...gospelTripsFormatting(tripSheetId, tripRows.length)
 );
 const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({requests})});
 if (!response.ok) throw Error(`Sheets update failed (${response.status}): ${await response.text()}`);
 console.log(JSON.stringify({registrations:records.length,complete,completeAttendees,nights}));
}
