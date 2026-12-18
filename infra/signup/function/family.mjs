const present = (value) => typeof value === "string" && Boolean(value.trim());
const count = (value) => /^\d{1,3}$/.test(String(value));
const blankAsZero = (value) => value === "" || value == null ? 0 : value;
const day = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
export const roomKey = (value) => value.trim().toUpperCase();
const hasValue = (value) => Array.isArray(value) ? value.some(hasValue) : typeof value === "string" ? Boolean(value.trim()) : value != null;
export const hasChildDetails = (child) => ["first", "last", "gender", "age", "grade", "notes", "meetings", "pickupOverride"].some(key => hasValue(child[key]));
export const hasRoomDetails = (room) => ["guest", "number", "arrival", "departure"].some(key => hasValue(room[key]));
export function registrationIssues(family, { offsite = false } = {}) {
  const errors = [];
  const add = (step, message) => errors.push({step, message});
  const children = family.children.filter(hasChildDetails);
  const rooms = family.rooms.filter(hasRoomDetails);
  if (!present(family.name)) add("Attendees", "Enter the primary contact name.");
  if (!present(family.locality) || (family.locality === "Other" && !present(family.other)))
    add("Attendees", "Enter your locality.");
  const { adults, youth, kids, underKindergarten } = family;
  const counts = [adults, youth, kids, underKindergarten].map(blankAsZero);
  const [adultCount, youthCount, kidsCount, underKindergartenCount] = counts.map(Number);
  if (!counts.every(count))
    add("Attendees", "Please enter whole numbers from 0 to 999 or leave a count blank for zero.");
  else if (!counts.some(Number))
    add("Attendees", "Please enter at least one person attending the conference. Blank counts are treated as zero.");
  if (count(blankAsZero(kids)) && kidsCount < children.length)
    add("Attendees", `You listed ${kidsCount} K–6 children and added ${children.length} childcare cards. Update the K–6 count under Attendees or remove extra cards under Children.`);
  if (children.length && !present(family.mobile))
    add("Pickup", "Enter a guardian mobile number.");
  for (const [name, phone] of [
    ["guardian", "guardianPhone"],
    ["pickup", "pickupPhone"],
  ]) {
    if (Boolean(family[name]) !== Boolean(family[phone]))
      add("Pickup", `Enter both name and phone for the ${name === "guardian" ? "second guardian" : "authorized pickup person"}.`);
  }
  for (const [i, c] of family.children.entries()) {
    if (!hasChildDetails(c)) continue;
    if (
      ![c.first, c.last].every(present) ||
      !["Boy", "Girl"].includes(c.gender) ||
      !count(c.age) ||
      +c.age < 5 ||
      +c.age > 12 ||
      !["K", "1", "2", "3", "4", "5", "6"].includes(c.grade) ||
      !Array.isArray(c.meetings) ||
      !c.meetings.length ||
      !c.meetings.every((m) => ["satAM", "satPM", "sunAM"].includes(m))
    )
      add("Children",
        "Complete the details and meetings for child " + (i + 1) + ".",
      );
  }
  if (
    !offsite && (!rooms.length ||
    !rooms.some(
      (r) =>
        day(r.arrival) &&
        day(r.departure) &&
        r.arrival < "2027-01-17" &&
        r.departure > "2027-01-15" &&
        r.arrival < r.departure,
    ))
  )
    add("Hotel & trips", "Add a Hilton reservation covering January 15 or 16.");
  for (const [i, room] of family.rooms.entries()) {
    if (!hasRoomDetails(room)) continue;
    const required = [];
    if (!present(room.guest)) required.push("booking name");
    if (!present(room.number)) required.push("Hilton confirmation number");
    if (!day(room.arrival)) required.push("check-in date");
    if (!day(room.departure)) required.push("checkout date");
    if (required.length) add("Hotel & trips", `Room ${i + 1}: enter ${required.join(", ")}.`);
    else if (room.departure <= room.arrival) add("Hotel & trips", `Room ${i + 1}: checkout must follow check-in.`);
  }
  const roomNumbers = rooms.filter(room => present(room.number)).map(room => roomKey(room.number));
  if (new Set(roomNumbers).size !== roomNumbers.length) add("Hotel & trips", "Each room needs a different confirmation number. Remove duplicate reservations.");
  if (family.tripCity) {
    const tripCounts = [family.tripAdults, family.tripChildren].map(blankAsZero);
    const [adults, children] = tripCounts.map(Number);
    if (!["Wilmington", "Charleston"].includes(family.tripCity) ||
        !tripCounts.every(count) ||
        adults + children < 1 || adults > adultCount ||
        children > kidsCount + youthCount + underKindergartenCount) {
      add("Hotel & trips", "Choose one gospel trip and enter adult and child counts within your registration totals.");
    }
  } else if (Number(family.tripAdults || 0) || Number(family.tripChildren || 0)) {
    add("Hotel & trips", "Choose a gospel trip for the participants listed.");
  }
  return errors;
}
export const missing = (family, options) => registrationIssues(family, options).map(issue => issue.message);
