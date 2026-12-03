"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2, Printer, Search, UserRound, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatCard, SectionCard, OrderStatusPill } from "@/components/admin/ui";
import { fetchOrderHistory, orderHistoryCsvUrl, type OrderHistoryQuery } from "@/lib/admin/api";
import type { PlacedOrder } from "@/lib/order";
import { gbp } from "@/lib/format";
import { cn } from "@/lib/utils";

// Every order ever placed: pick any date range (or all time), a status and/or search, then
// "Load older" as far back as you like, or download the lot as a spreadsheet.

/** Today's date in the UK as YYYY-MM-DD. */
export const ukToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
export const shiftDay = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
};

export type RangeId = "today" | "7" | "30" | "month" | "last-month" | "year" | "all" | "custom";
export const RANGES: { id: RangeId; label: string }[] = [
  { id: "today", label: "Today" }, { id: "7", label: "Last 7 days" }, { id: "30", label: "Last 30 days" },
  { id: "month", label: "This month" }, { id: "last-month", label: "Last month" }, { id: "year", label: "This year" },
  { id: "all", label: "All time" }, { id: "custom", label: "Choose dates" },
];
export function rangeDates(id: RangeId, custom: { from: string; to: string }): { from: string; to: string } {
  const t = ukToday();
  switch (id) {
    case "today": return { from: t, to: t };
    case "7": return { from: shiftDay(t, -6), to: t };
    case "30": return { from: shiftDay(t, -29), to: t };
    case "month": return { from: `${t.slice(0, 7)}-01`, to: t };
    case "last-month": { const end = shiftDay(`${t.slice(0, 7)}-01`, -1); return { from: `${end.slice(0, 7)}-01`, to: end }; }
    case "year": return { from: `${t.slice(0, 4)}-01-01`, to: t };
    case "all": return { from: "", to: "" };
    case "custom": return custom;
  }
}

const STATUS: { id: string; label: string }[] = [
  { id: "all", label: "All" }, { id: "active", label: "Not finished" }, { id: "completed", label: "Completed" }, { id: "cancelled", label: "Cancelled" },
];

export const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const cancelledBy = (k?: string) => (k === "customer" ? "Cancelled by the customer" : k === "no-show" ? "Cancelled: not collected / no answer" : "Cancelled by the restaurant");

