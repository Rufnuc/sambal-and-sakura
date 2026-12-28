"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSiteContent } from "@/components/site-content-provider";
import { closureNotice, closureRange, reopensOn, ukDateKey, type Closure } from "@/lib/closures";

// The pop-up customers see on holidays / closed days set in Admin -> Settings (and, if the owner chose,
// for a few days before). Shown once a day per closure on each device, so it doesn't nag.

const SEEN_KEY = "ss_closure_seen";

export function ClosurePopup() {
  const { business: { hours }, closures } = useSiteContent();
  const [shown, setShown] = useState<{ closure: Closure; kind: "closed" | "soon"; today: string; key: string } | null>(null);

  useEffect(() => {
    const today = ukDateKey();
    const n = closureNotice(closures, today);
    if (!n) return;
    const key = `${n.closure.id}:${n.kind}:${today}`;
    try { if (localStorage.getItem(SEEN_KEY) === key) return; } catch { /* private browsing: just show it */ }
    setShown({ ...n, today, key }); // eslint-disable-line react-hooks/set-state-in-effect
  }, [closures]);

  if (!shown) return null;
  const { closure: c, kind, today } = shown;
  const back = reopensOn(c, closures, hours);
  const backText = back ? closureRange({ from: back, to: back }, today) : null;
  const close = () => { try { localStorage.setItem(SEEN_KEY, shown.key); } catch { /* ignore */ } setShown(null); };

  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="mx-auto mb-1 grid size-12 place-items-center rounded-full bg-sambal/10 text-sambal"><CalendarX className="size-6" /></span>
          <DialogTitle className="text-center font-display text-2xl">{kind === "closed" ? "We're closed today" : "Heads up: we'll be closed"}</DialogTitle>
          <DialogDescription className="text-center text-base font-semibold text-foreground">
            {kind === "closed" && c.from === c.to ? closureRange(c, today) : `Closed ${closureRange(c, today)}`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-center text-sm text-muted-foreground">
          {c.message && <p className="whitespace-pre-line text-foreground">{c.message}</p>}
          {backText && <p>We&apos;ll be back on <strong className="text-foreground">{backText}</strong>.</p>}
          <p>{kind === "closed" ? "You can still order or book a table for when we're back." : "Until then, you can order and book as usual."}</p>
        </div>
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button variant="outline" className="h-11" onClick={close}>OK</Button>
          <Button asChild className="h-11" onClick={close}>
            {kind === "closed" ? <Link href="/book">Book for another day</Link> : <Link href="/order">Order now</Link>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
