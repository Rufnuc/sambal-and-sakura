"use client";

import { useEffect, useState } from "react";
import type { OpenState } from "@/lib/hours";
import { openStateWithClosures } from "@/lib/closures";
import { useSiteContent } from "@/components/site-content-provider";
import { cn } from "@/lib/utils";

export function OpenStatus({ className, compact = false }: { className?: string; compact?: boolean }) {
  const [state, setState] = useState<OpenState | null>(null);
  const { business: { hours }, closures } = useSiteContent();

  useEffect(() => {
    const update = () => setState(openStateWithClosures(hours, closures)); // "Closed today" on holidays
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, [hours, closures]);

  if (!state) {
    return <span className={cn("inline-flex items-center gap-2 text-sm text-muted-foreground", className)} />;
  }

  return (
    <span className={cn("inline-flex items-center gap-2 text-sm font-medium", className)}>
      <span className="relative flex size-2.5">
        {state.open && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-jade opacity-70" />
        )}
        <span className={cn("relative inline-flex size-2.5 rounded-full", state.open ? "bg-jade" : "bg-current opacity-50")} />
      </span>
      <span className={state.open ? undefined : "opacity-70"}>
        {compact ? (state.open ? "Open now" : "Closed") : state.label}
      </span>
    </span>
  );
}
