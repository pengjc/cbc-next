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
export function missing(family) {
  const errors = [];
  const children = family.children.filter(hasChildDetails);
  const rooms = family.rooms.filter(hasRoomDetails);
  if (
    !present(family.name) ||
    !present(family.locality) ||
    (family.locality === "Other" && !present(family.other))
  )
    errors.push("Enter the primary contact and locality.");
  const { adults, youth, kids, underKindergarten } = family;
  const counts = [adults, youth, kids, underKindergarten].map(blankAsZero);
  const [adultCount, youthCount, kidsCount, underKindergartenCount] = counts.map(Number);
  if (!counts.every(count))
    errors.push("Under Attendees, enter whole numbers from 0 to 999 or leave a count blank for zero.");
  else if (!counts.some(Number))
    errors.push("Under Attendees, enter at least one person attending the conference. Blank counts are treated as zero.");
  if (count(blankAsZero(kids)) && kidsCount < children.length)
    errors.push(`You listed ${kidsCount} K–6 children and added ${children.length} childcare cards. Update the K–6 count under Attendees or remove extra cards under Children.`);
  if (children.length && !present(family.mobile))
    errors.push("Enter a guardian mobile number.");
  for (const [name, phone] of [
    ["guardian", "guardianPhone"],
    ["pickup", "pickupPhone"],
  ]) {
    if (Boolean(family[name]) !== Boolean(family[phone]))
      errors.push("Enter both name and phone for each additional contact.");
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
      errors.push(
        "Complete the details and meetings for child " + (i + 1) + ".",
      );
  }
  if (
    !rooms.length ||
    !rooms.some(
      (r) =>
        day(r.arrival) &&
        day(r.departure) &&
        r.arrival < "2027-01-17" &&
        r.departure > "2027-01-15" &&
        r.arrival < r.departure,
    )
  )
    errors.push("Add a Hilton reservation covering January 15 or 16.");
  if (
    rooms.some(
      (r) =>
        !present(r.guest) ||
        !present(r.number) ||
        !day(r.arrival) ||
        !day(r.departure) ||
        r.departure <= r.arrival,
    )
  )
    errors.push("Under Hotel & trips, enter the booking name, Hilton confirmation number, check-in and checkout for each room. Checkout must follow check-in.");
  if (family.tripCity) {
    const tripCounts = [family.tripAdults, family.tripChildren].map(blankAsZero);
    const [adults, children] = tripCounts.map(Number);
    if (!["Wilmington", "Charleston"].includes(family.tripCity) ||
        !tripCounts.every(count) ||
        adults + children < 1 || adults > adultCount ||
        children > kidsCount + youthCount + underKindergartenCount) {
      errors.push("Choose one gospel trip and enter adult and child counts within your registration totals.");
    }
  } else if (Number(family.tripAdults || 0) || Number(family.tripChildren || 0)) {
    errors.push("Choose a gospel trip for the participants listed.");
  }
  return errors;
}
