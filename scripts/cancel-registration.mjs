// Uses the operator's AWS credentials, not the read-only database credentials in .env.
import { DynamoDBClient, ScanCommand, UpdateItemCommand, GetItemCommand } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import { pathToFileURL } from 'node:url';

export async function cancelRegistration({ client, table, email, apply = false, now = () => new Date().toISOString() }) {
  email = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Provide a valid email address.');
  if (!table) throw Error('Set DATA_TABLE to the production conference table.');
  let cursor;
  const matches = [];
  do {
    const result = await client.send(new ScanCommand({ TableName: table, ConsistentRead: true, ExclusiveStartKey: cursor,
      FilterExpression: 'begins_with(pk, :family) AND sk = :year AND email = :email',
      ExpressionAttributeValues: { ':family': { S: 'FAMILY#' }, ':year': { S: 'YEAR#2027' }, ':email': { S: email } },
      ProjectionExpression: 'pk, sk, email, #status, version, household.#name',
      ExpressionAttributeNames: { '#status': 'status', '#name': 'name' } }));
    matches.push(...(result.Items || []).map(unmarshall));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  if (matches.length !== 1) throw Error(`Expected exactly one matching 2027 registration; found ${matches.length}.`);
  const record = matches[0];
  if (record.status === 'cancelled') return { email, status: 'cancelled', changed: false };
  if (!['draft', 'complete'].includes(record.status) || !Number.isSafeInteger(record.version) || record.version < 1) throw Error('Unexpected registration state or version; no changes made.');
  if (!apply) return { email, name: record.household?.name, status: record.status, version: record.version, changed: false, preview: true };
  const Key = { pk: { S: record.pk }, sk: { S: record.sk } };
  const stamp = now();
  await client.send(new UpdateItemCommand({ TableName: table, Key,
    UpdateExpression: 'SET #status = :cancelled, cancelledAt = :now, updatedAt = :now, version = :next',
    ConditionExpression: '#status = :old AND version = :version AND email = :email',
    ExpressionAttributeNames: { '#status': 'status' },
    ExpressionAttributeValues: { ':cancelled': { S:'cancelled' }, ':old': { S:record.status }, ':version': { N:String(record.version) }, ':next': { N:String(record.version+1) }, ':email': { S:email }, ':now': { S:stamp } } }));
  const saved = await client.send(new GetItemCommand({ TableName: table, Key, ConsistentRead: true }));
  if (saved.Item?.status?.S !== 'cancelled' || saved.Item?.version?.N !== String(record.version + 1)) throw Error('Update was sent but readback did not confirm cancellation; inspect the record before retrying.');
  return { email, status: 'cancelled', changed: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (!args[0] || args.some((v,i)=>i>0 && v !== '--apply') || args.filter(v=>v==='--apply').length>1) throw Error('Usage: DATA_TABLE=... node scripts/cancel-registration.mjs EMAIL [--apply]');
  const result = await cancelRegistration({ client: new DynamoDBClient({ region: process.env.AWS_REGION || 'us-east-1' }), table: process.env.DATA_TABLE, email: args[0], apply: args.includes('--apply') });
  console.log(JSON.stringify(result, null, 2));
}
