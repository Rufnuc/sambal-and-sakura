import { NextResponse } from "next/server";
import { adminUser } from "@/server/auth";
import { getClosures, setClosures, getClosureDefault, setClosureDefault, getDisabledZones, setDisabledZones } from "@/server/settings";
import { settingsSchema } from "@/server/validation";
import { audit } from "@/server/audit";
import { actorOf } from "@/server/admin-view";
import { refreshMenuPages } from "@/server/menu-pages";

// Owner-only: closed days & holidays, and paused delivery zones.
export async function GET() {
  if (!(await adminUser())) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  return NextResponse.json(await current());
}

async function current() {
  const [closures, closureDefault, disabledZones] = await Promise.all([getClosures(), getClosureDefault(), getDisabledZones()]);
  return { closures, closureDefault, disabledZones };
}

export async function PUT(req: Request) {
  const u = await adminUser();
  if (!u) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = settingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid settings." }, { status: 400 });
  if (parsed.data.closures) await setClosures(parsed.data.closures);
  if (parsed.data.closureDefault !== undefined) await setClosureDefault(parsed.data.closureDefault);
  if (parsed.data.closures || parsed.data.closureDefault !== undefined) await refreshMenuPages(); // the pop-up and badge show on the saved menu pages too
  if (parsed.data.disabledZones) await setDisabledZones(parsed.data.disabledZones);
  await audit({ actor: actorOf(u), action: "settings.save", entity: "settings", detail: parsed.data });
  return NextResponse.json(await current());
}
