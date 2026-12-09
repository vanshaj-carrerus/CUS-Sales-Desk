/**
 * What "today" means for reports. A report belongs to a calendar day, and the team works in one place, so the
 * day rolls over at midnight in APP_TIMEZONE (an IANA name such as "Asia/Kolkata"; default UTC), not at
 * whatever hour the server happens to be in. The browser asks the server for this date rather than guessing.
 */
let warned = false;

function timeZone(): string {
  const configured = process.env.APP_TIMEZONE?.trim();
  if (!configured) return "UTC";
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: configured });
    return configured;
  } catch {
    if (!warned) console.warn(`[clock] APP_TIMEZONE "${configured}" isn't a valid time zone; using UTC.`);
    warned = true;
    return "UTC";
  }
}

/** `YYYY-MM-DD` for the current moment in the app's time zone. */
export function todayInAppTimezone(now: Date = new Date()): string {
  // The en-CA locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone(), year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
