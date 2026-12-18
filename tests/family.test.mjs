import test from "node:test";
import assert from "node:assert/strict";
import { missing, registrationIssues } from "../infra/signup/function/family.mjs";
const family = {
  name: "Parent",
  locality: "Charlotte",
  adults: "1",
  youth: "0",
  kids: "1",
  children: [],
  rooms: [
    {
      guest: "Parent",
      number: "123",
      arrival: "2027-01-16",
      departure: "2027-01-17",
    },
  ],
};
test("family can complete without childcare; either conference night qualifies", () =>
  assert.deepEqual(missing(family), []));
test("blank and absent attendee counts are zero, with at least one attendee required", () => {
  const noKids = { ...family, kids: undefined };
  assert.deepEqual(missing({ ...noKids, youth: "" }), []);
  assert.match(missing({ ...noKids, adults: "", youth: "" })[0], /enter at least one person/);
  for (const underKindergarten of ["-1", "1.5", "1000"])
    assert.match(missing({ ...noKids, underKindergarten })[0], /enter whole numbers/);
});
test("children younger than kindergarten count toward attendance and the trip, but not childcare cards", () => {
  const youngerFamily = { ...family, adults: "", kids: "", underKindergarten: "2" };
  assert.deepEqual(missing(youngerFamily), []);
  const trip = { ...youngerFamily, tripCity: "Charleston", tripChildren: "2" };
  assert.deepEqual(missing(trip), []);
  assert.match(missing({ ...trip, tripChildren: "3" })[0], /within your registration totals/);
  assert.match(missing({ ...trip, tripAdults: "1" })[0], /within your registration totals/);
  const children = [{ first: "A", last: "B", gender: "Girl", age: "5", grade: "K", meetings: ["satAM"] }];
  assert.match(missing({ ...youngerFamily, children, mobile: "5551234567" })[0], /listed 0 K–6 children/);
});
test("removing the room returns the family to incomplete", () =>
  assert.ok(missing({ ...family, rooms: [] }).length));
test("a returning family sees the exact room field and section still required", () => {
  const returning = { ...family, rooms: [{ ...family.rooms[0], number: "" }] };
  assert.deepEqual(registrationIssues(returning), [
    { step: "Hotel & trips", message: "Room 1: enter Hilton confirmation number." },
  ]);
  assert.deepEqual(registrationIssues(family), []);
  const duplicate = { ...family, rooms: [family.rooms[0], { ...family.rooms[0], number: " 123 " }] };
  assert.match(registrationIssues(duplicate)[0].message, /different confirmation number/);
});
test("blank extra cards do not block completion, but started cards do", () => {
  const blankRoom = { id: "room", guest: "  ", number: "", arrival: "", departure: "" };
  const blankChild = { id: "child", first: "", meetings: [], notes: "  " };
  assert.deepEqual(missing({ ...family, rooms: [...family.rooms, blankRoom], children: [blankChild] }), []);
  assert.match(missing({ ...family, rooms: [blankRoom] })[0], /Add a Hilton reservation/);
  assert.match(missing({ ...family, rooms: [...family.rooms, { ...blankRoom, guest: "Parent" }] })[0], /Room 2: enter Hilton confirmation number, check-in date, checkout date/);
  assert.match(missing({ ...family, children: [{ ...blankChild, first: "Child" }] }).join(" "), /guardian mobile number/);
  assert.match(missing({ ...family, children: [{ ...blankChild, meetings: ["satAM"] }] }).join(" "), /details and meetings for child 1/);
  assert.match(missing({ ...family, children: [{ ...blankChild, notes: "Allergy" }] }).join(" "), /details and meetings for child 1/);
  assert.match(missing({ ...family, children: [blankChild, { ...blankChild, first: "Child" }] }).join(" "), /child 2/);
});
test("kindergarten childcare uses household guardian", () =>
  assert.deepEqual(
    missing({
      ...family,
      mobile: "5551234567",
      children: [
        {
          first: "A",
          last: "B",
          gender: "Girl",
          age: "5",
          grade: "K",
          meetings: ["satAM"],
        },
      ],
    }),
    [],
  ));
test("one gospel trip accepts adult-only and mixed groups within attendance totals",()=>{
  const trip={...family,tripCity:"Wilmington",tripAdults:"1",tripChildren:"0"};
  assert.deepEqual(missing(trip),[]);
  assert.deepEqual(missing({...trip,tripCity:"Charleston",tripChildren:"1"}),[]);
  for(const edit of [{tripChildren:"2"},{tripCity:"Both"},{tripAdults:"0"},{tripCity:""}])
    assert.ok(missing({...trip,...edit}).length);
});
test('offsite waives only the required hotel stay', () => {
  const noRoom = {...family, rooms:[]};
  assert.match(missing(noRoom)[0], /Hilton reservation/);
  assert.deepEqual(missing(noRoom, {offsite:true}), []);
  assert.match(missing({...noRoom, name:''}, {offsite:true})[0], /contact name/);
  assert.match(missing({...noRoom, rooms:[{guest:'A'}]}, {offsite:true})[0], /confirmation number/);
});
