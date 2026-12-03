"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Crown, Loader2, ShoppingBag, Star, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OrderStatusPill, BookingStatusPill } from "@/components/admin/ui";
import { OrderDetailBody, whenText, cancelledBy } from "@/components/admin/order-history";
import { normOrder, type RawOrder } from "@/lib/admin/api";
import { tierFor } from "@/lib/store/auth";
import type { PlacedOrder } from "@/lib/order";
import type { BookingStatus } from "@/lib/booking";
import { gbp } from "@/lib/format";
import { cn } from "@/lib/utils";

// A customer's whole record, as far back as it goes, in tabs: everything together, or just their
// orders, bookings, points or prepaid balance. Opened by clicking a customer in Admin -> Customers.

type Tab = "all" | "orders" | "bookings" | "points" | "balance";
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" }, { id: "orders", label: "Orders" }, { id: "bookings", label: "Bookings" },
  { id: "points", label: "Points" }, { id: "balance", label: "Prepaid balance" },
];

interface Summary {
  id: string; name: string; email: string; phone: string; status: string; joined: string; points: number; marketingOptIn: boolean;
  balanceStatus: string; balance: number; spend: number; cancelled: number;
  counts: Record<Tab, number>;
}
type Item =
  | { kind: "order"; key: string; at: string; order: PlacedOrder & { guest: boolean } }
  | { kind: "booking"; key: string; at: string; booking: { id: string; date: string; time: string; party: number; status: string; occasion: string | null; notes: string | null; guest: boolean } }
  | { kind: "points"; key: string; at: string; points: { delta: number; status: string; label: string; orderId: string | null } }
  | { kind: "balance"; key: string; at: string; balance: { label: string; amount: number; after: number; by: string | null } };

const niceDate = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function Row({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  const at = whenText(Date.parse(item.at));
  if (item.kind === "order") {
    const o = item.order, cancelled = o.status === "cancelled";
    return (
      <li className={cn("py-2", cancelled && "bg-sambal/5")}>
        <button onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-1 text-left text-sm" aria-expanded={open}>
          <ShoppingBag className="size-4 shrink-0 text-gold-ink" />
          <span className="font-mono font-semibold">{o.id}</span>
          <OrderStatusPill status={o.status} />
          <span className="text-muted-foreground">{at}{o.guest ? " · as a guest" : ""}</span>
          <span className={cn("ml-auto font-semibold tabular-nums", cancelled && "text-muted-foreground line-through")}>{gbp(o.total)}</span>
          <ChevronDown className={cn("size-4 transition", open && "rotate-180")} />
          {cancelled && <span className="w-full pl-7 text-xs text-sambal">{cancelledBy(o.cancelKind)}{o.cancelReason ? `: ${o.cancelReason.replace(/^Customer: /, "")}` : ""}</span>}
        </button>
        {open && <div className="mt-2 rounded-lg border border-border p-3"><OrderDetailBody o={o} showCustomerLink={false} /></div>}
      </li>
    );
  }
  if (item.kind === "booking") {
    const b = item.booking;
    return (
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 text-sm">
        <CalendarDays className="size-4 shrink-0 text-jade" />
        <span className="font-semibold">Table for {b.party}</span>
        <span>{niceDate(b.date)} at {b.time}</span>
        <BookingStatusPill status={b.status as BookingStatus} />
        <span className="ml-auto text-xs text-muted-foreground">Booked {at}{b.guest ? " · as a guest" : ""}</span>
        {(b.occasion || b.notes) && <span className="w-full pl-7 text-xs text-muted-foreground">{[b.occasion, b.notes].filter(Boolean).join(" · ")}</span>}
      </li>
    );
  }
  if (item.kind === "points") {
    const p = item.points;
    return (
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 text-sm">
        <Star className="size-4 shrink-0 text-gold-ink" />
        <span>{p.label}{p.orderId ? ` (${p.orderId})` : ""}</span>
        {p.status !== "confirmed" && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{p.status === "pending" ? "pending until the order is completed" : "reversed"}</span>}
        <span className="ml-auto text-xs text-muted-foreground">{at}</span>
        <span className={cn("w-16 text-right font-semibold tabular-nums", p.delta < 0 ? "text-sambal" : "text-jade", p.status === "reversed" && "line-through opacity-60")}>{p.delta > 0 ? "+" : ""}{p.delta}</span>
      </li>
    );
  }
  const m = item.balance;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 text-sm">
      <Wallet className="size-4 shrink-0 text-sakura" />
      <span>{m.label}</span>
      <span className="ml-auto text-xs text-muted-foreground">{at}{m.by ? ` · ${m.by}` : ""}</span>
      <span className={cn("w-20 text-right font-semibold tabular-nums", m.amount < 0 ? "text-sambal" : "text-jade")}>{m.amount > 0 ? "+" : ""}{gbp(m.amount)}</span>
      <span className="w-full pl-7 text-xs text-muted-foreground">Balance after: {gbp(m.after)}</span>
    </li>
  );
}

