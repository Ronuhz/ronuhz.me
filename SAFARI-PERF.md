# Safari intro performance: investigation + fix plan

Symptom: in Safari the intro sometimes stutters or freezes completely. It's worst on the chalk/pastel text over the plates, but it happens elsewhere too.

**Superseded (2026-12-13):** measured in WebKit on an M2 Pro, the live intro below still ran at ~20 fps for its first 5 s (the chalk bake competing with playback), with freezes over 300 ms. Safari now plays the picture as a pre-rendered video (`src/lib/introVideo.ts`, README): 60 fps, no long frames. The rest of this file applies to the live version, which Safari only uses as a fallback. `public/visuals/pastel-tex.webp` must exist: without it the bake fails and the live filter freezes WebKit for 1.6 s.

Status (2026-12-09): steps 1, 2, 4 and 4b are implemented. Step 0's `?perf` flags exist (`src/lib/perf.ts`), but the Safari Timelines recording and step 5 on real Safari/iOS haven't been done yet. Plate originals are backed up in `../visuals-original/`; re-bake with `bun scripts/bake-plates.ts`.

## Why Safari in particular

WebKit handles three things in this intro much worse than Chromium:

1. **SVG filters used through CSS (`filter: url(#…)`) run on the CPU, at device pixel ratio.** Chromium runs most of them on the GPU. On a 2× Mac or 3× iPhone, a full-viewport filter region is millions of pixels per pass.
2. **Changing anything inside a filtered element** re-runs the whole filter. That includes a child's transform, opacity, background-position or text colour.
3. **Painting happens on the main thread.** A long paint blocks JS too. The music scheduler (`setInterval` every 25 ms with 150 ms of lookahead) and every visual cue (`setTimeout`) then fire late. Audio that is already scheduled keeps playing while cues pile up behind the blocked paint, which looks like a freeze followed by a jump.

## Findings, worst first

### 1. Chalk text filter (`ChalkDefs` in `Intro.tsx`, `.plate-txt .ptype` in `intro.css`): the main culprit
- Each `#chalkN` filter is **3× feTurbulence** (one of them at 0.85 frequency with 3 octaves), **2× feDisplacementMap**, a 2.2 px Gaussian blur and 3 composite/transfer passes.
- It's applied to `.bigfill`, which is almost the whole viewport, plus 5% padding on every side.
- `chalkboil` **swaps the filter URL every step** (~119 ms), so the filter can never be cached. On top of that, `--glow` adds a `drop-shadow` to the chain.
- Inside the filtered element:
  - `chalkstroke` moves the `background-clip: text` texture every step. That repaints the text and re-runs the filter.
  - Each word that lands flips `data-n` and starts a 0.26 s `transform` **transition** on a `.ln`. That re-runs the filter **on every animation frame** for 0.26 s. This is probably where the hard freezes come from.
- `pastel-tex.webp` (434 KB) is clipped to text with `background-blend-mode: hard-light`, which is another full-size paint.

### 2. Stop-motion plates (`SeqImg`, `.plate-img`)
- `background-image` changes **every half step (~60 ms)**. Each change:
  - **decodes** a 1024×1536 WebP. `preload()` only fetches it; Safari may decode on first paint and also throws decoded images away under memory pressure.
  - re-runs `filter: contrast saturate sepia blur(0.35px)` on the element.
  - re-runs `::before`, which is `background: inherit` with **`blur(22px)`** plus brightness and saturate. A 22 px blur over a full-bleed image is the most expensive CSS filter there is, and it runs again ~16 times a second.
  - re-runs `::after`, which has a sepia/saturate/hue-rotate chain and `mix-blend-mode: screen`.
- On top of that: `.plate::before` (`screen`) and `.plate::after` (`multiply`) blend layers, `plateweave` and `platein` (transform + filter keyframes). Every plate frame is about 5 full-screen compositing passes before any text.
- Plates with text (`eye`, `smear`, `horse`, `moon`, `comet`, `fire`) stack finding 1 on top of this. That's why the chalk frames are the worst.

