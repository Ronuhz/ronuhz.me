# hunor — personal site

A portfolio that opens like an app onboarding: hard cuts on the beat, one phrase per frame, timed to the song (tap only to start). It ends on a white-flash impact and cuts straight into the site.

```sh
bun install
bun run dev      # http://localhost:3000 (port 3311 is used while developing)
bun run build
```

## Live intro testing

`src/lib/introPreview.ts` currently sets `LIVE_PREVIEW` to true. Open the root URL without a hash to test the live sequence on every visit, including Safari. Reduced motion skips the gate. Use the replay arrow to open it manually. Video query parameters and the saved visit flag are ignored during preview.

Keep this enabled until all three video variants have been regenerated against the updated cue map. The last timestamp in the map marks the cut to the homepage. The playback defaults below apply once preview is off.

## Where things live

| file | what |
| --- | --- |
| `src/content.ts` | **all copy**: name, tagline, email, links, the apps, stack, about, recommended tools. Taken from ronuhz-me.pages.dev. |
| `src/components/frames.tsx` | the intro script. Each frame has `s` (length in 16th notes @ 126 bpm) and `m` (song section). |
| `src/lib/introVideo.ts` | Safari only: plays the intro's picture as a video, kept on the music clock. |
| `src/lib/music.ts` | the intro's music clock: plays the track in `public/_local/` by default, with a procedural WebAudio score as the fallback (`?ref=0`). The intro frames are cued off this clock. |
| `src/lib/sfx.ts` | shared audio context + UI sounds (ticks, whoosh, haptic). |
| `src/app/site.css` | the site's design rules (accent, corner, type and motion scales). Loaded last, wins over `globals.css`; the intro doesn't use it. |
| `src/components/Phone.tsx` | the iPhone, iPad and Windows console mockups. Screens come from `shot` (an image in `public/shots/`) or `terminal` (console lines) in content. |
| `src/components/Tapes.tsx` | the crossing strips: rope physics, pluck / stretch / rip, drawn with WebGL. |
| `src/app/{layout,page,robots,sitemap,manifest}.ts(x)` | SEO: metadata, JSON-LD, sitemap. All of it reads `url` and `seo` in content (`NEXT_PUBLIC_SITE_URL` overrides the domain). |
| `src/components/Site.tsx` | nav, hero, marquee, about, settings-style stack, iMessage contact, footer. |
| `src/components/Island.tsx` | Dynamic Island toasts. |

## Intro behaviour

- First visit plays the intro. After that it's skipped (`localStorage["hunor:intro-seen"]`); "replay intro" brings it back.
- `prefers-reduced-motion` skips it automatically.
- Keys: space / enter starts it from the gate, esc skips, m mutes. Once it's playing, the music drives every cut. There is no tap-to-advance and no progress bar.
- After a launched intro the pink background pulses with a groove (light pink / orange flashes, the orange HDR-boosted) until the first scroll; see `Afterglow.tsx`.

## Things to know

- `src/components/FitBox.tsx` stretches poster type (Anton + `scaleY`) to fill a box. `wide` mode makes a wall of rows that fill the width exactly; `gap` adds space between lines.
- `src/components/Film.tsx` is the analog overlay: one baked speck tile moved with `transform`. Dust, scratches and flicker only run during the intro.
- Don't put `translate:` and `transform:` in the same CSS rule: lightningcss drops the `translate`.
- With `cacheComponents` on, don't call `Math.random()`/`Date` during render. Use `makeRnd(seed)` from `sfx.ts` or do it in an effect.

## Safari plays a video

WebKit can't render the intro live at full speed, so Safari (and every iOS browser) plays the picture from `public/intro/{desktop,tablet,portrait}.mp4` (HEVC, no sound). The music, foley, flashes (still HDR), grain and buttons stay live on top. The closest shape is stretched to the window; if none fits or the download fails, the intro plays live. `?video=0` turns the video off, `?video=1` forces it.

**Re-render it whenever the intro's frames, plates or `ref-map.json` change**, or Safari keeps showing the old one:

```sh
bun run build && bun run start -p 3312
bun scripts/render-video.ts            # all three, or add: desktop / tablet / portrait
```

It steps the page frame by frame on a virtual clock in headless Chrome, so nothing is dropped. Takes about 5 minutes per size.

## Rendering the intro videos

`scripts/render-intro.ts` records the intro from the "ready?" gate until the site is visible (plus one second of it). It uses Chrome's own tab capture, so the picture and the WebAudio sound come out exactly as a visitor gets them. Needs Google Chrome and `ffmpeg`.

```sh
# 1. build and serve production (the script records whatever runs on :3312)
bun run build && bun run start -p 3312

# 2. in a second terminal: render both sizes
bun scripts/render-intro.ts

# or just one
bun scripts/render-intro.ts desktop    # 1920×1080
bun scripts/render-intro.ts portrait   # 1080×1920

# record another server instead
URL=http://localhost:3000/ bun scripts/render-intro.ts
```

- Output: `../renders/intro-desktop.mp4` and `../renders/intro-portrait.mp4` (60 fps H.264 + AAC). Existing files with those names are overwritten.
- It records in real time: a Chrome window opens for each size (about a minute each). Its sound is muted on your speakers but still captured. Leave it alone while it records.
- Use the production build: `next dev` is slower and can stutter in the recording.
- It waits 4 s on the gate (plates decode, chalk bakes) before it taps "tap to continue".

## Image credits

The intro's image plates (`public/visuals/`) are public-domain or CC0 works from Wikimedia Commons, duotoned to the site palette, except `eye`, `hands`, `meteors`, `horse`, `rose`, `eclipse`, `moon` and `comet`, which are original pastel stop-motion stills (generated with ChatGPT, prompts in `../reference/chatgpt-prompts.md`) stepped on the music clock by `SEQ` in `frames.tsx`. Source pages and licences are listed in `public/visuals/credits.json`: W. H. Matthews (*Mazes and Labyrinths*, 1922).
