import { getBrandLogo, getBrandLogoPng } from "@/server/brand";

// The owner's uploaded logo (Admin -> Settings -> Logo), for the website, emails, receipts and Google.
// /brand/logo.png?v=<version>: the version changes with every upload, so that address can be cached for good.
export async function GET(req: Request) {
  const [logo, png] = await Promise.all([getBrandLogo(), getBrandLogoPng()]);
  if (!logo || !png) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const current = new URL(req.url).searchParams.get("v") === logo.v;
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": current ? "public, max-age=31536000, immutable" : "public, max-age=300",
    },
  });
}
