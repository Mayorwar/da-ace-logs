const LAGOS_TIMEZONE = "Africa/Lagos";

export interface LagosDateInfo {
  /** YYYY-MM-DD in Africa/Lagos */
  isoDate: string;
  /** UTC midnight Date representing the Postgres @db.Date column */
  dbDate: Date;
  /** Human-readable weekday, e.g. "Monday" */
  dayOfWeek: string;
  /** Human-readable formatted date, e.g. "7 December 2026" */
  displayDate: string;
}

export function getLagosDateInfo(now: Date = new Date()): LagosDateInfo {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LAGOS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const isoDate = `${year}-${month}-${day}`;

  const dayOfWeek = new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TIMEZONE,
    weekday: "long",
  }).format(now);

  const displayDate = new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TIMEZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);

  return {
    isoDate,
    dbDate: new Date(`${isoDate}T00:00:00.000Z`),
    dayOfWeek,
    displayDate,
  };
}

export function parseIsoDateToDbDate(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid ISO date format: ${isoDate}`);
  }
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function formatDbDateIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}
