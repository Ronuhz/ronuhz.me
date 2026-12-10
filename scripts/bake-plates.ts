/* Bakes the static part of the plate grade (intro.css `.plate-img`) into the plate assets, so Safari
   doesn't run contrast/saturate/sepia + a 22px halation blur on every stop-motion frame swap.

   Reads the untouched originals from ../visuals-original (make that backup first, see SAFARI-PERF.md),
   renders them in headless Chrome with the same CSS filters through canvas `ctx.filter`, and writes:
     public/visuals/<v>/<k>.webp   drawn grade (SeqImg)            base + bloom, then contrast/saturate
     public/visuals/<v>/f1.webp    engraving grade of frame 1 (Flick montage)
     public/visuals/<v>/g<k>.webp  red ghost, tinted, half size (still jittered live by plateghost)
     public/visuals/maze.jpg       engraving grade      public/visuals/maze-g.webp  its ghost
   Run: bun scripts/bake-plates.ts  (idempotent: always bakes from the originals) */
import { readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

const SITE = join(import.meta.dir, "..");
const SRC = join(SITE, "../visuals-original");
const OUT = join(SITE, "public/visuals");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(SRC)) throw new Error("missing ../visuals-original backup");

// keep in sync with the CSS this replaces (git history of intro.css has the live values)
const GRADE = {
  drawn: { f0: "contrast(1.04) saturate(1.06)", bloom: 0.3 },
  heavy: { f0: "contrast(1.12) saturate(1.25) sepia(0.12) blur(0.35px)", bloom: 0.55 },
};
const GHOST = "sepia(1) saturate(6) hue-rotate(-30deg) brightness(0.7)";
/* the live bloom is blur(22px) in CSS px; plates are drawn `cover`, so in image px that's ~15 (desktop)
   to ~37 (phone) for the 1024px stills, ~29 for the 2000px maze. Use the middle. */
type Job = { src: string; out: string; kind: "drawn" | "heavy" | "ghost"; blur: number; f0: string; fmt: string };
const jobs: Job[] = [];
for (const v of readdirSync(SRC)) {
  const d = join(SRC, v);
  if (!statSync(d).isDirectory()) continue;
  for (const f of readdirSync(d).filter((f) => /^\d+\.webp$/.test(f))) {
    const k = f.replace(".webp", "");
    jobs.push({ src: `${v}/${f}`, out: `${v}/${f}`, kind: "drawn", blur: 22, f0: GRADE.drawn.f0, fmt: "image/webp" });
    jobs.push({ src: `${v}/${f}`, out: `${v}/g${k}.webp`, kind: "ghost", blur: 0, f0: GRADE.drawn.f0, fmt: "image/webp" });
    if (k === "1") jobs.push({ src: `${v}/${f}`, out: `${v}/f1.webp`, kind: "heavy", blur: 22, f0: GRADE.heavy.f0, fmt: "image/webp" });
  }
}
jobs.push({ src: "maze.jpg", out: "maze.jpg", kind: "heavy", blur: 29, f0: GRADE.heavy.f0, fmt: "image/jpeg" });
jobs.push({ src: "maze.jpg", out: "maze-g.webp", kind: "ghost", blur: 0, f0: GRADE.heavy.f0, fmt: "image/webp" });

const page = `<!doctype html><meta charset=utf-8><body><script>
const G = ${JSON.stringify(GRADE)}, GHOST = ${JSON.stringify(GHOST)};
const cv = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
(async () => {
  const jobs = await (await fetch("/jobs")).json();
  for (const j of jobs) {
    const img = new Image(); img.src = "/src/" + j.src; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    let out;
    if (j.kind === "ghost") {
      out = cv(W >> 1, H >> 1);
      const x = out.getContext("2d");
      x.filter = GHOST + " " + j.f0.replace(/blur\\([^)]*\\)/, "");
      x.drawImage(img, 0, 0, out.width, out.height);
    } else {
      const g = G[j.kind];
      // base + halation bloom (::before: same image, blurred/brightened, screen at opacity)
      const c = cv(W, H), x = c.getContext("2d");
      x.drawImage(img, 0, 0);
      const b = cv(W, H), bx = b.getContext("2d");
      bx.filter = "blur(" + j.blur + "px) brightness(1.35) saturate(1.6)";
      bx.drawImage(img, 0, 0);
      x.globalCompositeOperation = "screen"; x.globalAlpha = g.bloom;
      x.drawImage(b, 0, 0);
      // the element's own filter applies to the composite (base + its pseudo-elements)
      out = cv(W, H);
      const o = out.getContext("2d");
      o.fillStyle = "#000"; o.fillRect(0, 0, W, H); // plates sit on black; no transparent blur fringe
      o.filter = j.f0;
      o.drawImage(c, 0, 0);
    }
    const blob = await new Promise((r) => out.toBlob(r, j.fmt, 0.9));
    await fetch("/out?p=" + encodeURIComponent(j.out), { method: "POST", body: blob });
  }
  await fetch("/done", { method: "POST" });
})().catch((e) => fetch("/fail", { method: "POST", body: String(e && e.stack || e) }));
</script>`;

let done!: (ok: boolean) => void;
const finished = new Promise<boolean>((r) => (done = r));
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/") return new Response(page, { headers: { "content-type": "text/html" } });
    if (u.pathname === "/jobs") return Response.json(jobs);
    if (u.pathname.startsWith("/src/")) return new Response(Bun.file(join(SRC, decodeURIComponent(u.pathname.slice(5)))));
    if (u.pathname === "/out") {
      const p = join(OUT, u.searchParams.get("p")!);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, new Uint8Array(await req.arrayBuffer()));
      console.log("baked", u.searchParams.get("p"));
      return new Response("ok");
    }
    if (u.pathname === "/done") return done(true), new Response("ok");
    if (u.pathname === "/fail") return console.error(await req.text()), done(false), new Response("ok");
    return new Response("nf", { status: 404 });
  },
});
const prof = join(import.meta.dir, "../.bake-chrome");
const chrome = Bun.spawn([CHROME, "--headless=new", `--user-data-dir=${prof}`, "--no-first-run", "--force-color-profile=srgb", `http://localhost:${server.port}/`], { stdout: "ignore", stderr: "ignore" });
const ok = await finished;
chrome.kill();
server.stop();
Bun.spawnSync(["rm", "-rf", prof]);
console.log(ok ? `done: ${jobs.length} files` : "FAILED");
process.exit(ok ? 0 : 1);
