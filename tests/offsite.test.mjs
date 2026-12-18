import test from 'node:test';
import assert from 'node:assert/strict';
import { marshall } from '@aws-sdk/util-dynamodb';
import { markOffsite } from '../scripts/mark-registration-offsite.mjs';
import { applyChanges, form } from '../infra/signup/function/record.mjs';
import { missing } from '../infra/signup/function/family.mjs';

const record = {pk:'FAMILY#1',sk:'YEAR#2027',email:'person@example.com',status:'draft',version:2,household:{name:'Person',locality:'Charlotte',adults:1},guardians:{},trip:{},children:{},rooms:{},childrenOrder:[],roomsOrder:[]};
test('operator previews and conditionally completes a uniquely identified registration', async () => {
  const calls=[];
  const client={send:async command => {calls.push(command); if(command.constructor.name==='ScanCommand') return {Items:[marshall(record)]}; if(command.constructor.name==='GetItemCommand') return {Item:marshall({...record,hotelSource:'offsite',status:'complete',version:3})}; return {};}};
  const args={client,table:'table',email:record.email};
  assert.equal((await markOffsite(args)).status,'complete');
  assert.equal(calls.length,1);
  assert.equal((await markOffsite({...args,apply:true})).changed,true);
  const update=calls.find(c=>c.constructor.name==='UpdateItemCommand').input;
  assert.match(update.ConditionExpression,/version = :version/);
  assert.match(update.UpdateExpression,/firstCompletedAt/);
  const edited=applyChanges({...record,hotelSource:'offsite'},[{group:'household',field:'name',value:'New name'}]);
  assert.equal(edited.hotelSource,'offsite');
  assert.deepEqual(missing(form(edited),{offsite:edited.hotelSource==='offsite'}),[]);
  assert.throws(()=>applyChanges(edited,[{group:'household',field:'hotelSource',value:'offsite'}]));
});
test('operator refuses ambiguous matches', async () => {
  const client={send:async ()=>({Items:[marshall(record),marshall(record)]})};
  await assert.rejects(markOffsite({client,table:'table',email:record.email,apply:true}),/found 2/);
});
