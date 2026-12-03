"use client";

import { useEffect, useRef, useState } from "react";
import { ImageUp, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SectionCard } from "@/components/admin/ui";

// The owner's own logo. The picture is prepared here in the browser: a PNG for the website, icons and
// emails, and a black-and-white copy for the kitchen printer's customer receipt (previewed before saving).

interface Logo { v: string; showName: boolean; iconBg: string; width: number; height: number }
interface Prepared { png: string; img: HTMLImageElement; w: number; h: number }

const MAX_FILE = 5 * 1024 * 1024;
const MAIN_SIDE = 512;             // longest side of the stored logo
const RECEIPT_W = 384, RECEIPT_H = 192; // dots on the receipt (paper is 576 wide)

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => fail(new Error("That file isn't a picture this browser can open. Use a PNG or JPG."));
  img.src = src;
});
const natural = (img: HTMLImageElement) => ({ w: img.naturalWidth || 512, h: img.naturalHeight || 512 });

/** Black-and-white copy for the receipt printer: 1 bit per dot, rows padded to whole bytes. */
function receiptBitmap(img: HTMLImageElement, darkness: number, preview?: HTMLCanvasElement | null) {
  const { w: nw, h: nh } = natural(img);
  const scale = Math.min(RECEIPT_W / nw, RECEIPT_H / nh, 1.5);
  const dw = Math.max(1, Math.round(nw * scale)), height = Math.max(1, Math.round(nh * scale));
  const width = Math.ceil(dw / 8) * 8;
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, width, height);
  g.drawImage(img, Math.floor((width - dw) / 2), 0, dw, height);
  const px = g.getImageData(0, 0, width, height).data;
  const row = width / 8, bytes = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    if (lum < darkness) bytes[y * row + (x >> 3)] |= 0x80 >> (x & 7);
  }
  if (preview) {
    preview.width = width; preview.height = height;
    const pg = preview.getContext("2d")!, out = pg.createImageData(width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const on = bytes[y * row + (x >> 3)] & (0x80 >> (x & 7)), i = (y * width + x) * 4;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = on ? 0 : 255; out.data[i + 3] = 255;
    }
    pg.putImageData(out, 0, 0);
  }
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return { width, height, bits: btoa(bin) };
}

