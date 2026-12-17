import type { MetadataRoute } from "next";
import { CONFIG } from "@/content";

export const dynamic = "force-static"; // required by output: "export"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: CONFIG.fullName,
    short_name: "Hunor",
    description: CONFIG.seo.description,
    start_url: "/",
    display: "browser",
    background_color: "#ff86cf",
    theme_color: "#ff86cf",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
