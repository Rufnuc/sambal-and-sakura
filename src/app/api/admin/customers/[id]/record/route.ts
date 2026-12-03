import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { staffFor } from "@/server/auth";
import { adminOrder } from "@/server/admin-view";
import { balanceStatus, entryLabel, toPounds } from "@/server/balance";

// One customer's whole record for staff with Customers access, as far back as it goes:
//   ?tab=all | orders | bookings | points | balance   (all = everything mixed together, newest first)
//   ?before=<ISO time>                                 ("Load older": the next 50 before that time)
// Orders and bookings include ones made as a guest with the same email address.

const PAGE = 50;
type Ctx = { params: Promise<{ id: string }> };
const TABS = new Set(["all", "orders", "bookings", "points", "balance"]);

const POINTS_LABEL: Record<string, string> = { welcome: "Welcome points", order: "Points from an order", redeem: "Points spent on a reward", reversal: "Points removed (order cancelled)", adjustment: "Points adjusted by staff" };

export async function GET(req: Request, ctx: Ctx) {
  if (!(await staffFor("customers"))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const id = (await ctx.params).id;
  const sp = new URL(req.url).searchParams;
  const tab = TABS.has(sp.get("tab") ?? "") ? sp.get("tab")! : "all";
  const beforeRaw = sp.get("before");
  const before = beforeRaw && !isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;

  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || u.role !== "customer") return NextResponse.json({ error: "Customer not found." }, { status: 404 });

  const email = u.email.toLowerCase();
  const orderWhere: Prisma.OrderWhereInput = { OR: [{ userId: id }, ...(u.status !== "closed" ? [{ customerEmail: email }] : [])] };
  const bookingWhere: Prisma.BookingWhereInput = { OR: [{ userId: id }, ...(u.status !== "closed" ? [{ email }] : [])] };
  // "lte", not "lt": an order and its points can share the same moment; the page dedupes by `key`.
  const older = before ? { createdAt: { lte: before } } : {};
  const seen = new Set((sp.get("seen") ?? "").split(",").filter(Boolean).slice(0, 50)); // keys at the boundary time, already shown
  const take = PAGE + 1 + seen.size;
  const want = (t: string) => tab === "all" || tab === t;

  const [orders, bookings, points, balance] = await Promise.all([
    want("orders") ? prisma.order.findMany({ where: { AND: [orderWhere, older] }, include: { lines: true }, orderBy: { createdAt: "desc" }, take }) : [],
    want("bookings") ? prisma.booking.findMany({ where: { AND: [bookingWhere, older] }, orderBy: { createdAt: "desc" }, take }) : [],
    want("points") ? prisma.pointsEntry.findMany({ where: { userId: id, ...older }, orderBy: { createdAt: "desc" }, take }) : [],
    want("balance") ? prisma.balanceEntry.findMany({ where: { userId: id, ...older }, orderBy: { createdAt: "desc" }, take }) : [],
  ]);

  const items = [
    ...orders.map((o) => ({ kind: "order" as const, key: `o:${o.id}`, at: o.createdAt.toISOString(), order: { ...adminOrder(o), guest: o.userId !== id } })),
    ...bookings.map((b) => ({ kind: "booking" as const, key: `b:${b.id}`, at: b.createdAt.toISOString(), booking: { id: b.id, date: b.date, time: b.time, party: b.party, status: b.status, occasion: b.occasion, notes: b.notes, guest: b.userId !== id } })),
    ...points.map((p) => ({ kind: "points" as const, key: `p:${p.id}`, at: p.createdAt.toISOString(), points: { delta: p.delta, status: p.status, label: POINTS_LABEL[p.reason] ?? p.reason, orderId: p.orderId } })),
    ...balance.map((e) => ({ kind: "balance" as const, key: `m:${e.id}`, at: e.createdAt.toISOString(), balance: { label: entryLabel(e), amount: toPounds(e.amountPence), after: toPounds(e.balanceAfterPence), by: e.staffEmail } })),
  ].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const fresh = items.filter((i) => !seen.has(i.key));
  const page = fresh.slice(0, PAGE);
  const more = fresh.length > PAGE;

  // The customer's summary and how many of each there are (first page only).
  let summary = null;
  if (!before) {
    const [nOrders, nBookings, nPoints, nBalance, spent, cancelled] = await Promise.all([
      prisma.order.count({ where: orderWhere }),
      prisma.booking.count({ where: bookingWhere }),
      prisma.pointsEntry.count({ where: { userId: id } }),
      prisma.balanceEntry.count({ where: { userId: id } }),
      prisma.order.aggregate({ where: { AND: [orderWhere, { status: { not: "cancelled" } }] }, _sum: { total: true } }),
      prisma.order.count({ where: { AND: [orderWhere, { status: "cancelled" }] } }),
    ]);
    summary = {
      id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, joined: u.createdAt, points: u.points,
      marketingOptIn: u.marketingOptIn, balanceStatus: balanceStatus(u), balance: toPounds(u.balancePence),
      spend: Math.round((spent._sum.total ?? 0) * 100) / 100, cancelled,
      counts: { orders: nOrders, bookings: nBookings, points: nPoints, balance: nBalance, all: nOrders + nBookings + nPoints + nBalance },
    };
  }
  return NextResponse.json({ items: page, next: more ? page[page.length - 1].at : null, summary });
}
