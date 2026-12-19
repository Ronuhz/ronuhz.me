/* Everything you'd want to edit lives here. */

/* which mockup an app is shown in on the site */
export type DeviceKind = "ipad" | "phone" | "window";
export type Glyph = "zip";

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
  icon?: string; // the real app icon, a square file in public/; without one, `glyph` is drawn on `colors`
  glyph?: Glyph;
  device: DeviceKind;
  /* screenshot filling the device screen, a file in public/ (e.g. "/shots/notlost.png").
     Sizes: ipad landscape 4:3 (e.g. 2752×2064), phone portrait (e.g. 1206×2622, include the status
     bar; the Dynamic Island is drawn on top), window 16:10 (content only, below the title bar).
     Leave it out to show the app icon as a placeholder. */
  shot?: string;
  /* window only: console lines instead of a screenshot. Lines starting with a "C:\\…>" prompt are
     highlighted, and the cursor sits after the last one */
  terminal?: string[];
  links: [string, string][];
}

export const CONFIG = {
  // canonical address: search engines, share cards and the sitemap all point here
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://ronuhz.me",
  seo: {
    title: "Hunor Zoltáni · iOS Engineer (Swift & SwiftUI)",
    description:
      "Hunor Zoltáni is an independent iOS engineer in Cluj-Napoca, Romania, building native Swift and SwiftUI apps. Apple Swift Student Challenge 2025 winner.",
  },
  name: "HUNOR",
  fullName: "Hunor Zoltáni",
  introMusic: {
    title: "We Do What We Want",
    artist: "Alan Fitzpatrick",
    url: "https://wearethebraveofficial.bandcamp.com/track/we-do-what-we-want-original-mix",
    note: "edited for the intro with added sound effects",
  },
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
      long: "Pick a hero, draw your own walls or randomize them, and send DFS, Dijkstra or A* looking for the way out, step by step and at your speed. A little tune plays while it thinks, with sounds for found and for stuck. Won the Apple Swift Student Challenge 2025.",
      tech: ["Swift", "SwiftUI", "AVKit", "Observation"],
      colors: ["#ff8a00", "#ffb13d"],
      icon: "/icons/notlost.webp",
      device: "ipad",
      shot: "/shots/notlost.webp",
      links: [["source", "https://github.com/Ronuhz/Swift-Student-Challenge-2025"]],
    },
    {
      id: "ubb-orar",
      name: "UBB Orar FMI",
      year: "2026",
      badge: "on the app store",
      role: "indie · design + engineering",
      platforms: "iOS",
      blurb: "My faculty's timetable as a native app: what's next, where to go, and when there's time for coffee.",
      long: "The timetable for UBB's Faculty of Mathematics and Computer Science, made for the walk between classes: a day agenda, Home Screen widgets, Live Activities that count down the current class, and directions to the building. Works offline, no account needed.",
      tech: ["Swift", "SwiftUI", "WidgetKit", "ActivityKit", "MapKit", "Foundation Models"],
      colors: ["#dbe4f2", "#ffffff"],
      icon: "/icons/ubb-orar.webp",
      device: "phone",
      shot: "/shots/ubb-orar.webp",
      links: [["app store", "https://apps.apple.com/ro/app/ubb-orar-fmi/id6816626047"]],
    },
    {
      id: "huffman",
      name: "Huffman Archiver",
      year: "2026",
      role: "systems · low-level",
      platforms: "Windows · x86",
      blurb: "A file and directory compressor written in 32-bit x86 Assembly. Yes, by hand.",
      long: "Custom file and directory compressor and decompressor using Huffman coding, written in 32-bit x86 Assembly (NASM) against the Win32 API.",
      tech: ["x86 Assembly", "NASM", "Win32 API"],
      colors: ["#3a1fd6", "#8163ff"],
      glyph: "zip",
      device: "window",
      // real output: main.exe from the repo, run on the repo's own testfiles folder
      terminal: [
        "C:\\huffman>main.exe -c testfiles out.ac",
        "Counting files",
        "5 files found",
        "Compressing: a.ac",
        "Writing compressed data to disk",
        "Compressing: IMG_2950.jpeg",
        "Writing compressed data to disk",
        "Compressing: medium.pdf",
        "Writing compressed data to disk",
        "Compressing: secrets\\conf.txt",
        "Writing compressed data to disk",
        "Compressing: small.txt",
        "Writing compressed data to disk",
        "Done!",
        "",
        "C:\\huffman>",
      ],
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