/** One order in full (read-only): items, money, customer, and who cancelled it and why. */
export function OrderDetailBody({ o, showCustomerLink = true }: { o: PlacedOrder; showCustomerLink?: boolean }) {
  const cancelled = o.status === "cancelled";
  return (
    <div className="flex flex-col gap-3 text-sm">
      {cancelled && (
        <div className="rounded-xl border-2 border-sambal bg-sambal/10 p-3">
          <p className="flex items-center gap-2 font-display text-lg font-bold text-sambal"><XCircle className="size-5" /> CANCELLED</p>
          <p className="mt-1">{cancelledBy(o.cancelKind)}{o.cancelledAt ? ` on ${whenText(o.cancelledAt)}` : ""}.</p>
          {o.cancelReason && <p className="mt-1"><span className="text-muted-foreground">Reason: </span>{o.cancelReason.replace(/^Customer: /, "")}</p>}
          {(o.balancePaid ?? 0) > 0 && <p className="mt-1 text-jade">{gbp(o.balancePaid ?? 0)} went back onto the customer&apos;s prepaid balance.</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <OrderStatusPill status={o.status} />
        <span className="text-muted-foreground">{o.fulfilment === "delivery" ? "Delivery" : "Collection"} · placed {whenText(o.createdAt)}</span>
      </div>
      <div className="rounded-lg bg-muted/50 p-3">
        <p className="font-semibold">{o.customer.name}</p>
        <p>{o.customer.phone}{o.customer.email ? ` · ${o.customer.email}` : ""}</p>
        {o.customer.address && <p>{o.customer.address}{o.customer.postcode ? `, ${o.customer.postcode}` : ""}</p>}
        {o.customer.notes && <p className="mt-1 text-muted-foreground">Note: {o.customer.notes}</p>}
        {showCustomerLink && o.customer.userId && (
          <Link href={`/admin/customers?open=${encodeURIComponent(o.customer.userId)}`} className="mt-2 inline-flex items-center gap-1 text-xs font-medium underline"><UserRound className="size-3.5" /> See this customer&apos;s full record</Link>
        )}
      </div>
      <ul className={cn("divide-y divide-border", cancelled && "text-muted-foreground line-through decoration-sambal/40")}>
        {o.lines.map((l) => (
          <li key={l.lineId} className="flex justify-between gap-3 py-1.5">
            <span>{l.qty} × {l.name}{l.modifiers.length ? <span className="block text-xs text-muted-foreground">{l.modifiers.map((m) => m.label).join(", ")}</span> : null}</span>
            <span className="tabular-nums">{gbp(l.unitPrice * l.qty)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-0.5">
        <div className="flex justify-between"><dt className="text-muted-foreground">Food</dt><dd>{gbp(o.subtotal)}</dd></div>
        {o.deliveryFee > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Delivery</dt><dd>{gbp(o.deliveryFee)}</dd></div>}
        {o.discount > 0 && <div className="flex justify-between text-jade"><dt>Discount{o.voucherCode ? ` (${o.voucherCode})` : ""}</dt><dd>− {gbp(o.discount)}</dd></div>}
        <div className="flex justify-between border-t border-border pt-1 font-semibold"><dt>Total</dt><dd>{gbp(o.total)}</dd></div>
        {(o.balancePaid ?? 0) > 0 && <div className="flex justify-between text-jade"><dt>Paid from prepaid balance</dt><dd>{gbp(o.balancePaid ?? 0)}</dd></div>}
        <div className="flex justify-between text-muted-foreground"><dt>Payment</dt><dd>{o.paymentMethod === "wechat" ? `WeChat Pay (${o.paymentStatus})` : o.paymentMethod === "balance" ? "Prepaid balance" : "Cash"}</dd></div>
      </dl>
      <Button asChild variant="outline" size="sm" className="h-9 w-fit gap-1.5">
        <a href={`/print/order/${encodeURIComponent(o.id)}?copy=${cancelled ? "cancel" : "receipt"}`} target="_blank" rel="noopener"><Printer className="size-4" /> {cancelled ? "Print cancelled slip" : "Print receipt"}</a>
      </Button>
    </div>
  );
}

export function OrderHistory() {
  const [range, setRange] = useState<RangeId>("30");
  const [custom, setCustom] = useState(() => ({ from: shiftDay(ukToday(), -29), to: ukToday() }));
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [orders, setOrders] = useState<PlacedOrder[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ orders: number; sales: number; cancelled: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<PlacedOrder | null>(null);

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const { from, to } = rangeDates(range, custom);
  const query: OrderHistoryQuery = { from, to, status, q };

  // Load the first page whenever the range, status or search changes; "Load older" adds the next page.
  const key = JSON.stringify(query);
  useEffect(() => {
    let live = true;
    const q0 = JSON.parse(key) as OrderHistoryQuery;
    void fetchOrderHistory(q0, null).then((page) => {
      if (!live) return;
      setLoading(false);
      if (!page) { setFailed(true); return; }
      setFailed(false); setOrders(page.orders); setNext(page.next); setSummary(page.summary);
    });
    return () => { live = false; };
  }, [key]);
  const reload = (k: string) => { setLoading(true); setFailed(false); setOrders([]); setNext(null); return k; };
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) setLastKey(reload(key)); // show "Loading…" straight away when filters change

  async function loadOlder() {
    if (!next) return;
    setLoading(true);
    const page = await fetchOrderHistory(query, next);
    setLoading(false);
    if (!page) { setFailed(true); return; }
    setOrders((cur) => [...cur, ...page.orders]);
    setNext(page.next);
  }

  const rangeText = !from && !to ? "all time" : from === to ? from : `${from || "the start"} to ${to || "today"}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/admin/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Live orders</Link>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Order history</h1>
          <p className="text-muted-foreground">Every order, as far back as you like. Showing {rangeText}.</p>
        </div>
        <Button asChild variant="outline" className="h-10 gap-1.5"><a href={orderHistoryCsvUrl(query)}><Download className="size-4" /> Download spreadsheet</a></Button>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <button key={r.id} onClick={() => setRange(r.id)} className={cn("rounded-full border px-3.5 py-1.5 text-sm font-medium transition", range === r.id ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted")}>{r.label}</button>
          ))}
        </div>
        {range === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1.5">From <Input type="date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 w-40" /></label>
            <label className="flex items-center gap-1.5">To <Input type="date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 w-40" /></label>
            <span className="text-xs text-muted-foreground">Leave one empty for no limit on that side.</span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS.map((s) => (
            <button key={s.id} onClick={() => setStatus(s.id)} className={cn("rounded-full border px-3.5 py-1.5 text-sm font-medium transition", status === s.id ? (s.id === "cancelled" ? "border-sambal bg-sambal text-white" : "border-foreground bg-foreground text-background") : "border-border hover:bg-muted")}>{s.label}</button>
          ))}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order no., name, phone, email or postcode" aria-label="Search orders" className="h-9 w-72 pl-8" />
          </div>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Orders (not cancelled)" value={summary.orders.toLocaleString()} accent="gold" />
          <StatCard label="Sales (not cancelled)" value={gbp(summary.sales)} accent="jade" />
          <StatCard label="Cancelled" value={summary.cancelled.toLocaleString()} accent="sambal" />
        </div>
      )}

      <SectionCard>
        {failed && <p className="py-6 text-center text-sm text-sambal">Couldn&apos;t load orders. Check the connection and try again.</p>}
        {!failed && orders.length === 0 && !loading && <p className="py-10 text-center text-sm text-muted-foreground">No orders match.</p>}
        <ul className="divide-y divide-border">
          {orders.map((o) => (
            <li key={o.id}>
              <button onClick={() => setOpen(o)} className={cn("flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-1 py-2.5 text-left text-sm hover:bg-muted/50", o.status === "cancelled" && "bg-sambal/5")}>
                <span className="w-44 shrink-0 text-muted-foreground">{whenText(o.createdAt)}</span>
                <span className="w-24 shrink-0 font-mono font-semibold">{o.id}</span>
                <span className="min-w-32 flex-1">{o.customer.name}<span className="block text-xs text-muted-foreground">{o.fulfilment === "delivery" ? "Delivery" : "Collection"} · {o.lines.reduce((n, l) => n + l.qty, 0)} items</span></span>
                <OrderStatusPill status={o.status} />
                <span className={cn("w-20 text-right font-semibold tabular-nums", o.status === "cancelled" && "text-muted-foreground line-through")}>{gbp(o.total)}</span>
                {o.status === "cancelled" && <span className="w-full text-xs text-sambal">{cancelledBy(o.cancelKind)}{o.cancelReason ? `: ${o.cancelReason.replace(/^Customer: /, "")}` : ""}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-center gap-3 text-sm text-muted-foreground">
          {loading ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</span>
            : next ? <Button variant="outline" className="h-10" onClick={() => void loadOlder()}>Load older orders</Button>
            : orders.length > 0 ? <span>That&apos;s every order in this range ({orders.length.toLocaleString()}).</span> : null}
        </div>
      </SectionCard>

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-display">Order {open?.id}</DialogTitle></DialogHeader>
          {open && <OrderDetailBody o={open} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
