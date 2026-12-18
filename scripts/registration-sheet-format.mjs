// Formatting requests are limited to the ranges managed by the refresh.
// Row indexes use the Sheets API's zero-based, end-exclusive convention.
const range = (sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex) =>
  ({sheetId, startRowIndex, endRowIndex, startColumnIndex, endColumnIndex});
const format = (target, userEnteredFormat, fields) => ({repeatCell:{range:target, cell:{userEnteredFormat}, fields}});
const dimension = (sheetId, dimension, startIndex, endIndex, pixelSize) =>
  ({updateDimensionProperties:{range:{sheetId, dimension, startIndex, endIndex}, properties:{pixelSize}, fields:'pixelSize'}});
const line = {style:'SOLID', color:{red:0.82, green:0.85, blue:0.88}};
const noLine = {style:'NONE'};

export function registrationFormatting(sheetId, localityCount) {
  // Header is row 7; the total follows the locality rows.
  const tableEnd = 8 + localityCount;
  if (!Number.isInteger(localityCount) || localityCount < 0 || tableEnd > 100) throw Error('Invalid locality table size');
  return [
    format(range(sheetId,6,100,2,8), {horizontalAlignment:'RIGHT'}, 'userEnteredFormat.horizontalAlignment'),
    {updateBorders:{range:range(sheetId,6,100,1,8), left:noLine, right:noLine, innerVertical:noLine}},
    {updateBorders:{range:range(sheetId,6,tableEnd,1,8), left:line, right:line, innerVertical:line}}
  ];
}

export function gospelTripsFormatting(sheetId, rowCount) {
  if (!Number.isInteger(rowCount) || rowCount < 4 || rowCount > 100) throw Error('Invalid gospel trips table size');
  const body = range(sheetId,2,100,0,4);
  const font = {fontFamily:'Arial', fontSize:11, foregroundColor:{red:0.15,green:0.18,blue:0.21}};
  return [
    format(body, {backgroundColor:{red:1,green:1,blue:1},textFormat:font,verticalAlignment:'MIDDLE'}, 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)'),
    format(range(sheetId,0,1,0,1), {textFormat:{fontFamily:'Arial',fontSize:17,bold:true,foregroundColor:{red:0.11,green:0.15,blue:0.19}},verticalAlignment:'MIDDLE'}, 'userEnteredFormat(textFormat,verticalAlignment)'),
    format(range(sheetId,1,2,0,1), {textFormat:{fontFamily:'Arial',fontSize:10,foregroundColor:{red:0.36,green:0.40,blue:0.44}},verticalAlignment:'MIDDLE'}, 'userEnteredFormat(textFormat,verticalAlignment)'),
    format(range(sheetId,2,3,0,4), {backgroundColor:{red:0.90,green:0.92,blue:0.94},textFormat:{...font,bold:true}}, 'userEnteredFormat(backgroundColor,textFormat)'),
    format(range(sheetId,rowCount-1,rowCount,0,4), {backgroundColor:{red:0.94,green:0.95,blue:0.96},textFormat:{...font,bold:true}}, 'userEnteredFormat(backgroundColor,textFormat)'),
    format(range(sheetId,2,100,1,4), {horizontalAlignment:'RIGHT'}, 'userEnteredFormat.horizontalAlignment'),
    {updateBorders:{range:body,left:noLine,right:noLine,innerVertical:noLine}},
    {updateBorders:{range:range(sheetId,2,rowCount,0,4),left:line,right:line,innerVertical:line}},
    dimension(sheetId,'COLUMNS',0,1,235), dimension(sheetId,'COLUMNS',1,4,125),
    dimension(sheetId,'ROWS',0,1,36), dimension(sheetId,'ROWS',1,2,29), dimension(sheetId,'ROWS',2,100,28),
    {updateSheetProperties:{properties:{sheetId,gridProperties:{hideGridlines:true}},fields:'gridProperties.hideGridlines'}}
  ];
}

export function rosterFormatting(sheetId, gridRows, usedRows, widths, numericStart) {
  const columns = widths.length;
  const table = range(sheetId,3,usedRows,0,columns);
  const font = {fontFamily:'Arial',fontSize:11,foregroundColor:{red:0.15,green:0.18,blue:0.21}};
  return [
    format(table, {textFormat:font,verticalAlignment:'MIDDLE',horizontalAlignment:'LEFT'}, 'userEnteredFormat(textFormat,verticalAlignment,horizontalAlignment)'),
    format(range(sheetId,0,1,0,1), {textFormat:{...font,fontSize:17,bold:true},verticalAlignment:'MIDDLE'}, 'userEnteredFormat(textFormat,verticalAlignment)'),
    format(range(sheetId,1,3,0,1), {textFormat:{...font,fontSize:10},verticalAlignment:'MIDDLE'}, 'userEnteredFormat(textFormat,verticalAlignment)'),
    format(range(sheetId,3,4,0,columns), {backgroundColor:{red:0.90,green:0.92,blue:0.94},textFormat:{...font,bold:true}}, 'userEnteredFormat(backgroundColor,textFormat)'),
    format(range(sheetId,3,usedRows,numericStart,columns), {horizontalAlignment:'RIGHT'}, 'userEnteredFormat.horizontalAlignment'),
    {updateBorders:{range:range(sheetId,3,gridRows,0,columns),left:noLine,right:noLine,innerVertical:noLine}},
    {updateBorders:{range:table,left:line,right:line,innerVertical:line}},
    ...widths.map((width,index) => dimension(sheetId,'COLUMNS',index,index+1,width)),
    dimension(sheetId,'ROWS',0,1,36), dimension(sheetId,'ROWS',1,3,23), dimension(sheetId,'ROWS',3,usedRows,26),
    {updateSheetProperties:{properties:{sheetId,gridProperties:{hideGridlines:true,frozenRowCount:4}},fields:'gridProperties(hideGridlines,frozenRowCount)'}},
  ];
}
