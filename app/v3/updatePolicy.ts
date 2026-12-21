export const snoozeMs = 24 * 60 * 60 * 1000;

function parts(value: unknown) {
  if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) return;
  const numbers = value.split('.').map(Number);
  return numbers.every(Number.isSafeInteger) ? numbers : undefined;
}

export function isNewer(candidate: unknown, current: string): candidate is string {
  const next = parts(candidate);
  const installed = parts(current);
  if (!next || !installed) return false;
  for (let i = 0; i < 3; i++) {
    if (next[i] !== installed[i]) return next[i] > installed[i];
  }
  return false;
}

// A dismissal covers the same and older releases, even if responses arrive out of order.
export function isSnoozed(candidate: string, saved: string | null, now: number) {
  if (!saved) return false;
  try {
    const record = JSON.parse(saved);
    return !!parts(record?.version) && Number.isSafeInteger(record.until)
      && now < record.until && record.until <= now + snoozeMs
      && !isNewer(candidate, record.version);
  } catch {
    return false;
  }
}
