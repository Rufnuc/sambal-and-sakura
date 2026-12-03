import { createHash } from "node:crypto";
import { cache } from "react";
import { z } from "zod";
import { prisma } from "@/server/db";

// The owner's own logo (Admin -> Settings -> Logo). Without one, the built-in logo drawing is used everywhere.
//
// Stored in the database (not as a file) so it survives redeploys on any host, at no cost:
//   - "brandLogo":     small details every page needs (version, show the name beside it, icon background)
//   - "brandLogoData": the picture itself (PNG, made in the owner's browser) and a black-and-white copy
//                      for the kitchen printer's customer receipt
// The picture is served from /brand/logo.png?v=<version> (the version changes with every upload, so
// browsers and email apps never show an old logo).

const META_KEY = "brandLogo";
const DATA_KEY = "brandLogoData";

export interface BrandLogo { v: string; showName: boolean; iconBg: string; width: number; height: number }
export interface ReceiptBitmap { width: number; height: number; bits: string } // 1 bit per dot, base64
interface BrandLogoData { png: string; receipt: ReceiptBitmap }

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Pick a colour.");
const metaSchema = z.object({ v: z.string().min(1).max(40), showName: z.boolean(), iconBg: hex, width: z.number().int().positive(), height: z.number().int().positive() });

/** The owner's logo details, or null for the built-in logo. One database read per request. */
export const getBrandLogo = cache(async (): Promise<BrandLogo | null> => {
  try {
    const row = await prisma.setting.findUnique({ where: { key: META_KEY } });
    if (!row) return null;
    const m = metaSchema.safeParse(JSON.parse(row.value));
    return m.success ? m.data : null;
  } catch {
    return null;
  }
});

async function getData(): Promise<BrandLogoData | null> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: DATA_KEY } });
    return row ? (JSON.parse(row.value) as BrandLogoData) : null;
  } catch {
    return null;
  }
}

/** The uploaded logo as PNG bytes (for /brand/logo.png and the app icons), or null. */
export async function getBrandLogoPng(): Promise<Buffer | null> {
  const d = await getData();
  return d?.png ? Buffer.from(d.png, "base64") : null;
}

/** The black-and-white receipt picture for the kitchen printer, or null for the built-in one. */
export async function getReceiptLogo(): Promise<ReceiptBitmap | null> {
  if (!(await getBrandLogo())) return null;
  return (await getData())?.receipt ?? null;
}

/** Where the uploaded logo picture lives (relative to the site), with its version so caches refresh. */
export const brandLogoPath = (b: BrandLogo) => `/brand/logo.png?v=${b.v}`;

/* ---- Saving (owner only; checked by the API route) ---- */

const MAX_PNG = 600 * 1024; // bytes of the picture itself
const MAX_SIDE = 1024;
const RECEIPT_MAX_W = 576, RECEIPT_MAX_H = 300; // 80 mm paper is 576 dots wide

export const uploadSchema = z.object({
  png: z.string().max(Math.ceil(MAX_PNG / 3) * 4 + 4, "The logo is too big: use a smaller picture."),
  receipt: z.object({ width: z.number().int().min(8).max(RECEIPT_MAX_W), height: z.number().int().min(1).max(RECEIPT_MAX_H), bits: z.string().max(Math.ceil((RECEIPT_MAX_W / 8) * RECEIPT_MAX_H / 3) * 4 + 4) }),
  showName: z.boolean(),
  iconBg: hex,
});
export const optionsSchema = z.object({ showName: z.boolean(), iconBg: hex });

/** Reads the width and height from a PNG's header, checking it really is a PNG. */
function pngSize(buf: Buffer): { width: number; height: number } | null {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 33 || SIG.some((b, i) => buf[i] !== b) || buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export async function saveBrandLogo(input: z.infer<typeof uploadSchema>): Promise<{ ok: true; logo: BrandLogo } | { ok: false; error: string }> {
  const png = Buffer.from(input.png, "base64");
  const size = pngSize(png);
  if (!size || png.length > MAX_PNG) return { ok: false, error: "That picture couldn't be used. Try a PNG or JPG under 5 MB." };
  if (size.width > MAX_SIDE || size.height > MAX_SIDE || size.width < 16 || size.height < 16) return { ok: false, error: "The logo must be between 16 and 1024 pixels." };
  const { width, height, bits } = input.receipt;
  if (Buffer.from(bits, "base64").length !== Math.ceil(width / 8) * height) return { ok: false, error: "The receipt picture didn't come through properly. Please try again." };

  const v = createHash("sha256").update(png).update(input.iconBg).digest("hex").slice(0, 12);
  const logo: BrandLogo = { v, showName: input.showName, iconBg: input.iconBg, width: size.width, height: size.height };
  const data: BrandLogoData = { png: png.toString("base64"), receipt: { width, height, bits } };
  await prisma.$transaction([
    prisma.setting.upsert({ where: { key: DATA_KEY }, update: { value: JSON.stringify(data) }, create: { key: DATA_KEY, value: JSON.stringify(data) } }),
    prisma.setting.upsert({ where: { key: META_KEY }, update: { value: JSON.stringify(logo) }, create: { key: META_KEY, value: JSON.stringify(logo) } }),
  ]);
  return { ok: true, logo };
}

/** Change "show the name" or the icon background without uploading again. */
export async function saveBrandOptions(opts: z.infer<typeof optionsSchema>): Promise<BrandLogo | null> {
  const cur = await getBrandLogo();
  if (!cur) return null;
  const png = await getBrandLogoPng();
  const v = png ? createHash("sha256").update(png).update(opts.iconBg).digest("hex").slice(0, 12) : cur.v;
  const logo: BrandLogo = { ...cur, ...opts, v };
  await prisma.setting.upsert({ where: { key: META_KEY }, update: { value: JSON.stringify(logo) }, create: { key: META_KEY, value: JSON.stringify(logo) } });
  return logo;
}

/** Back to the built-in logo. */
export async function removeBrandLogo(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: { in: [META_KEY, DATA_KEY] } } });
}
