import { changes } from "../../infra/signup/function/record.mjs";

// A failed response can mean the write succeeded but its acknowledgement was lost.
// Confirm the full saved form before treating that case as a successful save.
export async function saveRegistrationPatch({ before, next, version, sendPatch, readRegistration }) {
  const patch = changes(before, next);
  if (!patch.length) return null;

  try {
    return await sendPatch({ version, changes: patch });
  } catch (error) {
    const saved = await readRegistration().catch(() => null);
    if (saved?.family && saved.status !== "cancelled" && saved.version > version &&
        changes(saved.family, next).length === 0 && changes(next, saved.family).length === 0) {
      return saved;
    }
    throw error;
  }
}
