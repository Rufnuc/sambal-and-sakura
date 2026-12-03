import type { MetadataRoute } from "next";
import { RESTAURANT } from "@/lib/data/site";
import { getBrandLogo } from "@/server/brand";

// Read on every request: the icons follow the owner's logo (Admin -> Settings -> Logo).
export const dynamic = "force-dynamic";

// Lets phones show the right name, colours and icon when someone adds the site to their home screen.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const logo = await getBrandLogo(); // the owner's uploaded logo (Admin -> Settings -> Logo), if any
  const v = logo ? `?v=${logo.v}` : "";
  return {
    name: RESTAURANT.name,
    short_name: RESTAURANT.name,
    description: "Order online, book a table and see the menu.",
    start_url: "/",
    display: "standalone",
    background_color: "#1b1812",
    theme_color: "#211d17",
    icons: [
      ...(logo ? [] : [{ src: "/logo-mark.svg", type: "image/svg+xml", sizes: "any" }]),
      { src: logo ? `/app-icon/180${v}` : "/apple-icon", type: "image/png", sizes: "180x180" },
      { src: `/app-icon/192${v}`, type: "image/png", sizes: "192x192" },
      { src: `/app-icon/512${v}`, type: "image/png", sizes: "512x512" },
    ],
  };
}
