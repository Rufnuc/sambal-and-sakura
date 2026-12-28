import { prisma } from "@/server/db";
import { closureDates, ukDateKey, type Closure } from "@/lib/closures";

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return fallback;
  try { return JSON.parse(row.value) as T; } catch { return fallback; }
}
async function writeJson(key: string, value: unknown): Promise<void> {
  const v = JSON.stringify(value);
  await prisma.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
}

// Closed days & holidays (Admin -> Settings). "blackouts" is the older list of single closed dates: it is
// shown as one-day closures and folded into "closures" the next time the owner saves.
export async function getClosures(): Promise<Closure[]> {
  const [closures, legacy] = await Promise.all([readJson<Closure[]>("closures", []), readJson<string[]>("blackouts", [])]);
  const old = legacy.filter((d) => !closures.some((c) => c.from <= d && d <= c.to))
    .map((d): Closure => ({ id: `d${d.replaceAll("-", "")}`, from: d, to: d, message: "", noticeDays: 0 }));
  return [...closures, ...old].sort((a, b) => a.from.localeCompare(b.from));
}
export async function setClosures(list: Closure[]): Promise<void> {
  await writeJson("closures", [...list].sort((a, b) => a.from.localeCompare(b.from)));
  await writeJson("blackouts", []);
}
/** The owner's default pop-up message, used for any closure without its own message. */
export const DEFAULT_CLOSURE_MESSAGE = "We're taking a short break. Thank you for your support, and we look forward to seeing you soon!";
export const getClosureDefault = () => readJson<string>("closureDefault", DEFAULT_CLOSURE_MESSAGE);
export const setClosureDefault = (message: string) => writeJson("closureDefault", message);

/** Closures that haven't finished yet (what the website needs for the pop-up and the "Open now" badge),
 *  each with the message to show (its own, or the default one). */
export async function getUpcomingClosures(): Promise<Closure[]> {
  const today = ukDateKey();
  const [all, fallback] = await Promise.all([getClosures(), getClosureDefault()]);
  return all.filter((c) => c.to >= today).map((c) => ({ ...c, message: c.message || fallback }));
}
/** Every closed date: no online orders or bookings on these days. */
export async function getBlackouts(): Promise<string[]> {
  return [...new Set((await getClosures()).flatMap(closureDates))].sort();
}

export const getDisabledZones = () => readJson<string[]>("disabledZones", []);
export const setDisabledZones = (ids: string[]) => writeJson("disabledZones", ids);

// Emergency switch (Admin → Orders): stop all new online orders, e.g. during a fake-order flood,
// a kitchen problem or a power cut. The site keeps showing the menu and asks people to phone.
export const getOrdersPaused = () => readJson<boolean>("ordersPaused", false);
export const setOrdersPaused = (paused: boolean) => writeJson("ordersPaused", paused);
