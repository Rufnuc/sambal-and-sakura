import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { staffFor } from "@/server/auth";
import { adminOrder } from "@/server/admin-view";
import { cleanQuery, nameVariants } from "@/server/sanitize";
import { phoneKey } from "@/server/phone";
import { ukToUtc, addDays, isRealDate } from "@/server/order-time";

// Order history for staff with Orders access: any date range (UK days) or all time, any status,
// optional search, newest first, 100 at a time ("Load older" passes `before`). ?format=csv downloads
// every matching order as a spreadsheet. The live Orders screen keeps its own small, fast feed.

const PAGE = 100;
const STATUSES = new Set(["received", "preparing", "out-for-delivery", "ready-for-collection", "completed", "cancelled"]);

function filters(sp: URLSearchParams): Prisma.OrderWhereInput {
  const from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  const status = sp.get("status") ?? "all";
  const q = cleanQuery(sp.get("q"));
  const and: Prisma.OrderWhereInput[] = [];
  const created: Prisma.DateTimeFilter = {};
  if (isRealDate(from)) created.gte = ukToUtc(from, "00:00");
  if (isRealDate(to)) created.lt = ukToUtc(addDays(to, 1), "00:00");
  if (created.gte || created.lt) and.push({ createdAt: created });
  if (STATUSES.has(status)) and.push({ status });
  else if (status === "active") and.push({ status: { notIn: ["completed", "cancelled"] } });
  if (q) and.push({ OR: [
    { id: { contains: q.toUpperCase() } },
    ...(phoneKey(q).length >= 3 ? [{ customerPhone: { contains: phoneKey(q) } }] : []),
    ...nameVariants(q).map((n) => ({ customerName: { contains: n } })),
    { customerEmail: { contains: q.toLowerCase() } },
    { postcode: { contains: q.toUpperCase() } },
  ] });
  return and.length ? { AND: and } : {};
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // never let a spreadsheet run a formula from customer text
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  if (!(await staffFor("orders"))) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const where = filters(sp);

  if (sp.get("format") === "csv") {
    const head = ["Order", "Placed (UK)", "Status", "Type", "Customer", "Phone", "Email", "Postcode", "Items", "Food", "Delivery", "Discount", "Total", "Paid from balance", "Payment", "Cancelled by", "Cancel reason"];
    const rows: string[] = [head.join(",")];
    let cursor: string | undefined;
    for (;;) { // in batches, so a big download never loads everything at once
      const batch = await prisma.order.findMany({ where, include: { lines: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1000, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
      for (const o of batch) {
        rows.push([
          o.id, o.createdAt.toLocaleString("en-GB", { timeZone: "Europe/London" }), o.status, o.fulfilment, o.customerName, o.customerPhone, o.customerEmail, o.postcode,
          o.lines.map((l) => `${l.qty} x ${l.name}`).join("; "), o.subtotal, o.deliveryFee, o.discount, o.total, o.balancePaid, o.paymentMethod,
          o.status === "cancelled" ? (o.cancelKind === "customer" ? "customer" : o.cancelKind === "no-show" ? "not collected" : "restaurant") : "", o.cancelReason,
        ].map(csvCell).join(","));
      }
      if (batch.length < 1000) break;
      cursor = batch[batch.length - 1].id;
    }
    const name = `orders-${sp.get("from") || "start"}-to-${sp.get("to") || "today"}.csv`.replace(/[^\w.-]/g, "");
    return new Response("﻿" + rows.join("\r\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
    });
  }

  const before = sp.get("before");
  const beforeDate = before ? new Date(before) : null;
  const pageWhere: Prisma.OrderWhereInput = beforeDate && !isNaN(+beforeDate) ? { AND: [where, { createdAt: { lt: beforeDate } }] } : where;
  const [orders, summary, cancelled] = await Promise.all([
    prisma.order.findMany({ where: pageWhere, include: { lines: true }, orderBy: { createdAt: "desc" }, take: PAGE + 1 }),
    // Totals for the whole range (first page only).
    before ? null : prisma.order.aggregate({ where: { AND: [where, { status: { not: "cancelled" } }] }, _count: true, _sum: { total: true } }),
    before ? null : prisma.order.count({ where: { AND: [where, { status: "cancelled" }] } }),
  ]);
  const more = orders.length > PAGE;
  const page = orders.slice(0, PAGE);
  return NextResponse.json({
    orders: page.map(adminOrder),
    next: more ? page[page.length - 1].createdAt.toISOString() : null,
    summary: summary ? { orders: summary._count, sales: Math.round((summary._sum.total ?? 0) * 100) / 100, cancelled } : null,
  });
}
