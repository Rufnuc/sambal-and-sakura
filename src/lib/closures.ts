import type { DayHours } from "@/lib/data/site";
import { getOpenState, type OpenState } from "@/lib/hours";

// Holidays and other closed days (Admin -> Settings -> Closed days & holidays). Used on the server
// (no orders or bookings on those days) and in the browser (the pop-up and the "Open now" badge).
// Dates are UK dates ("YYYY-MM-DD"), whatever timezone the server or the customer's phone is in.

export interface Closure {
  id: string;
  from: string;       // first closed day
  to: string;         // last closed day (same as `from` for one day)
  message: string;    // the owner's own words for the pop-up ("" = the standard wording only)
  noticeDays: number; // 0 = pop-up only on the closed days; N = also from N days before
}

export const MAX_CLOSURE_DAYS = 62;
export const MAX_NOTICE_DAYS = 30;

/** Today's date in the UK, e.g. "2026-12-25". */
export function ukDateKey(now: Date = new Date()): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

const asDate = (key: string) => new Date(`${key}T12:00:00Z`);
export function shiftDate(key: string, n: number): string {
  const d = asDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dow = (key: string) => asDate(key).getUTCDay();

/** Every closed date of one closure. */
export function closureDates(c: Pick<Closure, "from" | "to">): string[] {
  const out: string[] = [];
  for (let d = c.from, i = 0; d <= c.to && i < 400; d = shiftDate(d, 1), i++) out.push(d);
  return out;
}

export const closedOn = (closures: Closure[], date: string) => closures.find((c) => c.from <= date && date <= c.to);

/** "Thursday 24 December" or "Thursday 24 to Saturday 26 December" (years only when they differ from now). */
export function closureRange(c: Pick<Closure, "from" | "to">, today = ukDateKey()): string {
  const y = today.slice(0, 4);
  const fmt = (key: string, withMonth = true) => asDate(key).toLocaleDateString("en-GB", {
    timeZone: "UTC", weekday: "long", day: "numeric", ...(withMonth ? { month: "long" } : {}), ...(key.slice(0, 4) !== y ? { year: "numeric" } : {}),
  });
  if (c.from === c.to) return fmt(c.from);
  const sameMonth = c.from.slice(0, 7) === c.to.slice(0, 7) && c.from.slice(0, 4) === y;
  return `${fmt(c.from, !sameMonth)} to ${fmt(c.to)}`;
}

/** First day after a closure when the restaurant opens again (skipping normal closed days and other closures). */
export function reopensOn(c: Closure, closures: Closure[], hours: DayHours[]): string | null {
  for (let d = shiftDate(c.to, 1), i = 0; i < 120; d = shiftDate(d, 1), i++) {
    if (closedOn(closures, d)) continue;
    if (hours[dow(d)]?.sessions.length) return d;
  }
  return null;
}

/** What the pop-up should say today, if anything: closed now, or a closure coming up within its notice period. */
export function closureNotice(closures: Closure[], today = ukDateKey()): { closure: Closure; kind: "closed" | "soon" } | null {
  const now = closedOn(closures, today);
  if (now) return { closure: now, kind: "closed" };
  const soon = closures
    .filter((c) => c.noticeDays > 0 && today < c.from && shiftDate(c.from, -c.noticeDays) <= today)
    .sort((a, b) => a.from.localeCompare(b.from))[0];
  return soon ? { closure: soon, kind: "soon" } : null;
}

/** The "Open now" badge, knowing about holidays: "Closed today" on a closed day, and the right reopening day. */
export function openStateWithClosures(hours: DayHours[], closures: Closure[], now: Date = new Date()): OpenState {
  const today = ukDateKey(now);
  const c = closedOn(closures, today);
  const label = (key: string) => asDate(key).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  if (c) {
    const back = reopensOn(c, closures, hours);
    return { open: false, label: back ? `Closed today · back ${label(back)}` : "Closed today" };
  }
  const state = getOpenState(hours, now);
  if (state.open || !closures.length) return state;
  // Closed right now: if the next opening falls on a holiday, name the real day instead.
  for (let i = 0, d = today; i < 120; i++, d = shiftDate(d, 1)) {
    const sessions = hours[dow(d)]?.sessions ?? [];
    if (!sessions.length || closedOn(closures, d)) continue;
    if (i === 0) {
      if (state.opensAt && state.label.includes("today")) return state; // opens later today
      continue;
    }
    if (i < 7 && hours[dow(d)]?.day === state.opensDay) return state; // no holiday in the way: usual wording
    return { open: false, label: `Closed · opens ${label(d)} ${sessions[0].open}`, opensDay: hours[dow(d)]?.day, opensAt: sessions[0].open };
  }
  return state;
}
