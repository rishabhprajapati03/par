import type { MetadataRoute } from "next";
import { background, description } from "@/lib/brand";

// Lets a phone or computer install the site and open it from an icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Gossip",
    short_name: "Gossip",
    description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: background,
    theme_color: background,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android crops this one to the shape of its other icons.
      {
        src: "/icon-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
