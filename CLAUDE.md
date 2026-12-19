@AGENTS.md

# hunor: personal site

A Next.js portfolio that opens like an app onboarding: hard cuts on the beat, one phrase per frame, timed to the song (tap only to start). It ends on a white-flash impact and cuts into the site. README.md has the file map. Read it first.

## Commands

- `bun run dev` (dev server runs on port **3311** while developing)
- `bun run build`, `bun run lint`, `npx tsc --noEmit -p .`

## Working rules

- **Don't render or re-render the intro videos** (`../renders/*.mp4`) unless the user explicitly asks for it in that message.
- **Every browser shows a pre-rendered intro** (`public/intro/*.mp4`: HEVC for Safari, `*.h264.mp4` for Chrome and the rest; both made by `scripts/render-video.ts`). The live intro is only the fallback. If you change the intro's frames, copy, plates or `ref-map.json`, tell the user those videos are now out of date and offer to re-render.
- Visual reference: `../reference/` (contact sheets of the reference video in `frames/`, ChatGPT plate prompts in `chatgpt-prompts.md`). Match its *style*, never recreate its shots or branding.
- Keep copy in `src/content.ts`; intro script in `src/components/frames.tsx`.
- The intro and the site have separate design rules. Don't apply the site's rules (below) to the intro: its hard cuts, flashes and loud type are intentional.

## Architecture notes

- **Music is the clock.** `src/lib/music.ts` is procedural WebAudio (126 bpm, `STEP` = one 16th). Frames, cuts and flashes are scheduled off it via `onCue` / `onFlash` / `onBeat` / `onPulse`, with delays that account for output latency. Seeking moves the song, not the visuals.
- **Flashes:** `onFlash(color, delayMs, ms, hdr)`. `hdr > 1` means brighter than SDR white on HDR displays.
- **HDR:** `src/lib/hdr.ts` uses a WebGPU canvas with `toneMapping: { mode: "extended" }` + `rgba16float`. Values above 1.0 land in display headroom. It falls back to a plain div only when WebGPU is missing. Don't gate on `(dynamic-range: high)`: Dia reports false but still shows HDR. `public/hdr-test.html` compares HDR methods in any browser (in Dia: WebGPU, HDR PNG and HEVC PQ work; AVIF and VP9 don't). A flash is just a render-pass clear, with no shaders.
- **Intro video** (`src/lib/introVideo.ts`): only the picture is a video; sound, flashes, grain and buttons are the live code. Never adjust its `playbackRate` to fix drift: WebKit's player stalls on every change. Left alone it stays in sync.
- **Afterglow** (`src/components/Afterglow.tsx`): after a *launched* intro (not skipped), `music.loop()` plays a groove and the pink background pulses every half bar, alternating a light-pink flash and a blood-orange one. The colours differ so SDR screens see it, and the orange is also HDR-boosted. Use saturated colours for boosted flashes: on SDR they clip back to their own hue, while pastels wash out to white. The first scroll, wheel or touchmove calls `music.fadeOut()`. Groove voices go through a separate fader (`sink` in music.ts) so they can fade without touching the master.
- Reference-track mode: **on by default, in dev and production**. It swaps the score for `public/_local/ref-score.m4a` (an edited version of Alan Fitzpatrick's ‘We Do What We Want’ with added sound effects, credited in the footer). `?ref=0` turns it off (remembered), `?ref` turns it back on. If the track fails to load, it falls back to the procedural score. `public/_local/ref-map.json` (made offline from the track's onsets and the source video's cuts) warps the step clock so every cue lands on a real hit, and replaces the score's flashes with the original edit's strobes, kicks and hits. Components that time things in steps must use `music.stepDur`, not `STEP`. The track's steady beat grid is in `ref-map.json` (`grid`, fitted offline; cues and kicks are snapped to its 16ths; original map in `../ref-map.original.json`). Anything that should *land* (a slam, a tap, a swipe, a heartbeat) goes on that grid with `music.snap(t, div)` / `music.gridBeat`, and its sound in `playFx` uses the same formula via `q()`. In ref mode only the foley fx (`FOLEY` in music.ts) play; the score's musical hits stay muted under the track.
- **Site design rules** live in `src/app/site.css` (loaded last, wins over `globals.css`; the intro doesn't use it). Pink is the only accent in controls, orange is for surfaces and badges. Corners: pill / 32 / 16 (the deck is 24 on mobile). Small text: 12 / 14 / 16 / 18. Spacing in multiples of 4. Motion: press 120ms, state 200ms, reveal 300ms, strong ease-out; springs only on the stack's physical keys. Tap targets at least 44px, and every movement needs a reduced-motion fallback.
- The nav's pink pill marks the current section (`useSection` in `Site.tsx`). One label per action: "email me", "replay intro". No emoji in toasts.
- `Film.tsx` is the analog grain overlay (grain stays subtle; the user found heavy grain distracting).

## Gotchas

- Don't put `translate:` and `transform:` in the same CSS rule: lightningcss drops `translate`.
- With `cacheComponents` on, no `Math.random()`/`Date` during render. Use `makeRnd(seed)` from `sfx.ts` or an effect.
- `bun run lint` also scans `.render-chrome-*/` (profiles left by `scripts/render-intro.ts`) and fails on them. Those errors aren't ours; use `bunx eslint src scripts next.config.ts`.
- Audio only starts after a user gesture (`sfx.unlock()` on the "are you ready?" tap).
- Intro plates in `public/visuals/` are public-domain/CC0; credits are in `credits.json`. Update it if you swap images.
