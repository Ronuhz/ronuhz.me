import type { MetadataRoute } from "next";
import { CONFIG } from "@/content";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/_local/", "/hdr/", "/hdr-test.html"] },
    sitemap: `${CONFIG.url}/sitemap.xml`,
  };
}
