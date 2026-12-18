import { randomBytes, createHash } from 'node:crypto';
import { DynamoDBClient, ScanCommand, TransactWriteItemsCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { createRequire } from 'node:module';
import { normalizeEmail } from '../infra/signup/function/subscription.mjs';
import { settings } from './aws-access.mjs';
const require = createRequire(new URL('../infra/signup/function/package.json', import.meta.url));
const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');

const table = process.env.CBC_DATABASE_TABLE;
const apply = process.argv.includes('--send');
if (!table || process.argv.slice(2).some(x => x !== '--send')) throw Error('Usage: node scripts/conference-followup-campaign.mjs [--send]');
const region = 'us-east-1';
const db = new DynamoDBClient(apply ? { region } : settings('database'));
const ses = new SESv2Client({ region, maxAttempts: 1 });
const S = s => ({ S: String(s) });
const N = n => ({ N: String(n) });
const campaign = 'CAMPAIGN#2027-FOLLOWUP-DEC18';
const origin = 'https://carolinasblendingconference.org';
const subject = 'Carolinas Blending Conference: Hotel and Gospel Trip Updates';
const body = `Dear saint,

We are aware that the room block for the Carolinas Blending Conference had run out of rooms before the deadline on December 17. The hotel has agreed to open up more rooms and also extend the deadline to January 10, 2027. The conference rate is $120 per room per night, plus applicable taxes.

We also have updates related to the gospel trips immediately following the conference to Charleston, South Carolina, and Wilmington, North Carolina. Coordination meetings will be held in both cities at 7:30 p.m. on Lord’s Day, January 17, followed by a Bible distribution on Monday, January 18. Hotel arrangements have been made in both cities for Lord’s Day night.

Charleston, South Carolina
• Embassy Suites by Hilton Charleston Historic District
• $159 per two-room suite with one king bed or two double beds, plus taxes and fees, including complimentary breakfast
• Hotel reservation deadline is December 30, 2026
• MLK Day parade begins at 10 a.m.

Wilmington, North Carolina
• Holiday Inn Express & Suites Wilmington–University Center
• $99 per room with two queen beds, plus tax, including complimentary breakfast
• Rooms are subject to availability
• MLK Day parade begins at 11 a.m.

Saints participating in either gospel trip should make and pay for their own hotel reservations. Booking links and phone reservation instructions are available in the Hotel & Trips section of the conference registration form.

If you have already registered for the conference, please use your personal link below to update your registration and indicate which gospel trip you plan to join. If you have not yet registered, you can use the same link to begin your registration without verifying your email again.`;
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
let cursor;
const emails = new Set();
do {
  const page = await db.send(new ScanCommand({ TableName:table, ConsistentRead:true, ExclusiveStartKey:cursor,
    FilterExpression:'sk = :auth AND verified = :yes', ProjectionExpression:'pk',
    ExpressionAttributeValues:{':auth':S('AUTH'),':yes':{BOOL:true}} }));
  for (const item of page.Items || []) {
    const raw = item.pk?.S;
    const email = raw?.startsWith('EMAIL#') && normalizeEmail(raw.slice(6));
    if (!email || raw !== 'EMAIL#' + email) throw Error('Unexpected verified account key; send stopped.');
    emails.add(email);
  }
  cursor = page.LastEvaluatedKey;
} while (cursor);
console.log(`Verified addresses: ${emails.size}`);
if (apply) {
  let accepted = 0, skipped = 0, uncertain = 0;
  for (const email of [...emails].sort()) {
    const now = Math.floor(Date.now()/1000), token = randomBytes(32).toString('hex');
    const digest = createHash('sha256').update(token).digest('hex');
    const pk = S('EMAIL#'+email), auth = {pk,sk:S('AUTH')}, marker = {pk,sk:S(campaign)};
    try {
      await db.send(new TransactWriteItemsCommand({TransactItems:[
        {Put:{TableName:table,Item:{...marker,state:S('in_flight'),at:N(now)},ConditionExpression:'attribute_not_exists(pk)'}},
        {Update:{TableName:table,Key:auth,UpdateExpression:'SET digest=:h, expires=:x, issued=:n',ConditionExpression:'verified = :yes AND (attribute_not_exists(issued) OR issued < :limit)',ExpressionAttributeValues:{':h':S(digest),':x':N(now+604800),':n':N(now),':limit':N(now-60),':yes':{BOOL:true}}}}
      ]}));
    } catch (e) {
      if (e.name === 'TransactionCanceledException') { skipped++; continue; }
      console.error('Could not claim recipient; stopping:', e.name); break;
    }
    const url = origin+'/register#'+new URLSearchParams({email,token});
    const note = 'This link is valid for seven days. Please do not forward it.';
    try {
      await ses.send(new SendEmailCommand({FromEmailAddress:'info@carolinasblendingconference.org',Destination:{ToAddresses:[email]},Content:{Simple:{Subject:{Data:subject,Charset:'UTF-8'},Body:{Text:{Charset:'UTF-8',Data:`${body}\n\nStart or update your registration:\n${url}\n\n${note}\n\nCarolinas Blending Conference`},Html:{Charset:'UTF-8',Data:`<p>${escape(body).replaceAll('\n\n','</p><p>').replaceAll('\n','<br>')}</p><p><a href="${escape(url)}">Start or update your registration</a></p><p>${escape(note)}</p><p>Carolinas Blending Conference</p>`}}}}}));
      accepted++;
      await db.send(new UpdateItemCommand({TableName:table,Key:marker,UpdateExpression:'SET #s=:sent',ConditionExpression:'#s=:flight',ExpressionAttributeNames:{'#s':'state'},ExpressionAttributeValues:{':sent':S('accepted'),':flight':S('in_flight')}}));
    } catch (e) { uncertain++; console.error('Send or receipt update requires review; stopping:',e.name); break; }
  }
  console.log(JSON.stringify({accepted,skipped,uncertain}));
}
