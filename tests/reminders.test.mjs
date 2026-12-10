import test from "node:test";
import assert from "node:assert/strict";
import { DynamoDBClient } from "../infra/signup/function/node_modules/@aws-sdk/client-dynamodb/dist-cjs/index.js";
import { SESv2Client } from "../infra/signup/function/node_modules/@aws-sdk/client-sesv2/dist-cjs/index.js";
import { marshall } from "../infra/signup/function/node_modules/@aws-sdk/util-dynamodb/dist-cjs/index.js";
import { handler } from "../infra/signup/function/reminders.mjs";

test("reminders honor eligibility, spacing, cap, recipient restriction, and closure", async t => {
  process.env.REGISTRATION_OPEN="true";
  process.env.TEST_RECIPIENT="test@example.com";
  process.env.REMINDER_INTERVAL_SECONDS="600";
  let now=Date.parse("2027-01-01T00:00:00Z"), saved, sends=0;
  const family={pk:"FAMILY#1",sk:"YEAR#2027",email:"test@example.com",status:"draft",createdAt:new Date(now-601000).toISOString(),household:{name:"Test",adults:1,youth:0,kids:0},guardians:{},trip:{},children:{},rooms:{},childrenOrder:[],roomsOrder:[]};
  const other={...family,pk:"FAMILY#2",email:"other@example.com"};
  t.mock.method(Date,"now",()=>now);
  t.mock.method(SESv2Client.prototype,"send",async c=>{sends++;assert.deepEqual(c.input.Destination.ToAddresses,["test@example.com"]);assert.match(c.input.Content.Simple.Body.Text.Data,/locality/);});
  t.mock.method(DynamoDBClient.prototype,"send",async ({input,constructor})=>{
    if(constructor.name==="ScanCommand")return {Items:[marshall(family),marshall(other)]};
    if(constructor.name==="GetItemCommand"){
      if(input.Key.sk.S==="AUTH")return {};
      if(input.Key.sk.S==="REMINDER#2027")return {Item:saved && marshall(saved)};
      return {Item:marshall(family)};
    }
    if(constructor.name==="UpdateItemCommand" && input.Key.sk.S==="REMINDER#2027"){
      const v=input.ExpressionAttributeValues;
      saved={...saved,state:v[":flight"] && !v[":accepted"] ? "in_flight" : "idle"};
      if(v[":accepted"])Object.assign(saved,{count:Number(v[":count"].N),lastAccepted:v[":accepted"].S,nextDue:v[":due"].S});
    }
    return {};
  });
  await handler(); assert.equal(sends,1);
  await handler(); assert.equal(sends,1);
  now+=600000; await handler(); assert.equal(sends,2);
  now+=600000; await handler(); assert.equal(sends,3);
  now+=600000; await handler(); assert.equal(sends,3);
  process.env.REGISTRATION_OPEN="false"; saved=undefined; await handler(); assert.equal(sends,3);
  delete process.env.TEST_RECIPIENT; delete process.env.REMINDER_INTERVAL_SECONDS;
});

test("an uncertain send remains in flight rather than being sent again", async t => {
  process.env.REGISTRATION_OPEN="true";
  process.env.TEST_RECIPIENT="test@example.com";
  process.env.REMINDER_INTERVAL_SECONDS="600";
  const now=Date.now(); let saved, sends=0;
  const family={pk:"FAMILY#1",sk:"YEAR#2027",email:"test@example.com",status:"draft",createdAt:new Date(now-601000).toISOString(),household:{name:"Test",adults:1,youth:0,kids:0},guardians:{},trip:{},children:{},rooms:{},childrenOrder:[],roomsOrder:[]};
  t.mock.method(SESv2Client.prototype,"send",async()=>{sends++;throw Error("Unknown SES result")});
  t.mock.method(DynamoDBClient.prototype,"send",async ({input,constructor})=>{
    if(constructor.name==="ScanCommand")return {Items:[marshall(family)]};
    if(constructor.name==="GetItemCommand")return {Item:input.Key.sk.S==="REMINDER#2027" ? (saved && marshall(saved)) : input.Key.sk.S==="AUTH" ? undefined : marshall(family)};
    if(constructor.name==="UpdateItemCommand" && input.Key.sk.S==="REMINDER#2027")saved={state:"in_flight"};
    return {};
  });
  await handler(); await handler();
  assert.equal(sends,1); assert.equal(saved.state,"in_flight");
  delete process.env.TEST_RECIPIENT; delete process.env.REMINDER_INTERVAL_SECONDS;
});
