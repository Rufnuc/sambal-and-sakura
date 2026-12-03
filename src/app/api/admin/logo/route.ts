import { NextResponse } from "next/server";
import { adminUser } from "@/server/auth";
import { actorOf } from "@/server/admin-view";
import { audit } from "@/server/audit";
import { clientIp } from "@/server/rate-limit";
import { refreshMenuPages } from "@/server/menu-pages";
import { getBrandLogo, saveBrandLogo, saveBrandOptions, removeBrandLogo, uploadSchema, optionsSchema } from "@/server/brand";

// The owner's own logo: upload (POST), change its options (PATCH), or go back to the built-in logo (DELETE).
// Owner only. The browser turns the chosen picture into a PNG and a black-and-white receipt copy first.

const forbidden = () => NextResponse.json({ error: "Only the owner can change the logo." }, { status: 403 });

export async function GET() {
  if (!(await adminUser())) return forbidden();
  return NextResponse.json({ logo: await getBrandLogo() });
}

export async function POST(req: Request) {
  const u = await adminUser();
  if (!u) return forbidden();
  const parsed = uploadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "That picture couldn't be used." }, { status: 400 });
  const r = await saveBrandLogo(parsed.data);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  await audit({ actor: actorOf(u), action: "logo.upload", entity: "config", detail: { width: r.logo.width, height: r.logo.height, showName: r.logo.showName }, ip: clientIp(req) });
  await refreshMenuPages();
  return NextResponse.json({ logo: r.logo });
}

export async function PATCH(req: Request) {
  const u = await adminUser();
  if (!u) return forbidden();
  const parsed = optionsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Please check the details." }, { status: 400 });
  const logo = await saveBrandOptions(parsed.data);
  if (!logo) return NextResponse.json({ error: "Upload a logo first." }, { status: 409 });
  await audit({ actor: actorOf(u), action: "logo.options", entity: "config", detail: parsed.data, ip: clientIp(req) });
  await refreshMenuPages();
  return NextResponse.json({ logo });
}

export async function DELETE(req: Request) {
  const u = await adminUser();
  if (!u) return forbidden();
  await removeBrandLogo();
  await audit({ actor: actorOf(u), action: "logo.remove", entity: "config", ip: clientIp(req) });
  await refreshMenuPages();
  return NextResponse.json({ logo: null });
}
