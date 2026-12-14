import test from 'node:test';
import assert from 'node:assert/strict';
import {registrationFormatting, gospelTripsFormatting} from '../scripts/registration-sheet-format.mjs';

test('locality dividers follow a changing number of localities', () => {
  for (const count of [0, 15, 25]) {
    const requests = registrationFormatting(123, count);
    const borders = requests.filter(r => r.updateBorders).map(r => r.updateBorders);
    assert.equal(borders[0].innerVertical.style, 'NONE');
    assert.equal(borders[0].range.endRowIndex, 100);
    assert.equal(borders[1].range.endRowIndex, 8 + count);
    assert.equal(borders[1].innerVertical.style, 'SOLID');
    assert.equal(requests[0].repeatCell.range.endRowIndex, 100);
  }
  assert.throws(() => registrationFormatting(123, 93));
});

test('trip total formatting and dividers follow the last data row', () => {
  for (const count of [6, 9]) {
    const requests = gospelTripsFormatting(456, count);
    const total = requests.find(r => r.repeatCell?.range.startRowIndex === count - 1);
    assert.equal(total.repeatCell.range.endRowIndex, count);
    assert.equal(total.repeatCell.cell.userEnteredFormat.textFormat.bold, true);
    const borders = requests.filter(r => r.updateBorders).map(r => r.updateBorders);
    assert.equal(borders[0].innerVertical.style, 'NONE');
    assert.equal(borders[1].range.endRowIndex, count);
    assert.equal(borders[1].innerVertical.style, 'SOLID');
    assert.ok(requests.every(r => !r.updateCells));
  }
  assert.throws(() => gospelTripsFormatting(456, 101));
});
