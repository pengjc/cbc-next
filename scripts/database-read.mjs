import { DynamoDBClient, ScanCommand, DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { settings } from './aws-access.mjs';
const table = process.env.CBC_DATABASE_TABLE;
if (!table) throw Error('Missing CBC_DATABASE_TABLE in .env');
const client = new DynamoDBClient(settings('database'));
const action = process.argv[2] || 'summary';

async function* scan(options = {}) {
  let cursor;
  do {
    const page = await client.send(new ScanCommand({
      TableName: table,
      ExclusiveStartKey: cursor,
      ConsistentRead: true,
      ...options,
    }));
    yield* (page.Items ?? []);
    cursor = page.LastEvaluatedKey;
  } while (cursor);
}

async function recent() {
  const timeZone = 'America/New_York';
  const formatDate = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const emptyCounts = { completedFamilies: 0, adults: 0, youth: 0, kids: 0, underKindergarten: 0, attendees: 0 };
  const totals = { ...emptyCounts };
  const byDate = new Map();
  const options = {
    FilterExpression: 'begins_with(pk, :familyPrefix) AND sk = :conference AND #status = :complete',
    ProjectionExpression: 'firstCompletedAt, household.adults, household.youth, household.kids, household.underKindergarten',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: {
      ':familyPrefix': { S: 'FAMILY#' },
      ':conference': { S: 'YEAR#2027' },
      ':complete': { S: 'complete' },
    },
  };

  for await (const item of scan(options)) {
    const { firstCompletedAt, household } = unmarshall(item);
    const timestamp = Date.parse(firstCompletedAt);
    const date = Number.isNaN(timestamp) ? '' : formatDate.format(timestamp);
    const day = byDate.get(date) ?? { ...emptyCounts };
    const { adults = 0, youth = 0, kids = 0, underKindergarten = 0 } = household ?? {};
    for (const counts of [totals, day]) {
      counts.completedFamilies++;
      counts.adults += adults;
      counts.youth += youth;
      counts.kids += kids;
      counts.underKindergarten += underKindergarten;
      counts.attendees += adults + youth + kids + underKindergarten;
    }
    byDate.set(date, day);
  }

  const daily = [...byDate.keys()].sort().reverse().map(date => ({
    date: date || null,
    ...byDate.get(date),
  }));
  return { timeZone, totals, daily };
}

if (action === 'describe') {
  const { Table } = await client.send(new DescribeTableCommand({ TableName: table }));
  console.log(JSON.stringify(Table, null, 2));
} else if (action === 'recent') {
  console.log(JSON.stringify(await recent(), null, 2));
} else if (['summary', 'scan'].includes(action)) {
  let count = 0;
  const statuses = {};
  for await (const item of scan()) {
    const record = unmarshall(item);
    if (action === 'scan') console.log(JSON.stringify(record));
    if (String(record.pk || '').startsWith('FAMILY#') && record.sk === 'YEAR#2027') {
      count++;
      statuses[record.status || 'unknown'] = (statuses[record.status || 'unknown'] || 0) + 1;
    }
  }
  if (action === 'summary') console.log(JSON.stringify({ families: count, statuses }, null, 2));
} else throw Error('Usage: npm run database:read -- [summary|recent|scan|describe]');
