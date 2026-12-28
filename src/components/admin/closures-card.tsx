"use client";

import { useEffect, useState } from "react";
import { CalendarX, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SectionCard } from "@/components/admin/ui";
import { fetchSettings, saveSettings } from "@/lib/admin/api";
import { closureRange, closureDates, ukDateKey, MAX_CLOSURE_DAYS, MAX_NOTICE_DAYS, type Closure } from "@/lib/closures";
import { cn } from "@/lib/utils";

// Admin -> Settings: holidays and other days the restaurant is closed. On those days the website takes no
// online orders or bookings, says "Closed today", and shows customers a pop-up (optionally a few days before too).

const blank = { from: "", to: "", useDefault: true, message: "", when: "day" as "day" | "before", noticeDays: 3 };

export function ClosuresCard() {
  const [closures, setClosures] = useState<Closure[]>([]);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null); // id of the closure being changed
  const [defaultMsg, setDefaultMsg] = useState("");   // saved default pop-up message
  const [defaultDraft, setDefaultDraft] = useState(""); // what's in the box while editing it
  const today = ukDateKey();

  useEffect(() => { fetchSettings().then((s) => { setClosures(s.closures); setDefaultMsg(s.closureDefault); setDefaultDraft(s.closureDefault); }); }, []);

  async function saveDefault() {
    setBusy(true);
    try { const s = await saveSettings({ closureDefault: defaultDraft.trim() }); setDefaultMsg(s.closureDefault); setDefaultDraft(s.closureDefault); toast.success("Default message saved"); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  async function save(next: Closure[], done: string) {
    setBusy(true);
    try { const s = await saveSettings({ closures: next }); setClosures(s.closures); toast.success(done); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); }
  }

  async function submit() {
    const from = form.from, to = form.to || form.from;
    if (!from) return;
    if (to < from) { toast.error("The last closed day can't be before the first."); return; }
    if (closureDates({ from, to }).length > MAX_CLOSURE_DAYS) { toast.error(`At most ${MAX_CLOSURE_DAYS} days at a time.`); return; }
    const others = closures.filter((c) => c.id !== editing);
    if (others.some((c) => c.from <= to && from <= c.to)) { toast.error("Those dates overlap another closure you've added."); return; }
    const c: Closure = {
      id: editing ?? `c${Date.now().toString(36)}`, from, to, message: form.useDefault ? "" : form.message.trim(),
      noticeDays: form.when === "before" ? Math.min(MAX_NOTICE_DAYS, Math.max(1, Math.round(form.noticeDays) || 1)) : 0,
    };
    if (await save([...others, c], editing ? "Changes saved" : "Closed days saved. Customers will see the pop-up.")) { setForm(blank); setEditing(null); }
  }

  function edit(c: Closure) {
    setEditing(c.id);
    setForm({ from: c.from, to: c.to, useDefault: !c.message, message: c.message, when: c.noticeDays ? "before" : "day", noticeDays: c.noticeDays || 3 });
    document.getElementById("cl-from")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  const cancelEdit = () => { setEditing(null); setForm(blank); };

  async function remove(c: Closure) {
    if (!window.confirm(`Open again on ${closureRange(c, today)}?`)) return;
    await save(closures.filter((x) => x.id !== c.id), "Removed: those days are open again");
  }

  return (
    <SectionCard title="Closed days & holidays" action={<CalendarX className="size-5 text-sambal" />}>
      <p className="mb-4 text-sm text-muted-foreground">
        Add holidays or other days you&apos;re closed. On those days the website takes no online orders or table bookings, shows
        &ldquo;Closed today&rdquo; and gives customers a pop-up with your message.
      </p>

      {editing && <p className="mb-3 rounded-lg bg-gold/10 p-2 text-sm font-medium">Changing {closureRange(closures.find((c) => c.id === editing) ?? { from: form.from, to: form.to || form.from }, today)}: edit below, then Save changes.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="cl-from">First closed day</Label>
          <Input id="cl-from" type="date" min={editing ? undefined : today} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: form.to && form.to >= e.target.value ? form.to : e.target.value })} className="mt-1.5 h-11" /></div>
        <div><Label htmlFor="cl-to">Last closed day</Label>
          <Input id="cl-to" type="date" min={form.from || today} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className="mt-1.5 h-11" />
          <p className="mt-1 text-xs text-muted-foreground">Same as the first day if it&apos;s just one day.</p></div>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">Message for customers</legend>
          <div className="mt-2 flex flex-col gap-2 text-sm">
            <label className="flex items-start gap-2"><input type="radio" name="cl-msg-kind" className="mt-0.5 size-4" checked={form.useDefault} onChange={() => setForm({ ...form, useDefault: true })} />
              <span>Use the default message{defaultMsg ? <span className="block text-xs text-muted-foreground">&ldquo;{defaultMsg}&rdquo;</span> : <span className="block text-xs text-muted-foreground">(none set: only the dates and reopening day are shown)</span>}</span></label>
            <label className="flex items-center gap-2"><input type="radio" name="cl-msg-kind" className="size-4" checked={!form.useDefault}
              onChange={() => setForm({ ...form, useDefault: false, message: form.message || defaultMsg })} /> Write a message for these dates</label>
          </div>
          {!form.useDefault && <Textarea id="cl-msg" aria-label="Message for these dates" value={form.message} maxLength={400} onChange={(e) => setForm({ ...form, message: e.target.value })} className="mt-2 min-h-20"
            placeholder="e.g. We're closed for Christmas. Merry Christmas and thank you for your support this year!" />}
          <p className="mt-1 text-xs text-muted-foreground">The dates and the day you reopen are added for you.</p>
        </fieldset>
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">When should customers see the pop-up?</legend>
          <div className="mt-2 flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="cl-when" className="size-4" checked={form.when === "day"} onChange={() => setForm({ ...form, when: "day" })} /> Only on the closed days</label>
            <label className="flex flex-wrap items-center gap-2"><input type="radio" name="cl-when" className="size-4" checked={form.when === "before"} onChange={() => setForm({ ...form, when: "before" })} />
              On the closed days, and from
              <Input type="number" min={1} max={MAX_NOTICE_DAYS} value={form.noticeDays} onFocus={() => setForm((f) => ({ ...f, when: "before" }))}
                onChange={(e) => setForm({ ...form, when: "before", noticeDays: Number(e.target.value) })} className="h-9 w-16" aria-label="Days before" />
              days before</label>
          </div>
        </fieldset>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button className="h-11 gap-1.5" onClick={() => void submit()} disabled={!form.from || busy}>
          {editing ? <><Save className="size-4" /> Save changes</> : <><Plus className="size-4" /> Add closed days</>}
        </Button>
        {editing && <Button variant="ghost" className="h-11" onClick={cancelEdit} disabled={busy}>Cancel</Button>}
      </div>

      {closures.length > 0 ? (
        <ul className="mt-5 divide-y divide-border rounded-lg border border-border">
          {closures.map((c) => {
            const ended = c.to < today, now = c.from <= today && today <= c.to;
            return (
              <li key={c.id} className={cn("flex items-start gap-1 p-3 text-sm", ended && "opacity-60", editing === c.id && "bg-gold/10")}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {closureRange(c, today)}
                    {now && <span className="ml-2 rounded-full bg-sambal/10 px-2 py-0.5 text-xs text-sambal">Closed now</span>}
                    {ended && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs">Finished</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">Pop-up: {c.noticeDays ? `from ${c.noticeDays} day${c.noticeDays === 1 ? "" : "s"} before` : "only on the closed days"}</p>
                  {c.message ? <p className="mt-1 whitespace-pre-line text-muted-foreground">&ldquo;{c.message}&rdquo;</p>
                    : <p className="mt-1 text-xs text-muted-foreground">Message: the default one</p>}
                </div>
                <button aria-label={`Change ${closureRange(c, today)}`} disabled={busy} onClick={() => edit(c)} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"><Pencil className="size-4" /></button>
                <button aria-label={`Remove ${closureRange(c, today)}`} disabled={busy} onClick={() => void remove(c)} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-sambal"><Trash2 className="size-4" /></button>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-4 text-sm text-muted-foreground">No closed days added.</p>}

      <div className="mt-6 border-t border-border pt-4">
        <Label htmlFor="cl-default" className="text-sm font-medium">Default message</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">Shown in the pop-up for any closed days where you haven&apos;t written a message of their own.</p>
        <Textarea id="cl-default" value={defaultDraft} maxLength={400} onChange={(e) => setDefaultDraft(e.target.value)} className="mt-2 min-h-20"
          placeholder="e.g. We're taking a short break. Thank you for your support, and we look forward to seeing you soon!" />
        {defaultDraft.trim() !== defaultMsg && (
          <div className="mt-2 flex gap-2">
            <Button className="h-10 gap-1.5" onClick={() => void saveDefault()} disabled={busy}><Save className="size-4" /> Save default message</Button>
            <Button variant="ghost" className="h-10" onClick={() => setDefaultDraft(defaultMsg)} disabled={busy}>Cancel</Button>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
