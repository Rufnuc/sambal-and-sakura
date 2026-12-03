import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/server/db";
import { currentUser, staffFor } from "@/server/auth";
import { RESTAURANT } from "@/lib/data/site";
import { AutoPrint } from "@/components/print/auto-print";

// Rendered on every request.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Booking ticket", robots: { index: false, follow: false } };

// A table booking as a printed slip (the "Windows printer" / computer-printer route; the USB and
// Bluetooth routes print the same ticket directly). ?copy=new (default) | cancel. ?embed=1: printed by the
// admin's print station itself (no toolbar, no print window of its own).
export default async function BookingTicketPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ copy?: string; embed?: string }> }) {
  if (!(await currentUser())) redirect("/staff/login");
  if (!(await staffFor("orders")) && !(await staffFor("bookings"))) redirect("/admin");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const b = await prisma.booking.findUnique({ where: { id } });
  if (!b) notFound();
  const cancel = sp.copy === "cancel";
  const day = new Date(`${b.date}T12:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => day.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" }).replace(/,/g, "");
  const at = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="mx-auto max-w-[72mm] bg-white p-4 font-mono text-[13px] leading-snug text-black print:mx-0 print:w-[72mm] print:max-w-[72mm] print:p-0">
      <style>{"@page { margin: 0; }"}</style>
      {sp.embed !== "1" && <AutoPrint />}
      <div className="border-4 border-black py-1 text-center text-xl font-extrabold">{/* borders, not a black fill: browsers skip backgrounds when printing */}
        {cancel ? "BOOKING CANCELLED" : b.status === "waitlist" ? "WAITLIST REQUEST" : "NEW BOOKING"}
      </div>
      {cancel && <p className="mt-1 text-center font-bold">FREE THE TABLE</p>}
      <div className="mt-2 text-center">
        <p className="text-2xl font-extrabold uppercase">{fmt({ weekday: "short", day: "numeric", month: "short" })}</p>
        <p className="text-5xl font-extrabold leading-none">{b.time}</p>
        <p className="text-[11px] uppercase">{fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
      </div>
      <div className="my-2 border-t-4 border-black" />
      <p className="text-2xl font-extrabold">Table for {b.party}</p>
      {b.tableId && <p>Table: {b.tableId}</p>}
      <p className="font-bold">{b.name}</p>
      <p>Tel {b.phone}</p>
      {b.requiresCall && !cancel && <p className="mt-2 border-2 border-black p-1 font-bold">LARGE PARTY: CALL TO CONFIRM AND TAKE THE DEPOSIT</p>}
      {b.status === "waitlist" && !cancel && <p className="mt-2 border-2 border-black p-1 font-bold">WAITLIST: call to confirm if a table becomes free.</p>}
      {([["Occasion", b.occasion], ["Dietary / allergies", b.dietary], ["Notes", b.notes]] as const).filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className="mt-2 border-t border-dashed border-black pt-1"><p className="font-bold">{k}:</p><p>{v}</p></div>
      ))}
      <div className="my-2 border-t-4 border-black" />
      <div className="text-center text-[11px]">
        <p>Ref {b.id}</p>
        <p>Booked {at(b.createdAt)}</p>
        {cancel && b.customerCancelledAt && <p>Cancelled by the customer {at(b.customerCancelledAt)}</p>}
        <p className="font-bold">{RESTAURANT.name}</p>
      </div>
    </div>
  );
}
