import test from 'node:test';
import assert from 'node:assert/strict';
import { adultRosterRows, childrenAgeRoster, addRosterRequests } from '../scripts/registration-sheet-rosters.mjs';

test('rosters keep household counts together and count distinct reported hotel confirmations', () => {
  const [conference, trips] = adultRosterRows([
    {locality:'Raleigh',contact:'Alex Lee',conferenceCounts:[3,2,1,1],tripCity:'Charleston',tripCounts:[1,2],
      rooms:[{number:' A123 '},{number:'a123'},{number:'00255'},{number:' '},{}]},
    {locality:'Columbia',contact:'Sam Jones',conferenceCounts:[2,0,0,0],tripCity:'Wilmington',tripCounts:[2,0],rooms:[{number:'A123'}]},
    {locality:'Raleigh',contact:'Chris Wu',conferenceCounts:[2,0,1,0],tripCity:'Charleston',tripCounts:[0,1],rooms:[{guest:'Chris Wu'}]},
    {locality:'Columbia',contact:'Name unavailable',conferenceCounts:[0,1,0,0],rooms:[],offsite:true},
    {locality:'Raleigh',contact:'Drew Lane',conferenceCounts:[0,0,0,0],tripCity:'Charleston',tripCounts:[0,0]},
  ], 'December 14, 2026');

  assert.deepEqual(conference.rows.slice(4), [
    ['Columbia','Name unavailable',0,1,0,0,0,'Offsite','','','',''], ['Columbia','Sam Jones',2,0,0,0,1,'Hotel required','','','',''],
    ['Raleigh','Alex Lee',3,2,1,1,2,'Hotel required','','','',''], ['Raleigh','Chris Wu',2,0,1,0,0,'Hotel required','','','',''],
  ]);
  assert.deepEqual(trips.rows.slice(4), [
    ['Charleston','Raleigh','Alex Lee',1,2], ['Charleston','Raleigh','Chris Wu',0,1],
    ['Wilmington','Columbia','Sam Jones',2,0],
  ]);
});

test('roster refresh adds missing tabs once and clears stale values when the roster shrinks', () => {
  const [roster] = adultRosterRows([], 'December 14, 2026');
  const sheets = [{title:'Another tab',sheetId:roster.sheetId}];
  const initial = [];
  addRosterRequests(sheets, initial, roster);
  assert.equal(initial[0].addSheet.properties.sheetId, roster.sheetId+1);

  const refresh = [];
  addRosterRequests(sheets, refresh, roster);
  assert.ok(!refresh.some(request => request.addSheet));
  const {updateCells} = refresh[0];
  assert.equal(updateCells.rows.length, 4);
  assert.equal(updateCells.range.endRowIndex, 1000);
  assert.equal(updateCells.range.endColumnIndex, 12);
  assert.equal(updateCells.fields, 'userEnteredValue');
  assert.equal(refresh.at(-1).updateSheetProperties.properties.gridProperties.frozenRowCount, 4);
});

test('roster refresh grows the grid when the saved roster exceeds the current tab size', () => {
  const [roster] = adultRosterRows([
    {locality:'Raleigh',contact:'Alex Lee',conferenceCounts:[3,0,0,0],rooms:[]},
  ], 'December 14, 2026');
  const sheets = [{title:roster.title,sheetId:123,gridProperties:{rowCount:4}}];
  const requests = [];
  addRosterRequests(sheets, requests, roster);
  assert.deepEqual(requests[0], {appendDimension:{sheetId:123,dimension:'ROWS',length:1}});
  assert.equal(requests[1].updateCells.range.endRowIndex, 5);
});

test('age distribution includes saved childcare cards and identifies missing ages', () => {
  const result = childrenAgeRoster([{children:{a:{age:7},b:{age:7},c:{age:10},d:{first:'A'},e:{}}}], 'today');
  assert.deepEqual(result.rows.slice(4), [[7,2],[10,1],['Age missing or invalid',1],['Total childcare cards',4]]);
});
