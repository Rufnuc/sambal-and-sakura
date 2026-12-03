import { ImageResponse } from "next/og";
import { getBrandLogo, getBrandLogoPng } from "@/server/brand";

// PNG app icons (180 / 192 / 512 px) for "Add to Home Screen" and "Install app". With the owner's own logo
// (Admin -> Settings -> Logo) it's that logo on their chosen background; otherwise the built-in logo mark,
// the same as the iPhone icon (src/app/apple-icon.tsx). Padded so it also works as a "maskable" round icon.
const SIZES = new Set([180, 192, 512]);

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size);
  if (!SIZES.has(n)) return new Response("Not found", { status: 404 });
  const [logo, png] = await Promise.all([getBrandLogo(), getBrandLogoPng()]);
  const headers = { "Cache-Control": logo ? "public, max-age=3600" : "public, max-age=86400" };

  if (logo && png) {
    const box = Math.round(n * 0.72); // inside the "safe zone" of round icons
    const scale = Math.min(box / logo.width, box / logo.height);
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: logo.iconBg }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${png.toString("base64")}`} width={Math.round(logo.width * scale)} height={Math.round(logo.height * scale)} alt="" />
        </div>
      ),
      { width: n, height: n, headers },
    );
  }

  const ring = Math.round(n * 0.56), border = Math.round(n * 0.055), dot = Math.round(n * 0.16);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#211d17" }}>
        <div style={{ width: ring, height: ring, borderRadius: ring, display: "flex", alignItems: "center", justifyContent: "center", border: `${border}px solid #e0a83e`, background: "#1b1812" }}>
          <div style={{ width: dot, height: dot, borderRadius: dot, background: "#e2869a", display: "flex" }} />
        </div>
      </div>
    ),
    { width: n, height: n, headers },
  );
}