### 3. Effects across the whole stage
- `#stage.flash` puts `filter: invert hue-rotate brightness` on **the whole stage** on every cut. That's a nested filter over everything above.
- `#stage.glitch > *` animates `drop-shadow` ×2 and `transform` for 0.36 s.
- `weave` changes `translate` on `#stage` every 105 ms. `#stage` isn't promoted to its own layer, so WebKit may repaint the stage instead of only moving it.
- `.metal`: `drop-shadow` plus an animated `background-clip: text` gradient.
- `.bm-p`: two stacked `drop-shadow`s on an SVG path while `stroke-dashoffset` animates. `.pixel rect` has a `drop-shadow` filter **on every rect**, about 100 of them.

### 4. Smaller costs
- `.cbtn button` has `backdrop-filter: blur(8px)` over content that changes every frame, so the blur re-runs every frame. The area is small but the cost is constant.
- `Film.tsx`: a full-viewport 2D canvas cleared and redrawn at ~12 fps, plus the grain layer's `transform`. It's cheap on its own, but it's one more full-screen layer to composite.
- The HDR WebGPU canvas is a full-screen transparent layer over the stage. A flash is cheap, but having it there may stop WebKit from merging layers. Check this in step 0.
- `useTick` re-renders React through `setN` on every step. That's fine on its own, but with finding 1 each re-render that changes a class triggers a filter pass.

## Decisions (2026-12-09)
- **Step 1, bake the chalk look: approved.**
- **Step 2, plate assets: approved, but back up the originals first.**
- **Stage-wide filters stay as they are.** Leave the cut flash, glitch RGB split, weave, metal, maze/pixel glows, button `backdrop-filter` and film overlay alone. The user likes them. Finding 3 is context only; don't "optimise" these.
- **Step 4, stall handling: approved.**
- **Step 4b (silent score off in ref mode, site hidden under intro, batched FitBox, maze precompute, test on prod build): approved.**

## Plan

### Step 0: measure first (≈30 min)
- Safari Web Inspector → Timelines with *Layout & Rendering*, *JavaScript & Events* and *Frames*. Record one intro and mark the long frames (>50 ms). Expect paint/composite spikes on the plate+chalk frames.
- Turn on Develop → Show compositing borders / Paint flashing.
- Add a `?perf` debug flag that switches off one effect group at a time: `chalk`, `plate-fx`, `film`, `hdr`. It's for measuring only; nothing ships disabled. Bisect with it so each fix is shown to matter.

### Step 1: bake the chalk look instead of computing it live (biggest win)
Keep how it looks and move the cost from paint time to load time:
- While the gate screen is up ("hey. ready?"), render each `Big` phrase's lines into an offscreen canvas or SVG with the chalk filter applied. Make 3 boil variants (seeds 1/2/3), each with its stroke-texture offset, and store them as `ImageBitmap`s or object-URL PNGs.
  - Bake the pastel texture (`pastel-tex.webp`, `hard-light` / `multiply` for ink) into the same bitmaps. That removes `background-clip: text`, the blend mode and `chalkstroke` at playback.
  - There are only ~6 phrases and ~16 unique lines, and the layout is fixed per viewport. Bake at device pixel ratio. Re-bake on resize, debounced. If the bake isn't done when a frame comes up, fall back to the current live filter, so it never blocks.
- During playback each line is an `<img>`/`<canvas>`, and the boil is a swap between the 3 cached bitmaps every step. The per-word reveal (`data-n`, scale-in transition) keeps working, because it now moves a plain image with no live filter.
- The pink `--glow` drop-shadow is either baked into the bitmap or kept as CSS on the unfiltered image. A drop-shadow on a static bitmap is cheap.
- Check it side by side against the current look in Chrome/Dia; it should look the same.

### Step 2: make the stop-motion plates cheap
**Back up the originals first.** Before touching any asset, copy `public/visuals/` (every `*.jpg` and every sequence folder) to `../visuals-original/`. That's next to `renders/` and outside `public/`, so it isn't deployed. Check the copy (file count + `diff -r`) before baking anything. `credits.json` doesn't change, because the source works are the same.

