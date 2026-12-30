import { DynamoDBClient, ScanCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { settings } from './aws-access.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registrationFormatting, gospelTripsFormatting } from './registration-sheet-format.mjs';
import { adultRosterRows, childrenAgeRoster, addRosterRequests, getOrAddSheet, replaceValues } from './registration-sheet-rosters.mjs';

const spreadsheetId = '1uFpm8F5oE-1Fmkjvbkihq_FQIUk6k76EPv3oZ3EIYKk';
const prepare = process.argv.includes('--prepare');
const api = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
const token = prepare ? null : process.env.GOOGLE_OAUTH_ACCESS_TOKEN || execFileSync('gcloud',['auth','print-access-token','--scopes=https://www.googleapis.com/auth/drive'],{encoding:'utf8'}).trim();
const headers = {Authorization:`Bearer ${token}`};
let metadata;
if (prepare) {
  metadata = JSON.parse(readFileSync(0, 'utf8'));
} else {
  const response = await fetch(`${api}?fields=sheets.properties`, {headers});
  if (!response.ok) throw Error(`Sheets metadata request failed (${response.status})`);
  metadata = await response.json();
}
const sheets = metadata.sheets?.map(sheet => sheet.properties) ?? [];
const registration = sheets.find(sheet => sheet.title === 'Registration');
if (!registration) throw Error('Registration tab is missing from the spreadsheet metadata');
const {sheetId} = registration;
const client = new DynamoDBClient(settings('database'));
const table = process.env.CBC_DATABASE_TABLE;
if (!table) throw Error('Missing CBC_DATABASE_TABLE in .env');
const records = [];
let cursor;
do {
  const page = await client.send(new ScanCommand({TableName: table, ConsistentRead: true, ExclusiveStartKey: cursor,
    FilterExpression: 'begins_with(pk, :prefix) AND sk = :year',
    ProjectionExpression: '#status, household, guardians, email, children, rooms, trip, hotelSource', ExpressionAttributeNames: {'#status': 'status'},
    ExpressionAttributeValues: {':prefix': {S:'FAMILY#'}, ':year': {S:'YEAR#2027'}}}));
  records.push(...(page.Items || []).map(unmarshall).filter(record => record.status !== 'cancelled'));
  cursor = page.LastEvaluatedKey;
} while (cursor);
const groups = new Map();
const rosterEntries = [];
const trips = new Map(['Charleston', 'Wilmington'].map(city => [city, {adults: 0, children: 0}]));
let complete = 0, completeAttendees = 0, missingCounts = 0, missingRoomDates = 0;
const nights = [0, 0];
for (const record of records) {
  const trip = record.trip || {};
  const tripCounts = [trip.tripAdults, trip.tripChildren].map(value => Number(value || 0));
  if (trip.tripCity) {
    if (!trips.has(trip.tripCity)) throw Error(`Unexpected gospel trip city: ${trip.tripCity}`);
    if (tripCounts.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('Invalid gospel trip attendee count in database');
    const group = trips.get(trip.tripCity);
    group.adults += tripCounts[0];
    group.children += tripCounts[1];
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
  const rooms = Object.values(record.rooms || {});
  rosterEntries.push({
    locality:group.locality,
    contact:h.name?.trim() || 'Name unavailable',
    email:record.email || '', mobile:record.guardians?.mobile || '', guardian:record.guardians?.guardian || '', guardianPhone:record.guardians?.guardianPhone || '',
    conferenceCounts:values,
    tripCity:trip.tripCity,
    tripCounts,
    rooms,
    offsite: record.hotelSource === "offsite",
  });
  if (record.status === 'complete') { complete++; completeAttendees += values.reduce((a,b)=>a+b,0); }
  for (const room of rooms) {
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
 ['Offsite registrations', records.filter(record => record.hotelSource === 'offsite').length],
 ['Hotel room nights'],['Night of January 15, 2027',nights[0]],['Night of January 16, 2027',nights[1]],
 ['Total saved room nights',nights[0]+nights[1]],
 [`${missingRoomDates} room entries have missing or invalid check-in or checkout dates.`]
];
const tripRows = [
 ['2027 gospel trip registrations'],
 [`Last refreshed ${date}; includes complete and incomplete registrations, excluding cancellations.`],
 ['Trip', 'Adults', 'Children', 'Total'],
 ...[...trips].map(([city, counts]) => [city, counts.adults, counts.children, counts.adults + counts.children]),
 ['Total', [...trips.values()].reduce((n, t) => n + t.adults, 0), [...trips.values()].reduce((n, t) => n + t.children, 0), [...trips.values()].reduce((n, t) => n + t.adults + t.children, 0)]
];
if (rows.length > 99) throw Error('Too many rows for the managed area');
const requests = [
 replaceValues(sheetId, 1, 100, 1, 8, rows),
 ...registrationFormatting(sheetId, sorted.length)
];
const {sheetId:tripSheetId} = getOrAddSheet(sheets, requests, 'Gospel trips', 169122191);
requests.push(replaceValues(tripSheetId, 0, 100, 0, 4, tripRows), ...gospelTripsFormatting(tripSheetId, tripRows.length));
const rosters = adultRosterRows(rosterEntries, date);
for (const roster of rosters) addRosterRequests(sheets, requests, roster);
addRosterRequests(sheets, requests, childrenAgeRoster(records, date));

const summary = {
  registrations:records.length, complete, completeAttendees, nights,
  rosters:rosters.map(({title,rows,numericStart,childEnd}) => ({
    title, registrations:rows.length-4,
    adults:rows.slice(4).reduce((total,row) => total + row[numericStart], 0),
    children:rows.slice(4).reduce((total,row) => total + row.slice(numericStart+1,childEnd).reduce((sum,count) => sum + count, 0), 0),
    missingContacts:rows.slice(4).filter(row => row[numericStart-1] === 'Name unavailable').length,
  })),
};
if (!prepare) {
  const response = await fetch(`${api}:batchUpdate`, {
    method:'POST', headers:{...headers,'Content-Type':'application/json'}, body:JSON.stringify({requests}),
  });
  if (!response.ok) throw Error(`Sheets update failed (${response.status}): ${await response.text()}`);
}
console.log(JSON.stringify(prepare ? {requests,summary} : summary));
