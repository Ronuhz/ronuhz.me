import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: Cloudflare Pages serves the build as plain files. The site has no
  // server routes. cacheComponents and partialPrefetching aren't supported with export.
  output: "export",
  turbopack: { root: __dirname },
  devIndicators: false, // no Next.js badge in the corner (it showed up in intro recordings)
  // let phones/tablets on the local network load the dev server (by LAN IP or Bonjour name)
  allowedDevOrigins: ["172.20.10.*", "172.30.*.*","192.168.*.*", "10.*.*.*", "*.local", "100.*.*.*", "*.ts.net"], // last two: Tailscale
};

export default nextConfig;
