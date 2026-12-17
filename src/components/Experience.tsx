"use client";
import { useCallback, useLayoutEffect, useState } from "react";
import { LIVE_PREVIEW } from "@/lib/introPreview";
import { Intro } from "./Intro";
import { Site } from "./Site";
import { Film } from "./Film";
import { IslandProvider } from "./Island";
import { Afterglow } from "./Afterglow";

const KEY = "hunor:intro-seen";

export default function Experience() {
  const [intro, setIntro] = useState(true);
  const [ready, setReady] = useState(false);
  const [run, setRun] = useState(0);

  // returning visitors (and reduced-motion folks) land straight on the site;
  // the inline script in <head> already hid the intro before first paint.
  useLayoutEffect(() => {
    const h = document.documentElement;
    if (h.classList.contains("skip-intro")) {
      // reading a class set by the pre-paint boot script; must happen before first paint
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIntro(false);
      setReady(true);
    }
    h.classList.remove("skip-intro");
  }, []);

  const done = useCallback(() => {
    setIntro(false);
    setReady(true);
    try {
      if (!LIVE_PREVIEW) localStorage.setItem(KEY, "1");
    } catch {}
  }, []);

  const replay = useCallback(() => {
    history.replaceState(null, "", location.pathname + location.search);
    scrollTo({ top: 0, behavior: "instant" });
    setReady(false);
    setRun((r) => r + 1);
    setIntro(true);
  }, []);

  return (
    <IslandProvider>
      <Film />
      {intro && <Intro key={run} onDone={done} />}
      {!intro && <Afterglow key={run} />}
      <Site ready={ready} onReplay={replay} />
    </IslandProvider>
  );
}
