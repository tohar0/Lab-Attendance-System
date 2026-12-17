// Use the server-adjusted home clock, independent of the device time zone.
export function homePeriod(now: number) {
  const hour = (new Date(now).getUTCHours() + 9) % 24;
  if (hour < 5) return 'midnight';
  if (hour < 8) return 'dawn';
  if (hour < 16) return 'day';
  if (hour < 18) return 'sunset';
  return 'night';
}