- **Bake the static part of the plate grade into the assets.** That's contrast/saturate/sepia/blur(0.35px), the 22 px halation bloom (`::before`), and the red ghost tint (`::after`) for plates where the ghost doesn't move. The baked look has to match the live CSS, so render it in the browser with the same filters (e.g. draw into a canvas with `ctx.filter`) rather than guessing in another tool. The `drawn` plates use lighter values; bake those separately.
  - Keep everything that moves live: the ghost's `plateghost` jitter (keep a cheap unfiltered tinted copy), `plateweave`, `platein`, the light leak and the vignette.
  - After baking, remove the matching CSS filters from `.plate-img`/`::before` so the effects aren't applied twice.
- **Pre-decode every sequence frame** during the gate screen: `const img = new Image(); img.src = …; await img.decode()` for every SEQ frame, and **keep the `Image` objects referenced** (module-level array) so Safari doesn't throw the decoded frames away.
- Switch `SeqImg` from swapping `background-image` to **stacked `<img>` elements with `opacity`/`visibility` flips**, or a single `<canvas>` using `drawImage` from `ImageBitmap`s. A frame swap then doesn't change style or repaint.

### Step 3: stage-wide effects: no change
The user decided these stay exactly as they are. Only revisit them if step 0 shows one of them alone causes a freeze after steps 1 and 2. Ask before changing anything there.

### Step 4: keep the clock correct when a frame is slow
A slow device can still drop a frame. That should cost a dropped frame, not a pile-up:
- In `Intro.tsx` `onCue`, when a cue timer fires late, check whether a later cue is already due (compare against `music.now()`) and jump straight to the latest due frame instead of rendering each one in between.
- Same for flash timers: skip a flash whose window has already passed (`now > at + dur`), so a backlog of strobes doesn't fire all at once after a stall.
- `useTick` already reads the music clock, so within a frame it catches up by itself.
- Optionally move the scheduler's `setInterval` pump into a Worker timer, which isn't throttled the same way. Main-thread paint stalls would still delay the DOM work, but the audio scheduling would stay steady.

### Step 4b: other wins that don't change the look
- **Stop building the hidden procedural score in ref mode.** Reference-track mode is on by default. `music.start()` then sets `sink = muted()`, but `play()` still calls `voice()` on every step. So the whole procedural song (oscillators, pads, bells, reverb sends) is built on the main thread and run on the audio thread, only to go into a muted gain. Fix: `if (ok && !this.warp) voice(…)`. Flashes in ref mode already come from `refFlashes`, and the `fx` one-shots still play through `playFx`. This frees main-thread time every 16th note during the whole intro.
- **Don't paint the site under the intro.** `Experience.tsx` mounts `<Site>` the whole time the intro is playing. Its marquee (`.mq`, infinite), the `.glow` flicker, the hero and the phone screens keep animating and compositing under an opaque full-screen intro. Fix: while the phase is `gate`/`playing`, give the site `content-visibility: hidden` (or `visibility: hidden`), and remove it the moment `launching` starts, so the cut into the site looks exactly the same.
- **FitBox layout thrash.** `fit()` sets `fontSize` and then reads `offsetWidth` **line by line**, which forces a synchronous layout for each line. `Same` (up to 7 rows, refitting every step) and `Rubber` (13 rows) do this over and over. Fix: write `fontSize: 100px` to every line, read every width, then write the final styles. The result is the same with one forced layout instead of N.
- **Work out the maze during the gate.** `MazeFrame` runs `buildMaze` plus A* in `useMemo` on the cut itself. Compute it once while the "ready?" screen is up and hand it the result.
- **Test the production build, not dev.** The phone/Safari testing so far ran against `next dev` (dev React, unminified Turbopack, HMR socket, StrictMode double effects). Dev is much slower than production. Use `bun run build && bun run start -H 0.0.0.0` for the step 0 numbers so we fix real problems, not dev-mode overhead.

### Step 5: verify
- Safari macOS (2× and XDR) and iOS Safari: record the Timelines again and compare long frames against the step 0 numbers.
- Chrome/Dia: make sure the look didn't change (chalk boil, plate bloom/ghost, HDR flashes, all stage filters).
- `bun run lint`, `npx tsc --noEmit -p .`, `bun run build`.

## Expected impact (to confirm in step 0)
| fix | expected gain |
| --- | --- |
| Step 1 (bake chalk) | removes the hard freezes on text-over-plate frames |
| Step 2 (pre-decode + baked grade) | removes the stutter on every stop-motion plate |
| Step 4 | turns any stall left over into a clean skipped frame |
