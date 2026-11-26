import { DynamoDBClient, ScanCommand, DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { settings } from './aws-access.mjs';
const table = process.env.CBC_DATABASE_TABLE;
if (!table) throw Error('Missing CBC_DATABASE_TABLE in .env');
const client = new DynamoDBClient(settings('database'));
const action = process.argv[2] || 'summary';
if (action === 'describe') {
  const { Table } = await client.send(new DescribeTableCommand({ TableName: table }));
  console.log(JSON.stringify(Table, null, 2));
} else if (['summary', 'scan'].includes(action)) {
  let cursor, count = 0, statuses = {};
  do {
    const page = await client.send(new ScanCommand({ TableName: table, ExclusiveStartKey: cursor, ConsistentRead: true }));
    for (const item of page.Items || []) {
      const record = unmarshall(item);
      if (action === 'scan') console.log(JSON.stringify(record));
      if (String(record.pk || '').startsWith('FAMILY#') && record.sk === 'YEAR#2027') {
        count++; statuses[record.status || 'unknown'] = (statuses[record.status || 'unknown'] || 0) + 1;
      }
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor);
  if (action === 'summary') console.log(JSON.stringify({ families: count, statuses }, null, 2));
} else throw Error('Usage: npm run database:read -- [summary|scan|describe]');