async function prepare(file: File): Promise<Prepared> {
  if (file.size > MAX_FILE) throw new Error("That picture is over 5 MB. Use a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const { w: nw, h: nh } = natural(img);
    const scale = Math.min(1, MAIN_SIDE / Math.max(nw, nh));
    const w = Math.max(16, Math.round(nw * scale)), h = Math.max(16, Math.round(nh * scale));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(img, 0, 0, w, h);
    const dataUrl = c.toDataURL("image/png");
    return { png: dataUrl.slice(dataUrl.indexOf(",") + 1), img: await loadImage(dataUrl), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogoCard() {
  const [logo, setLogo] = useState<Logo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [owner, setOwner] = useState(true); // staff (not the owner) don't see this card
  const [picked, setPicked] = useState<Prepared | null>(null);
  const [showName, setShowName] = useState(true);
  const [iconBg, setIconBg] = useState("#ffffff");
  const [darkness, setDarkness] = useState(150);
  const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/admin/logo").then((r) => { if (r.status === 403) setOwner(false); return r.ok ? r.json() : null; }).then((j: { logo: Logo | null } | null) => {
      if (j?.logo) { setLogo(j.logo); setShowName(j.logo.showName); setIconBg(j.logo.iconBg); }
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  // Redraw the receipt preview whenever the picture or the darkness changes.
  useEffect(() => { if (picked) receiptBitmap(picked.img, darkness, preview.current); }, [picked, darkness]);

  async function pick(file: File | undefined) {
    if (!file) return;
    try { setPicked(await prepare(file)); }
    catch (e) { toast.error((e as Error).message); }
    if (fileInput.current) fileInput.current.value = "";
  }

  async function call(method: "POST" | "PATCH" | "DELETE", body?: unknown) {
    setBusy(true);
    try {
      const r = await fetch("/api/admin/logo", { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Couldn't save the logo.");
      return j as { logo: Logo | null };
    } finally { setBusy(false); }
  }

  async function upload() {
    if (!picked) return;
    try {
      const j = await call("POST", { png: picked.png, receipt: receiptBitmap(picked.img, darkness), showName, iconBg });
      setLogo(j.logo); setPicked(null);
      toast.success("Logo saved. Reload any open pages to see it.");
    } catch (e) { toast.error((e as Error).message); }
  }

  async function saveOptions() {
    try { const j = await call("PATCH", { showName, iconBg }); setLogo(j.logo); toast.success("Saved"); }
    catch (e) { toast.error((e as Error).message); }
  }

  async function reset() {
    if (!window.confirm("Go back to the built-in logo everywhere?")) return;
    try { await call("DELETE"); setLogo(null); setPicked(null); setShowName(true); toast.success("Back to the built-in logo"); }
    catch (e) { toast.error((e as Error).message); }
  }

  if (!owner) return null;
  const current = logo ? `/brand/logo.png?v=${logo.v}` : null;
  const optionsChanged = logo && (logo.showName !== showName || logo.iconBg.toLowerCase() !== iconBg.toLowerCase());

  return (
    <SectionCard title="Logo" action={<ImageUp className="size-5 text-gold-ink" />}>
      <p className="mb-3 text-sm text-muted-foreground">
        Your logo shows at the top of the website and in the footer, in the admin, as the browser-tab and phone icon, at the top of
        emails and on the printed customer receipt. A PNG with a see-through background looks best.
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-20 place-items-center rounded-xl border border-border bg-background p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picked ? <img src={`data:image/png;base64,${picked.png}`} alt="New logo" className="max-h-full max-w-full object-contain" />
              // eslint-disable-next-line @next/next/no-img-element
              : current ? <img src={current} alt="Current logo" className="max-h-full max-w-full object-contain" />
              // eslint-disable-next-line @next/next/no-img-element
              : <img src="/logo-mark.svg" alt="Built-in logo" className="max-h-full max-w-full object-contain" />}
          </span>
          <span className="grid size-20 place-items-center rounded-xl border border-border bg-[#211d17] p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picked ? `data:image/png;base64,${picked.png}` : current ?? "/logo-mark.svg"} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        </div>
        <div className="text-sm">
          <p className="font-medium">{picked ? "New logo (not saved yet)" : logo ? "Your logo" : "Built-in logo"}</p>
          <p className="text-muted-foreground">On a light and a dark background.</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button variant="outline" className="h-10 gap-1.5" disabled={busy || !loaded} onClick={() => fileInput.current?.click()}><ImageUp className="size-4" /> {logo || picked ? "Choose a different picture" : "Choose a picture"}</Button>
        {logo && !picked && <Button variant="ghost" className="h-10 gap-1.5 text-sambal" disabled={busy} onClick={() => void reset()}><RotateCcw className="size-4" /> Use the built-in logo</Button>}
      </div>

      {(picked || logo) && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4" checked={showName} onChange={(e) => setShowName(e.target.checked)} />
            <span>Show the name &ldquo;Sambal &amp; Sakura&rdquo; next to the logo<span className="block text-xs text-muted-foreground">Untick if your logo already has the name in it.</span></span>
          </label>
          <div className="flex items-center gap-2 text-sm">
            <input id="logo-bg" type="color" value={iconBg} onChange={(e) => setIconBg(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border bg-background" />
            <Label htmlFor="logo-bg" className="font-normal">Background of the phone and browser-tab icon</Label>
          </div>
        </div>
      )}

      {picked && (
        <div className="mt-4 rounded-xl border border-border p-3">
          <p className="text-sm font-medium">How it prints on the customer receipt</p>
          <div className="mt-2 inline-block rounded border border-border bg-white p-2"><canvas ref={preview} className="max-w-full" style={{ imageRendering: "pixelated" }} /></div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <Label htmlFor="logo-dark" className="font-normal">Lighter</Label>
            <input id="logo-dark" type="range" min={40} max={240} value={darkness} onChange={(e) => setDarkness(Number(e.target.value))} className="w-48" />
            <Label htmlFor="logo-dark" className="font-normal">Darker</Label>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Receipt printers only print black. Move the slider until the logo looks clear.</p>
        </div>
      )}

      {(picked || optionsChanged) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {picked
            ? <><Button className="h-10 gap-1.5" disabled={busy} onClick={() => void upload()}><Save className="size-4" /> Save logo</Button>
                <Button variant="ghost" className="h-10" disabled={busy} onClick={() => setPicked(null)}>Cancel</Button></>
            : <Button className="h-10 gap-1.5" disabled={busy} onClick={() => void saveOptions()}><Save className="size-4" /> Save</Button>}
        </div>
      )}
    </SectionCard>
  );
}