export function CustomerRecord({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("all");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (before: string | null, current: Item[]) => {
    if (!id) return;
    setLoading(true); setError("");
    const qs = new URLSearchParams({ tab });
    if (before) {
      qs.set("before", before);
      qs.set("seen", current.filter((i) => i.at === before).map((i) => i.key).join(","));
    }
    try {
      const r = await fetch(`/api/admin/customers/${encodeURIComponent(id)}/record?${qs}`, { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Couldn't load this customer.");
      type RawItem = Exclude<Item, { kind: "order" }> | { kind: "order"; key: string; at: string; order: RawOrder & { guest: boolean } };
      const page: Item[] = (d.items as RawItem[]).map((i) => (i.kind === "order" ? { ...i, order: { ...normOrder(i.order), guest: i.order.guest } } : i));
      setItems(before ? [...current, ...page] : page);
      setNext(d.next);
      if (d.summary) setSummary(d.summary);
    } catch (e) { setError((e as Error).message); }
    setLoading(false);
  }, [id, tab]);

  useEffect(() => { if (id) void load(null, []); }, [id, load]); // eslint-disable-line react-hooks/set-state-in-effect
  // Closing forgets this customer, so the next one opens on "All" with nothing left over.
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) { setShownId(id); if (!id) { setSummary(null); setItems([]); setTab("all"); } }

  const s = summary;
  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader><DialogTitle className="font-display text-2xl">{s?.name ?? "Customer"}</DialogTitle></DialogHeader>
        {s && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{s.email}</span><span>{s.phone}</span>
              <span>Joined {new Date(s.joined).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              {s.status !== "active" && <span className="font-semibold text-sambal">Account {s.status}</span>}
              {s.marketingOptIn && <span className="text-jade">Gets offers by email</span>}
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
              <div className="rounded-lg bg-muted/60 p-2"><p className="text-xs text-muted-foreground">Orders</p><p className="font-semibold">{s.counts.orders}</p></div>
              <div className="rounded-lg bg-muted/60 p-2"><p className="text-xs text-muted-foreground">Spent</p><p className="font-semibold">{gbp(s.spend)}</p></div>
              <div className="rounded-lg bg-muted/60 p-2"><p className="text-xs text-muted-foreground">Cancelled</p><p className={cn("font-semibold", s.cancelled > 0 && "text-sambal")}>{s.cancelled}</p></div>
              <div className="rounded-lg bg-muted/60 p-2"><p className="text-xs text-muted-foreground">Points</p><p className="flex items-center gap-1 font-semibold">{s.points.toLocaleString()} <Crown className="size-3 text-gold-ink" /><span className="text-xs font-normal">{tierFor(s.points).current.name}</span></p></div>
              <div className="rounded-lg bg-muted/60 p-2"><p className="text-xs text-muted-foreground">Prepaid balance</p><p className="font-semibold">{s.balanceStatus === "none" ? "Not offered" : gbp(s.balance)}</p></div>
            </div>

            <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                  className={cn("-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition", tab === t.id ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
                  {t.label} <span className="text-xs text-muted-foreground">({s.counts[t.id]})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="py-4 text-center text-sm text-sambal">{error}</p>}
        {!error && !loading && items.length === 0 && s && <p className="py-8 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
        <ul className="divide-y divide-border">{items.map((i) => <Row key={i.key} item={i} />)}</ul>
        <div className="flex justify-center py-2 text-sm text-muted-foreground">
          {loading ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</span>
            : next ? <Button variant="outline" className="h-10" onClick={() => void load(next, items)}>Load older</Button>
            : items.length > 0 ? <span>That&apos;s everything, back to the start.</span> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
