import type { Metadata, Viewport } from "next";
import { Anton, Inter, UnifrakturMaguntia } from "next/font/google";
import "./globals.css";
import "./intro.css";
import "./phone.css";
import "./site.css";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--f-anton" });
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const goth = UnifrakturMaguntia({ weight: "400", subsets: ["latin"], variable: "--f-goth" });

export const metadata: Metadata = {
  title: "Hunor — iOS developer",
  description: "iOS developer building small, quiet apps with a loud amount of attention to detail.",
};

export const viewport: Viewport = {
  themeColor: "#ff86cf",
  viewportFit: "cover",
  colorScheme: "only light",
};

const boot = `try{if(localStorage.getItem('hunor:intro-seen')||matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('skip-intro')}catch(e){}`;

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
