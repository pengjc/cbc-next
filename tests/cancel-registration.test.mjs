import test from 'node:test';
import assert from 'node:assert/strict';
import { cancelRegistration } from '../scripts/cancel-registration.mjs';

const family = {pk:{S:'FAMILY#1'},sk:{S:'YEAR#2027'},email:{S:'person@example.com'},status:{S:'draft'},version:{N:'6'},household:{M:{name:{S:'Person'}}}};
test('preview does not write; apply conditionally cancels and verifies', async () => {
  const calls=[];
  const client={send:async cmd=>{calls.push(cmd); if(cmd.constructor.name==='ScanCommand') return {Items:[family]}; if(cmd.constructor.name==='GetItemCommand') return {Item:{status:{S:'cancelled'},version:{N:'7'}}}; return {};}};
  const args={client,table:'table',email:' Person@example.com '};
  const preview=await cancelRegistration(args);
  assert.equal(preview.status,'draft'); assert.equal(calls.length,1);
  const result=await cancelRegistration({...args,apply:true,now:()=> '2026-12-13T00:00:00.000Z'});
  assert.equal(result.changed,true);
  const update=calls.find(c=>c.constructor.name==='UpdateItemCommand').input;
  assert.match(update.ConditionExpression,/version = :version/);
  assert.equal(update.ExpressionAttributeValues[':version'].N,'6');
  assert.equal(update.ExpressionAttributeValues[':cancelled'].S,'cancelled');
});
test('refuses ambiguous matches and leaves an already cancelled record alone', async () => {
  let writes=0;
  const duplicate={send:async cmd=>{if(cmd.constructor.name==='ScanCommand')return {Items:[family,family]}; writes++;}};
  await assert.rejects(cancelRegistration({client:duplicate,table:'table',email:'person@example.com',apply:true}),/found 2/);
  const cancelled={send:async cmd=>{if(cmd.constructor.name==='ScanCommand')return {Items:[{...family,status:{S:'cancelled'}}]}; writes++;}};
  assert.equal((await cancelRegistration({client:cancelled,table:'table',email:'person@example.com',apply:true})).changed,false);
  assert.equal(writes,0);
});
