// Uses operator AWS credentials. Preview is the default; no email is sent.
import { DynamoDBClient, ScanCommand, UpdateItemCommand, GetItemCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { pathToFileURL } from 'node:url';
import { form } from '../infra/signup/function/record.mjs';
import { missing } from '../infra/signup/function/family.mjs';

export async function markOffsite({client, table, email, apply = false, now = () => new Date().toISOString()}) {
  email = (email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !table) throw Error('Provide a valid email and DATA_TABLE.');
  const matches = [];
  let cursor;
  do {
    const page = await client.send(new ScanCommand({TableName:table, ConsistentRead:true, ExclusiveStartKey:cursor,
      FilterExpression:'begins_with(pk, :family) AND sk = :year AND email = :email',
      ExpressionAttributeValues:{':family':{S:'FAMILY#'}, ':year':{S:'YEAR#2027'}, ':email':{S:email}}}));
    matches.push(...(page.Items || []).map(unmarshall)); cursor = page.LastEvaluatedKey;
  } while (cursor);
  if (matches.length !== 1) throw Error(`Expected exactly one registration; found ${matches.length}.`);
  const record = matches[0];
  if (!['draft','complete'].includes(record.status) || !Number.isSafeInteger(record.version) || record.version < 1) throw Error('Unexpected registration state or version.');
  const issues = missing(form(record), {offsite:true});
  const status = issues.length ? 'draft' : 'complete';
  const preview = {email, name:record.household?.name, previousStatus:record.status, status, issues, alreadyOffsite:record.hotelSource === 'offsite'};
  if (!apply) return {...preview, preview:true};
  if (record.hotelSource === 'offsite' && record.status === status) return {...preview, changed:false};
  const stamp = now(), Key = {pk:{S:record.pk}, sk:{S:record.sk}};
  const values = {':offsite':{S:'offsite'}, ':status':{S:status}, ':old':{S:record.status}, ':version':{N:String(record.version)}, ':next':{N:String(record.version+1)}, ':email':{S:email}, ':now':{S:stamp}};
  const first = status === 'complete' && !record.firstCompletedAt;
  await client.send(new UpdateItemCommand({TableName:table, Key,
    UpdateExpression:`SET hotelSource = :offsite, #status = :status, updatedAt = :now, version = :next${first ? ', firstCompletedAt = :now' : ''}`,
    ConditionExpression:'#status = :old AND version = :version AND email = :email', ExpressionAttributeNames:{'#status':'status'}, ExpressionAttributeValues:values}));
  const saved = await client.send(new GetItemCommand({TableName:table, Key, ConsistentRead:true}));
  if (saved.Item?.hotelSource?.S !== 'offsite' || saved.Item?.status?.S !== status || saved.Item?.version?.N !== String(record.version+1)) throw Error('Update sent but readback failed; inspect before retrying.');
  return {...preview, changed:true};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args[0] || args.slice(1).some(arg => arg !== '--apply') || args.length > 2) throw Error('Usage: DATA_TABLE=... node scripts/mark-registration-offsite.mjs EMAIL [--apply]');
  console.log(JSON.stringify(await markOffsite({client:new DynamoDBClient({region:process.env.AWS_REGION || 'us-east-1'}), table:process.env.DATA_TABLE, email:args[0], apply:args.includes('--apply')}), null, 2));
}
