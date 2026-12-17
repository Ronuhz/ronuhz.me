import type { MetadataRoute } from "next";
import { CONFIG } from "@/content";

export const dynamic = "force-static"; // required by output: "export"

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: CONFIG.url, images: CONFIG.apps.flatMap((a) => (a.shot ? [CONFIG.url + a.shot] : [])) }];
}
