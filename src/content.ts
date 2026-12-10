/* Everything you'd want to edit lives here. */

/* which mockup an app is shown in on the site */
export type DeviceKind = "ipad" | "phone" | "window";
export type Glyph = "maze" | "spark" | "tree";

export interface App {
  id: string;
  name: string;
  year: string;
  badge?: string;
  role: string;
  platforms: string;
  blurb: string;
  long: string;
  tech: string[];
  colors: [string, string];
  glyph: Glyph;
  device: DeviceKind;
  /* screenshot filling the device screen, a file in public/ (e.g. "/shots/notlost.png").
     Sizes: ipad landscape 4:3 (e.g. 2752×2064), phone portrait (e.g. 1206×2622, include the status
     bar; the Dynamic Island is drawn on top), window 16:10 (content only, below the title bar).
     Leave it out to show the app icon as a placeholder. */
  shot?: string;
  links: [string, string][];
}

export const CONFIG = {
  name: "HUNOR",
  fullName: "Hunor Zoltáni",
  role: "ios engineer",
  initial: "H",
  city: "cluj-napoca, ro",
  award: "ssc 2025 winner",
  tagline:
    "Independent iOS engineer & CS student. I design and build native, tactile apps with Swift, SwiftUI and modern machine learning APIs.",
  email: "ronuhz66@gmail.com",
  status: "open to ios roles",
  cv: "https://ronuhz-me.pages.dev/Hunor_Zoltani_CV.pdf",
  links: [
    ["github", "https://github.com/Ronuhz"],
    ["linkedin", "https://linkedin.com/in/hunor-zoltani"],
    ["x", "https://x.com/ronuhz"],
    ["cv ↓", "https://ronuhz-me.pages.dev/Hunor_Zoltani_CV.pdf"],
  ] as [string, string][],

  marquee: ["swift", "swiftui", "swiftdata", "observation", "avkit", "core ml", "haptics", "x86 assembly", "performance", "human–computer interfaces"],

  apps: [
    {
      id: "notlost",
      name: "(Not) Lost",
      year: "2025",
      badge: "SSC 2025 winner",
      role: "Apple Swift Student Challenge · winner",
      platforms: "iPadOS · Swift Playgrounds",
      blurb: "A pathfinding visualizer: watch DFS, Dijkstra and A* race through living mazes, and hear them think.",
      long: "Interactive algorithm visualizer with DFS, Dijkstra and A* on dynamic mazes, with tactile audio feedback for every step the search takes. Won the Apple Swift Student Challenge 2025.",
      tech: ["Swift", "SwiftUI", "AVKit", "Observation"],
      colors: ["#1b3fa8", "#5f8cff"],
      glyph: "maze",
      device: "ipad",
      links: [["source", "https://github.com/Ronuhz/Swift-Student-Challenge-2025"]],
    },
    {
      id: "lumenis",
      name: "Lumenis",
      year: "2024",
      badge: "on the app store",
      role: "indie · design + engineering",
      platforms: "iOS",
      blurb: "A tactile, native AI image generator with fluid animations and fine-grained style controls.",
      long: "Native iOS image generation that feels like an instrument, not a form: fluid animations, fine-grained style controls and a local library built on SwiftData.",
      tech: ["Swift", "SwiftUI", "SwiftData", "AIProxy", "Replicate"],
      colors: ["#ff4a1c", "#ff86cf"],
      glyph: "spark",
      device: "phone",
      links: [["app store", "https://apps.apple.com/app/apple-store/id6670686446"]],
    },
    {
      id: "huffman",
      name: "Huffman Archiver",
      year: "2026",
      role: "systems · low-level",
      platforms: "Windows · x86",
      blurb: "A file and directory compressor written in 32-bit x86 Assembly. Yes, by hand.",
      long: "Custom file and directory compressor and decompressor using Huffman coding, written in 32-bit x86 Assembly (NASM) against the Win32 API.",
      tech: ["x86 Assembly", "NASM", "Win32 API", "C"],
      colors: ["#0b0a0a", "#3a3839"],
      glyph: "tree",
      device: "window",
      links: [["source", "https://github.com/Ronuhz/nasm-huffman-archiver"]],
    },
  ] as App[],

  about: [
    "I design and build native, tactile applications: the kind where a scroll has weight and a tap answers back.",
    "I'm a Computer Science student at Babeș-Bolyai University in Cluj-Napoca and have shipped as an independent iOS developer since 2024. Apple Swift Student Challenge 2025 winner. I'm drawn to human–computer interfaces, performance and low-level systems, from SwiftUI springs all the way down to hand-written assembly.",
  ],

  now: [
    ["background", ["independent iOS developer · 2024 — now", "B.Sc. computer science, babeș-bolyai · 2025 — 2028", "apple swift student challenge · winner 2025"]],
    ["open to", ["interesting iOS roles", "freelance work", "talking swift or systems engineering"]],
  ] as [string, string[]][],

  // the keyboard on the stack section: [label, what it's for, accent, keyboard key]
  keys: [
    ["Swift", "native first, always", "#ff4a1c", "s"],
    ["SwiftUI", "springs, daily", "#5f8cff", "u"],
    ["SwiftData", "state, persisted", "#3dbb5a", "d"],
    ["AVKit", "sound you can feel", "#b07cff", "a"],
    ["Core ML", "on-device + cloud", "#ff5cb8", "m"],
    ["x86 ASM", "for fun, really", "#f3e3ec", "x"],
  ] as [string, string, string, string][],

};
