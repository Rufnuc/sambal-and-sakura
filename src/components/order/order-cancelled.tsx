import Link from "next/link";
import { Phone, UtensilsCrossed, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { gbp } from "@/lib/format";

export interface CancelledInfo {
  id: string; firstName: string; total: number;
  cancelKind: string | null; cancelReason: string | null; cancelledAt: string | null;
  paymentMethod: string; paymentStatus: string; balancePaid: number;
}

/**
 * The customer's "Order cancelled" screen: the counterpart of "Order confirmed!", shown on the
 * confirmation page and the tracking page as soon as the order is cancelled, with the reason.
 */
export function OrderCancelled({ o, phone }: { o: CancelledInfo; phone: string }) {
  const who = o.cancelKind === "customer" ? "You cancelled this order."
    : o.cancelKind === "no-show" ? "We cancelled this order because it wasn't collected or we couldn't reach you."
    : "We're sorry: the restaurant had to cancel this order.";
  const when = o.cancelledAt ? new Date(o.cancelledAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;
  const money = o.paymentStatus === "paid" && o.paymentMethod === "wechat"
    ? `You paid ${gbp(o.total)} by WeChat Pay: we'll refund it in full.`
    : o.balancePaid > 0
      ? `The ${gbp(o.balancePaid)} taken from your prepaid balance has been put back. Nothing else is owed.`
      : "You haven't been charged, and there's nothing to pay.";
  const tel = `tel:${phone.replace(/[^\d+]/g, "")}`;
  return (
    <div className="text-center">
      <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-sambal/15 text-sambal">
        <XCircle className="size-9" />
      </div>
      <h2 className="mt-5 font-display text-4xl font-extrabold tracking-tight">Order cancelled</h2>
      <p className="mt-2 text-muted-foreground">
        Sorry <span className="notranslate" translate="no">{o.firstName}</span>, your order <span className="font-semibold text-foreground notranslate" translate="no">{o.id}</span> has been cancelled{when ? ` (${when})` : ""}.
      </p>
      <div className="mt-6 rounded-2xl border border-sambal/30 bg-sambal/5 p-5 text-left">
        <p className="font-semibold">{who}</p>
        {o.cancelReason && (
          <p className="mt-2 rounded-lg bg-background px-3 py-2 text-sm"><span className="text-muted-foreground">Reason: </span>{o.cancelReason}</p>
        )}
        <p className="mt-3 text-sm">{money}</p>
        <p className="mt-1 text-sm text-muted-foreground">Any points or voucher from this order have been sorted out on your account.</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button asChild className="h-12 gap-2 px-6"><Link href="/menu"><UtensilsCrossed className="size-4" /> Order again</Link></Button>
        <Button asChild variant="outline" className="h-12 gap-2 px-6"><a href={tel}><Phone className="size-4" /> Call {phone}</a></Button>
      </div>
    </div>
  );
}
