import { DynamoDBClient, ScanCommand, GetItemCommand, UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import { unmarshall } from "@aws-sdk/util-dynamodb";
import { form } from "./record.mjs";
import { missing } from "./family.mjs";
import { issue } from "./registration.mjs";

const db = new DynamoDBClient({});
const TableName = process.env.DATA_TABLE;
const S = value => ({S: String(value)});
const N = value => ({N: String(value)});
const get = async Key => (await db.send(new GetItemCommand({TableName, Key, ConsistentRead:true}))).Item;

// An uncertain attempt is intentionally left in flight for operator review.
export async function handler() {
  if (process.env.REGISTRATION_OPEN !== "true") return;
  const interval = Number(process.env.REMINDER_INTERVAL_SECONDS || 259200);
  if (!Number.isFinite(interval) || interval < 60) throw Error("Invalid reminder interval");
  let cursor;
  do {
    const page = await db.send(new ScanCommand({TableName, ExclusiveStartKey:cursor,
      FilterExpression:"begins_with(pk, :family) AND sk = :year AND #status = :draft",
      ExpressionAttributeNames:{"#status":"status"}, ExpressionAttributeValues:{":family":S("FAMILY#"),":year":S("YEAR#2027"),":draft":S("draft")}}));
    for (const item of page.Items || []) {
      const candidate = unmarshall(item);
      if (!candidate.email || (process.env.TEST_RECIPIENT && candidate.email.toLowerCase() !== process.env.TEST_RECIPIENT.toLowerCase())) continue;
      const familyKey = {pk:item.pk, sk:item.sk};
      const reminderKey = {pk:item.pk, sk:S("REMINDER#2027")};
      const prior = (await get(reminderKey));
      const state = prior ? unmarshall(prior) : {};
      const count = state.count || 0;
      const now = Date.now();
      const due = state.nextDue ? Date.parse(state.nextDue) : Date.parse(candidate.createdAt) + interval * 1000;
      if (state.state === "in_flight" || count >= 3 || !Number.isFinite(due) || now < due) continue;
      try {
        await db.send(new UpdateItemCommand({TableName,Key:reminderKey,
          UpdateExpression:"SET #state=:flight, attemptAt=:now",
          ConditionExpression:"(attribute_not_exists(#state) OR #state=:idle) AND (attribute_not_exists(#count) OR #count=:count)",
          ExpressionAttributeNames:{"#state":"state","#count":"count"},
          ExpressionAttributeValues:{":flight":S("in_flight"),":idle":S("idle"),":count":N(count),":now":S(new Date(now).toISOString())}}));
      } catch(e) { if (e.name === "ConditionalCheckFailedException") continue; throw e; }
      const fresh = await get(familyKey);
      const record = fresh && unmarshall(fresh);
      if (!record || record.status !== "draft" || process.env.REGISTRATION_OPEN !== "true" || record.email?.toLowerCase() !== candidate.email.toLowerCase()) {
        await db.send(new UpdateItemCommand({TableName,Key:reminderKey,UpdateExpression:"SET #state=:idle",ExpressionAttributeNames:{"#state":"state"},ExpressionAttributeValues:{":idle":S("idle")}}));
        continue;
      }
      const missingItems = missing(form(record), {offsite:record.hotelSource === "offsite"});
      if (!missingItems.length) {
        await db.send(new UpdateItemCommand({TableName,Key:reminderKey,UpdateExpression:"SET #state=:idle",ExpressionAttributeNames:{"#state":"state"},ExpressionAttributeValues:{":idle":S("idle")}}));
        continue;
      }
      try {
        const sent = await issue(record.email, {missingItems});
        if (sent === false) {
          await db.send(new UpdateItemCommand({TableName,Key:reminderKey,UpdateExpression:"SET #state=:idle",ExpressionAttributeNames:{"#state":"state"},ExpressionAttributeValues:{":idle":S("idle")}}));
          continue;
        }
        const accepted = Date.now();
        await db.send(new UpdateItemCommand({TableName,Key:reminderKey,
          UpdateExpression:"SET #state=:idle, #count=:count, lastAccepted=:accepted, nextDue=:due",
          ConditionExpression:"#state=:flight",ExpressionAttributeNames:{"#state":"state","#count":"count"},
          ExpressionAttributeValues:{":idle":S("idle"),":flight":S("in_flight"),":count":N(count+1),":accepted":S(new Date(accepted).toISOString()),":due":S(new Date(accepted+interval*1000).toISOString())}}));
      } catch(e) {
        // Do not retry an uncertain SES outcome automatically.
        console.error("Reminder attempt requires review", e.name);
      }
    }
    cursor=page.LastEvaluatedKey;
  } while(cursor);
}
