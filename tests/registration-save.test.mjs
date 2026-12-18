import test from "node:test";
import assert from "node:assert/strict";
import { saveRegistrationPatch } from "../app/register/save-registration.mjs";

const before = { name: "Family", children: [], rooms: [{ id: "room", guest: "Family" }] };
const next = { ...before, rooms: [{ ...before.rooms[0], number: "123456" }] };

test("returning hotel edit sends the confirmation number and returns the server completion status", async () => {
  const saved = { version: 8, status: "complete", receipt: false };
  const result = await saveRegistrationPatch({ before, next, version: 7,
    sendPatch: async patch => {
      assert.deepEqual(patch, { version: 7, changes: [{ group: "rooms", id: "room", field: "number", value: "123456" }] });
      return saved;
    },
    readRegistration: async () => assert.fail("No read needed after acknowledgement"),
  });
  assert.deepEqual(result, saved);
});

test("a lost acknowledgement is only recovered if the exact edited form was saved", async () => {
  const failure = Error("Connection lost");
  const attempt = saved => saveRegistrationPatch({ before, next, version: 7,
    sendPatch: async () => { throw failure; },
    readRegistration: async () => saved,
  });
  const saved = { version: 8, status: "complete", family: next };
  assert.equal(await attempt(saved), saved);
  await assert.rejects(attempt({ ...saved, family: before }), failure);
  await assert.rejects(attempt({ ...saved, family: { ...next, name: "Other tab edit" } }), failure);
  await assert.rejects(attempt({ ...saved, status: "cancelled" }), failure);
});

test("an unchanged form does not send another patch", async () => {
  assert.equal(await saveRegistrationPatch({ before, next: before, version: 7,
    sendPatch: async () => assert.fail("No changes to send"),
    readRegistration: async () => assert.fail("No read required"),
  }), null);
});
