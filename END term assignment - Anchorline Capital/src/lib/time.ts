/** Market-time helpers. All market logic is in America/New_York. */
export const ET = "America/New_York";

export interface EtParts {
  date: string;        // YYYY-MM-DD in ET
  hour: number;
  minute: number;
  minutes: number;     // minutes since midnight ET
  weekday: number;     // 0 = Sun
}

export function etParts(d: Date = new Date()): EtParts {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(d)) p[part.type] = part.value;
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, hour, minute, minutes: hour * 60 + minute, weekday: wd };
}

export const hm = (s: string): number => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + (m || 0);
};

// NYSE full-day closures (fallback when the broker calendar is unreachable).
const HOLIDAYS = new Set([
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
  "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
  "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);

export function isWeekdayTradingDay(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd !== 0 && wd !== 6 && !HOLIDAYS.has(date);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** n trading days after `date` (n may be 0). */
export function addTradingDays(date: string, n: number): string {
  let cur = date;
  let left = n;
  while (left > 0) {
    cur = addDays(cur, 1);
    if (isWeekdayTradingDay(cur)) left--;
  }
  return cur;
}

export function tradingDaysBetween(from: string, to: string): number {
  if (to <= from) return 0;
  let c = 0;
  let cur = from;
  while (cur < to) {
    cur = addDays(cur, 1);
    if (isWeekdayTradingDay(cur)) c++;
  }
  return c;
}

export const isoIst = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(d);
