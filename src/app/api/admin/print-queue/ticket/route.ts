import { NextResponse } from "next/server";
import { staffFor } from "@/server/auth";
import { ticketBytes, sampleTicketBytes, receiptBytes, bookingTicketBytes } from "@/server/print";

// ESC/POS bytes for the tablet printer: ?test=1 (sample ticket, &receipt=0 without the customer copy) or
// ?orderId=…&kind=order|cancel|receipt (reprint; "receipt" = just the customer copy).
// ?bookingId=…&kind=new|cancel reprints a table booking ticket. Doesn't change the print status.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const allowed = (await staffFor("orders")) ?? (sp.has("bookingId") ? await staffFor("bookings") : null);
  if (!allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (sp.get("test") === "1") return NextResponse.json({ bytes: (await sampleTicketBytes(sp.get("receipt") !== "0")).toString("base64") });
  const bookingId = sp.get("bookingId");
  if (bookingId !== null) {
    if (!/^[A-Za-z0-9-]{1,40}$/.test(bookingId)) return NextResponse.json({ error: "Invalid booking." }, { status: 400 });
    const bytes = await bookingTicketBytes(bookingId, sp.get("kind") === "cancel" ? "cancel" : "new");
    return bytes ? NextResponse.json({ bytes: bytes.toString("base64") }) : NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }
  const id = sp.get("orderId") ?? "";
  const kind = sp.get("kind") === "cancel" ? "cancel" : sp.get("kind") === "receipt" ? "receipt" : "order";
  if (!/^[A-Za-z0-9-]{1,40}$/.test(id)) return NextResponse.json({ error: "Invalid order." }, { status: 400 });
  const bytes = kind === "receipt" ? await receiptBytes(id) : await ticketBytes(id, kind, { reprint: kind === "order" });
  return bytes ? NextResponse.json({ bytes: bytes.toString("base64") }) : NextResponse.json({ error: "Order not found." }, { status: 404 });
}
