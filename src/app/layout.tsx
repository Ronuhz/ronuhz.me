import type { Metadata, Viewport } from "next";
import { Anton, Inter, UnifrakturMaguntia } from "next/font/google";
import { CONFIG } from "@/content";
import { LIVE_PREVIEW } from "@/lib/introPreview";
import "./globals.css";
import "./intro.css";
import "./phone.css";
import "./site.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--f-anton" });
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const goth = UnifrakturMaguntia({ weight: "400", subsets: ["latin"], variable: "--f-goth" });

export const metadata: Metadata = {
  metadataBase: new URL(CONFIG.url),
  title: CONFIG.seo.title,
  description: CONFIG.seo.description,
  applicationName: CONFIG.fullName,
  authors: [{ name: CONFIG.fullName, url: CONFIG.url }],
  creator: CONFIG.fullName,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  openGraph: {
    type: "profile",
    url: "/",
    siteName: CONFIG.fullName,
    locale: "en_US",
    title: CONFIG.seo.title,
    description: CONFIG.seo.description,
    firstName: "Hunor",
    lastName: "Zoltáni",
    username: "ronuhz",
  },
  twitter: { card: "summary_large_image", creator: "@ronuhz", title: CONFIG.seo.title, description: CONFIG.seo.description },
};

export const viewport: Viewport = {
  themeColor: "#ff86cf",
  viewportFit: "cover",
  colorScheme: "only light",
};

const boot = `try{if(matchMedia('(prefers-reduced-motion: reduce)').matches||location.hash||(!${LIVE_PREVIEW}&&localStorage.getItem('hunor:intro-seen')))document.documentElement.classList.add('skip-intro')}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} ${goth.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
